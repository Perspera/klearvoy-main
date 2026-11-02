package com.klearvoy.security;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 登录限流器的单元测试。
 *
 * <p>这个类此前**没有任何测试**（只有 {@link IpRateLimiterTest}，那是另一个类），而它挡的是登录接口，
 * 因此这里把四件事钉住：窗口内累计到阈值即锁定、成功后清除、窗口过期后重新起算、以及
 * **并发下计数不丢失**。最后一条是本次修复的回归点：老实现用 {@code record.count++}
 * 做读-改-写，并发失败会互相覆盖，阈值永远差一次。
 *
 * <p>时间通过包内可见构造器注入的可控时钟推进，因此「窗口过期」「锁定期结束」都能在毫秒内
 * 确定性地验证，不依赖 sleep，也不需要反射（记录已改为不可变，改不动——那正是它的意义）。
 */
public class LoginRateLimiterTest {

    /** 与 LoginRateLimiter.MAX_ATTEMPTS 对齐；改常量时这里会一起红。 */
    private static final int MAX_ATTEMPTS = 5;

    private static final long WINDOW_MS = TimeUnit.MINUTES.toMillis(5);
    private static final long LOCKOUT_MS = TimeUnit.MINUTES.toMillis(15);

    /** 可控时钟：测试自行推进，生产走 System.currentTimeMillis。 */
    private static final class TestClock implements java.util.function.LongSupplier {
        private final AtomicLong now = new AtomicLong(1_700_000_000_000L);

        @Override
        public long getAsLong() {
            return now.get();
        }

        void advance(long millis) {
            now.addAndGet(millis);
        }
    }

    private static LoginRateLimiter newLimiter(TestClock clock) {
        return new LoginRateLimiter(clock);
    }

    @Test
    @DisplayName("连续失败达到阈值后锁定，checkAllowed 返回剩余等待秒数")
    void recordFailure_reachingThreshold_locksOut() {
        LoginRateLimiter limiter = newLimiter(new TestClock());
        String ip = "203.0.113.7";

        assertEquals(0, limiter.checkAllowed(ip), "无记录时应放行");

        for (int i = 0; i < MAX_ATTEMPTS - 1; i++) {
            assertFalse(limiter.recordFailure(ip), "第 " + (i + 1) + " 次失败尚未到阈值");
            assertEquals(0, limiter.checkAllowed(ip), "未锁定应放行");
        }

        assertTrue(limiter.recordFailure(ip), "第 " + MAX_ATTEMPTS + " 次失败应触发锁定");

        long remaining = limiter.checkAllowed(ip);
        assertEquals(LOCKOUT_MS / 1000, remaining, "刚锁定时剩余秒数应为完整锁定时长");
    }

    @Test
    @DisplayName("锁定期结束后自动放行（不需要人工清理）")
    void lockout_expires_afterLockoutWindow() {
        TestClock clock = new TestClock();
        LoginRateLimiter limiter = newLimiter(clock);
        String ip = "203.0.113.11";

        for (int i = 0; i < MAX_ATTEMPTS; i++) {
            limiter.recordFailure(ip);
        }
        assertTrue(limiter.checkAllowed(ip) > 0, "前置条件：已锁定");

        clock.advance(LOCKOUT_MS - 1000);
        assertTrue(limiter.checkAllowed(ip) > 0, "锁定期未满仍应拒绝");

        clock.advance(2000);
        assertEquals(0, limiter.checkAllowed(ip), "锁定期满应放行");
    }

    @Test
    @DisplayName("登录成功 clear 后重新计数：旧失败不残留")
    void clear_resetsCounter() {
        LoginRateLimiter limiter = newLimiter(new TestClock());
        String ip = "203.0.113.8";

        for (int i = 0; i < MAX_ATTEMPTS - 1; i++) {
            limiter.recordFailure(ip);
        }
        limiter.clear(ip);

        assertEquals(0, limiter.checkAllowed(ip), "清除后应放行");
        // 计数已归零，因此接下来仍需整整 MAX_ATTEMPTS 次才会锁定
        for (int i = 0; i < MAX_ATTEMPTS - 1; i++) {
            assertFalse(limiter.recordFailure(ip), "清除后计数应从头开始");
        }
        assertTrue(limiter.recordFailure(ip), "重新累计到阈值才锁定");
    }

    @Test
    @DisplayName("不同 IP 的失败计数互不影响")
    void recordFailure_differentIpsIndependent() {
        LoginRateLimiter limiter = newLimiter(new TestClock());
        for (int i = 0; i < MAX_ATTEMPTS; i++) {
            limiter.recordFailure("198.51.100.1");
        }
        assertTrue(limiter.checkAllowed("198.51.100.1") > 0, "该 IP 应被锁定");
        assertEquals(0, limiter.checkAllowed("198.51.100.2"), "另一 IP 不应受影响");
        assertFalse(limiter.recordFailure("198.51.100.2"), "另一 IP 的计数应从头开始");
    }

