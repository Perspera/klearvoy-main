package com.klearvoy.security;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Field;
import java.util.Map;
import java.util.concurrent.ConcurrentMap;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 按 IP 的固定窗口限流器单元测试。 */
public class IpRateLimiterTest {

    private static final int LIMIT = 3;
    private static final long WINDOW_MS = 60_000L;

    @Test
    @DisplayName("窗口内达到上限后被拒绝并返回等待秒数")
    void allow_overLimit_returnsRetryAfterSeconds() {
        IpRateLimiter limiter = new IpRateLimiter();

        assertEquals(0, limiter.allow("k", LIMIT, WINDOW_MS));
        assertEquals(0, limiter.allow("k", LIMIT, WINDOW_MS));
        assertEquals(0, limiter.allow("k", LIMIT, WINDOW_MS));
        long retry = limiter.allow("k", LIMIT, WINDOW_MS);

        assertTrue(retry > 0, "第 4 次应被限流");
        assertTrue(retry <= WINDOW_MS / 1000);
    }

    @Test
    @DisplayName("不同 key（如不同 IP）互不影响")
    void allow_differentKeysIndependent() {
        IpRateLimiter limiter = new IpRateLimiter();

        for (int i = 0; i < LIMIT; i++) {
            assertEquals(0, limiter.allow("ip-a", LIMIT, WINDOW_MS));
        }
        assertTrue(limiter.allow("ip-a", LIMIT, WINDOW_MS) > 0);
        assertEquals(0, limiter.allow("ip-b", LIMIT, WINDOW_MS), "另一 IP 不应受影响");
    }

    @Test
    @DisplayName("cleanup 剔除长期未活动条目、保留活跃窗口（OP-34）")
    @SuppressWarnings("unchecked")
    void cleanup_removesStaleEntries_only() throws Exception {
        IpRateLimiter limiter = new IpRateLimiter();
        limiter.allow("stale", LIMIT, WINDOW_MS);
        limiter.allow("fresh", LIMIT, WINDOW_MS);

        // 把 stale 条目的窗口起点拨回 2 小时前（反射注入，模拟时间流逝）
        Field f = IpRateLimiter.class.getDeclaredField("windows");
        f.setAccessible(true);
        ConcurrentMap<String, Object> windows = (ConcurrentMap<String, Object>) f.get(limiter);
        Object staleWindow = windows.get("stale");
        Field startedAt = staleWindow.getClass().getDeclaredField("startedAt");
        startedAt.setAccessible(true);
        startedAt.setLong(staleWindow, System.currentTimeMillis() - 2 * 60 * 60 * 1000L);

        limiter.cleanup();

        assertTrue(!windows.containsKey("stale"), "过期条目应被剔除");
        assertTrue(windows.containsKey("fresh"), "活跃条目应保留");
        // 清理后限流状态不受影响：fresh 的计数（1 次）应被保留，limit=2 时第 2 次放行、第 3 次限流
        assertEquals(0, limiter.allow("fresh", 2, WINDOW_MS), "活跃条目计数应保留");
        assertTrue(limiter.allow("fresh", 2, WINDOW_MS) > 0, "第 3 次应被限流");
    }
}
