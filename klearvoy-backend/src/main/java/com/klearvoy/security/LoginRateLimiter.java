package com.klearvoy.security;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.function.LongSupplier;

/**
 * Simple in-memory IP-based login rate limiter.
 * 5 failures in 5 minutes → 15 minute lockout.
 *
 * <p><b>并发口径</b>：计数与锁定判定必须是一个不可分割的读-改-写。原先写成
 * {@code computeIfAbsent} 之后直接 {@code record.count++}，那只是「拿到记录」这一步
 * 原子，随后对记录内字段的读写没有任何串行化：两个并发失败可能同时读到 {@code count=3}
 * 并都写回 {@code 4}，于是 5 次失败只记成 4 次。攻击者只要并发发起登录，就能让锁定
 * 阈值永远差一次而无限试探——限流器的意义正是挡住这种请求。因此本类把全部状态变更
 * 收进 {@link ConcurrentHashMap#compute}（按键串行），记录本身改为不可变值，
 * 「读旧值→算新值→写回」整体在一把键级锁内完成。
 *
 * <p><b>时间来源</b>：所有「现在」都走 {@link #now()}，测试可注入可控时钟来验证窗口过期与
 * 锁定期，不必靠反射去改一个不可变记录的字段（改不动，那正是不可变的意义）。
 */
@Component
public class LoginRateLimiter {

    private static final int MAX_ATTEMPTS = 5;
    private static final long WINDOW_MS = TimeUnit.MINUTES.toMillis(5);
    private static final long LOCKOUT_MS = TimeUnit.MINUTES.toMillis(15);
    private static final long CLEANUP_INTERVAL_MS = 10 * 60 * 1000L;

    /** 一个已封停或已过窗的空记录，用于 compute 里表达「删除」。 */
    private static final AttemptRecord ABSENT = new AttemptRecord(0L, 0L, 0);

    private final Map<String, AttemptRecord> attempts = new ConcurrentHashMap<>();
    private final LongSupplier clock;

    public LoginRateLimiter() {
        this(System::currentTimeMillis);
    }

    /** 供测试注入可控时钟；生产走无参构造器。 */
    LoginRateLimiter(LongSupplier clock) {
        this.clock = clock;
    }

    private long now() {
        return clock.getAsLong();
    }

    /**
     * Check if the IP is allowed to attempt login.
     * @return remaining seconds if locked out, 0 if allowed
     */
    public long checkAllowed(String ip) {
        long now = now();


        // 用 compute 而不是先 get 再判断：窗口过期时的 remove 必须与判定同处一把键级锁，
        // 否则可能在「判定为过期」与「移除」之间被 recordFailure 写入的新记录误删。
        long[] remaining = {0L};
        attempts.computeIfPresent(ip, (key, record) -> {
            if (record.isLockedAt(now)) {
                remaining[0] = record.remainingSeconds(now);
                return record;
            }
            // 未锁定且窗口已过 → 视为无记录（返回 null 即删除该键）
            if (record.windowExpiredAt(now)) {
                return null;
            }
            return record;
        });

        return remaining[0];
    }

    /**
     * Record a failed login attempt.
     * @return true if the IP is now locked out
     */
    public boolean recordFailure(String ip) {
        long now = now();
        boolean[] lockedOut = {false};

        attempts.compute(ip, (key, record) -> {
            AttemptRecord base = (record == null) ? ABSENT : record;

            // 窗口已过（或此前无记录）→ 从这次失败重新起算
            if (base.firstAttempt() == 0 || base.windowExpiredAt(now)) {
                base = ABSENT;
            }

            AttemptRecord updated = base.incrementedAt(now);
            if (updated.count() >= MAX_ATTEMPTS) {
                updated = updated.lockedAt(now + LOCKOUT_MS);
                lockedOut[0] = true;
            }
            return updated;
        });

        return lockedOut[0];
    }

    /**
     * Clear the record for a successful login.
     */
    public void clear(String ip) {
        attempts.remove(ip);
    }

    /**
     * 剔除过期条目（OP-34）：锁定中的条目保留到锁定期结束，其余窗口已过的条目移除。
     * 此前被锁定后不再访问的 IP 永久残留。
     */
    public void cleanup() {
        long now = now();
        attempts.entrySet().removeIf(e -> {
            AttemptRecord r = e.getValue();
            if (r.lockedUntil() > 0) {
                return now >= r.lockedUntil();
            }
            return now - r.firstAttempt() > WINDOW_MS;
        });
    }

    @Scheduled(fixedDelay = CLEANUP_INTERVAL_MS, initialDelay = CLEANUP_INTERVAL_MS)
    public void scheduledCleanup() {
        cleanup();
    }

    /**
     * 不可变尝试记录。字段全部 final 且整个对象在 {@code compute} 里被整体替换，
     * 因此任何线程读到的都是某个完整状态，不会看到「改了一半」的记录。
     *
     * @param firstAttempt 本窗口首次失败的时间戳（0 表示尚无窗口）
     * @param lockedUntil  锁定截止时间戳（0 表示未锁定）
     * @param count        本窗口内的失败次数
     */
    private record AttemptRecord(long firstAttempt, long lockedUntil, int count) {

        boolean isLockedAt(long now) {
            return lockedUntil > 0 && now < lockedUntil;
        }

        boolean windowExpiredAt(long now) {
            return firstAttempt > 0 && now - firstAttempt > WINDOW_MS;
        }

        long remainingSeconds(long now) {
            return (lockedUntil - now) / 1000;
        }

        AttemptRecord incrementedAt(long now) {
            long start = (firstAttempt == 0) ? now : firstAttempt;
            return new AttemptRecord(start, lockedUntil, count + 1);
        }

        AttemptRecord lockedAt(long until) {
            return new AttemptRecord(firstAttempt, until, count);
        }
    }
}
