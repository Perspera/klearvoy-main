package com.klearvoy.security;

import org.springframework.stereotype.Component;

import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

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

    private final ConcurrentMap<String, Window> windows = new ConcurrentHashMap<>();

    /**
     * 尝试放行一次请求。
     *
     * @return 0 表示放行并已计数；大于 0 表示已被限流，返回建议等待秒数（本次不计数）
     */
    public long allow(String key, int limit, long windowMs) {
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
            if (window.count >= limit) {
                long remaining = windowMs - (now - window.startedAt);
                return Math.max(1, remaining / 1000);
            }
            window.count++;
            return 0;
        }
    }
}