    @Test
    @DisplayName("窗口过期后计数重置：不因历史失败永久锁定")
    void windowExpired_resetsCounter() {
        TestClock clock = new TestClock();
        LoginRateLimiter limiter = newLimiter(clock);
        String ip = "192.0.2.55";

        for (int i = 0; i < MAX_ATTEMPTS - 1; i++) {
            limiter.recordFailure(ip);
        }

        // 窗口（5 分钟）已过：这次失败应从 1 重新起算，而不是接着旧的 4 直接锁定
        clock.advance(WINDOW_MS + 1000);

        assertEquals(0, limiter.checkAllowed(ip), "窗口过期应放行");
        assertFalse(limiter.recordFailure(ip), "窗口过期后不应被历史计数直接锁死");
    }

    @Test
    @DisplayName("cleanup 剔除过期条目，保留锁定中的条目（OP-34）")
    void cleanup_removesStale_butKeepsLocked() {
        TestClock clock = new TestClock();
        LoginRateLimiter limiter = newLimiter(clock);

        limiter.recordFailure("stale");                 // 窗口内、未锁定 → 拨旧后应被剔除
        limiter.recordFailure("locked");
        for (int i = 0; i < MAX_ATTEMPTS - 1; i++) {
            limiter.recordFailure("locked");            // 累计到锁定
        }
        assertTrue(limiter.checkAllowed("locked") > 0, "前置条件：该 IP 已锁定");

        // 推进到「stale 的窗口已过、locked 的锁定期未满」
        clock.advance(WINDOW_MS + 1000);
        limiter.cleanup();

        assertEquals(0, limiter.checkAllowed("stale"), "过期未锁定条目应被剔除（重新计数）");
        assertTrue(limiter.checkAllowed("locked") > 0, "锁定中的条目应保留到锁定期结束");
    }

    @Test
    @DisplayName("cleanup 在锁定期满后剔除已解除的锁定条目")
    void cleanup_removesLockedEntry_afterLockoutEnds() {
        TestClock clock = new TestClock();
        LoginRateLimiter limiter = newLimiter(clock);
        String ip = "198.51.100.9";

        for (int i = 0; i < MAX_ATTEMPTS; i++) {
            limiter.recordFailure(ip);
        }
        clock.advance(LOCKOUT_MS + 1000);

        limiter.cleanup();

        // 锁定已过期且被清理 → 状态等同全新，需要重新累计 MAX_ATTEMPTS 次
        for (int i = 0; i < MAX_ATTEMPTS - 1; i++) {
            assertFalse(limiter.recordFailure(ip), "清理后计数应从 0 起算");
        }
        assertTrue(limiter.recordFailure(ip), "重新累计到阈值才锁定");
    }

    @Test
    @DisplayName("并发失败不丢计数：N 个线程各失败一次，次数与阈值口径一致")
    void recordFailure_concurrentFailures_doNotLoseCount() throws Exception {
        LoginRateLimiter limiter = newLimiter(new TestClock());
        String ip = "203.0.113.99";

        // 说明：这是**不变量断言**，不是「看着竞态发生」的探测器。以 20 线程去撞一个
        // 纳秒级临界区，「老实现恰好丢一次计数」是概率事件，实测常跑不出来——因此本用例
        // 断言的是「无论调度如何，20 次失败后的报告次数必须精确等于 20-(阈值-1)」，
        // 这个等式在丢计数发生时必然被破坏（少一次就少报一次锁定）。
        int threads = 20;
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        try {
            CountDownLatch start = new CountDownLatch(1);
            List<Callable<Boolean>> tasks = new ArrayList<>();
            for (int i = 0; i < threads; i++) {
                tasks.add(() -> {
                    start.await();
                    return limiter.recordFailure(ip);
                });
            }
            List<Future<Boolean>> futures = new ArrayList<>();
            for (Callable<Boolean> task : tasks) {
                futures.add(pool.submit(task));
            }
            start.countDown();

            AtomicInteger lockEvents = new AtomicInteger();
            for (Future<Boolean> future : futures) {
                if (future.get(10, TimeUnit.SECONDS)) {
                    lockEvents.incrementAndGet();
                }
            }

            // 每一次失败都必须被计入：阈值 = 5，20 次并发失败里前 4 次返回 false，
            // 其余 16 次都落在「已锁定」状态上因而返回 true。
            assertTrue(lockEvents.get() > 0,
                    "并发 " + threads + " 次失败后必须发生锁定；一次都没锁定说明计数被覆盖丢失");
            assertEquals(threads - (MAX_ATTEMPTS - 1), lockEvents.get(),
                    "达到阈值后的每一次失败都应报告已锁定（丢计数会少报）");
        } finally {
            pool.shutdownNow();
        }

        assertTrue(limiter.checkAllowed(ip) > 0, "锁定后应处于锁定状态");
    }

