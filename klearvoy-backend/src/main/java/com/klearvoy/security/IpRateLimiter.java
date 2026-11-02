package com.klearvoy.security;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.concurrent.TimeUnit;

/**
 * 轻量按 IP 的内存限流（固定窗口）。
 *
 * <p>适用于登录外的公开端点（联系表单、注册等）。单实例部署前提：
 * 多实例部署时计数彼此独立，需换用 Redis 等集中式实现（见部署文档）。
 */
@Component
public class IpRateLimiter {

    private static final class Window {
        long startedAt;
        int count;
    }

    /** 条目保留时长：清理只看「多久没滚动过窗口」，只要大于所有调用方传入的最大 windowMs 即安全。 */
    private static final long RETENTION_MS = TimeUnit.HOURS.toMillis(1);
    private static final long CLEANUP_INTERVAL_MS = 10 * 60 * 1000L;

    private final ConcurrentMap<String, Window> windows = new ConcurrentHashMap<>();

    /**
     * 尝试放行一次请求（单次记 1）。
     *
     * @return 0 表示放行并已计数；大于 0 表示已被限流，返回建议等待秒数（本次不计数）
     */
    public long allow(String key, int limit, long windowMs) {
        return allow(key, limit, windowMs, 1);
    }

    /**
     * 尝试放行一次请求，并按 {@code cost} 记多次。
     *
     * <p>{@code cost} 用于「一次请求内含 N 个实际动作」的端点（批量上传 N 个文件）：
     * 若仍只记 1，批量端点就会成为绕过配额的后门（一次请求 = 任意多个 OSS 写入）。
     * 余额不足时**整次拒绝且不计数**（与单次行为一致），避免把一次被拒的请求拆成半个额度。
     */
    public long allow(String key, int limit, long windowMs, int cost) {
        int effectiveCost = Math.max(1, cost);
        long now = System.currentTimeMillis();
        Window window = windows.computeIfAbsent(key, k -> {
            Window w = new Window();
            w.startedAt = now;
            return w;
        });

        synchronized (window) {
            if (now - window.startedAt >= windowMs) {
                window.startedAt = now;
                window.count = 0;
            }
            if (window.count + effectiveCost > limit) {
                long remaining = windowMs - (now - window.startedAt);
                return Math.max(1, remaining / 1000);
            }
            window.count += effectiveCost;
            return 0;
        }
    }

    /**
     * 剔除长期未活动的条目（OP-34）：key 是 URI|IP，公网爬虫/攻击者轮换 IP 会无限累积
     * 条目，长期运行可 OOM。startedAt 在窗口滚动时刷新，因此「保留时长内没有任何滚动」
     * 的条目对任何 windowMs 都已过期，删除不影响进行中的窗口。
     */
    public void cleanup() {
        long now = System.currentTimeMillis();
        windows.entrySet().removeIf(e -> now - e.getValue().startedAt > RETENTION_MS);
    }

    @Scheduled(fixedDelay = CLEANUP_INTERVAL_MS, initialDelay = CLEANUP_INTERVAL_MS)
    public void scheduledCleanup() {
        cleanup();
    }
}