    @Test
    @DisplayName("阈值边界：第 MAX-1 次不锁定、第 MAX 次锁定（口径不漂移）")
    void thresholdBoundary_isExact() {
        LoginRateLimiter limiter = newLimiter(new TestClock());
        String ip = "203.0.113.150";

        for (int i = 1; i <= MAX_ATTEMPTS - 1; i++) {
            assertFalse(limiter.recordFailure(ip), "第 " + i + " 次（<阈值）不应锁定");
        }
        assertTrue(limiter.recordFailure(ip), "第 " + MAX_ATTEMPTS + " 次（=阈值）必须锁定");
    }

    @Test
    @DisplayName("并发 checkAllowed 与 recordFailure 混跑不出现异常，且最终状态自洽")
    void mixedConcurrentAccess_staysConsistent() throws Exception {
        LoginRateLimiter limiter = newLimiter(new TestClock());
        String ip = "192.0.2.201";

        int threads = 16;
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        try {
            CountDownLatch start = new CountDownLatch(1);
            List<Callable<Void>> tasks = new ArrayList<>();
            for (int i = 0; i < threads; i++) {
                boolean failing = (i % 2 == 0);
                tasks.add(() -> {
                    start.await();
                    if (failing) {
                        limiter.recordFailure(ip);
                    } else {
                        limiter.checkAllowed(ip);
                    }
                    return null;
                });
            }
            List<Future<Void>> futures = new ArrayList<>();
            for (Callable<Void> task : tasks) {
                futures.add(pool.submit(task));
            }
            start.countDown();
            for (Future<Void> future : futures) {
                future.get(10, TimeUnit.SECONDS);   // 任一线程抛异常这里就会失败
            }
        } finally {
            pool.shutdownNow();
        }

        // 8 次失败 > 阈值 5 → 必然锁定
        assertTrue(limiter.checkAllowed(ip) > 0, "8 次并发失败应已触发锁定");
    }

    // ==================== 账号维度：递增延迟，不硬锁 ====================

    @Test
    @DisplayName("账号维度：前 4 次不延迟，第 5 次起 30 秒递增，绝不做 15 分钟硬锁")
    void accountFailure_escalatesDelay_notHardLockout() {
        TestClock clock = new TestClock();
        LoginRateLimiter limiter = newLimiter(clock);
        String account = "account:a@example.com";

        for (int i = 0; i < MAX_ATTEMPTS - 1; i++) {
            limiter.recordAccountFailure(account);
            assertEquals(0, limiter.checkAccountAllowed(account), "阈值前不应延迟");
        }

        limiter.recordAccountFailure(account);
        long delay = limiter.checkAccountAllowed(account);
        assertEquals(TimeUnit.SECONDS.toSeconds(30), delay, "第 5 次失败后应等待 30 秒");
        assertTrue(delay < LOCKOUT_MS / 1000,
                "账号维度不能退化成 15 分钟硬锁——否则任何第三方都能靠连错密码定向锁死已知邮箱");

        clock.advance(TimeUnit.SECONDS.toMillis(delay) + 1000);
        assertEquals(0, limiter.checkAccountAllowed(account), "延迟到期后应允许多一次尝试");

        limiter.recordAccountFailure(account);
        assertEquals(TimeUnit.MINUTES.toSeconds(1), limiter.checkAccountAllowed(account),
                "第 6 次失败延迟翻倍为 60 秒（递增而非固定封停）");
    }

    @Test
    @DisplayName("账号维度：登录成功 clear 清零延迟，重新从 0 计数")
    void accountFailure_clearOnSuccessResetsDelay() {
        TestClock clock = new TestClock();
        LoginRateLimiter limiter = newLimiter(clock);
        String account = "account:b@example.com";

        for (int i = 0; i < MAX_ATTEMPTS; i++) {
            limiter.recordAccountFailure(account);
        }
        assertTrue(limiter.checkAccountAllowed(account) > 0, "前置条件：处于递增延迟中");

        limiter.clear(account);
        assertEquals(0, limiter.checkAccountAllowed(account), "登录成功必须清零账号延迟");

        for (int i = 0; i < MAX_ATTEMPTS - 1; i++) {
            limiter.recordAccountFailure(account);
            assertEquals(0, limiter.checkAccountAllowed(account), "清零后重新计数，阈值前不延迟");
        }
        limiter.recordAccountFailure(account);
        assertEquals(TimeUnit.SECONDS.toSeconds(30), limiter.checkAccountAllowed(account),
                "清零后仍需重新累计到阈值才产生延迟");
    }
}
