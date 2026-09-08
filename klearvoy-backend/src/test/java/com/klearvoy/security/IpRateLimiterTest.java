package com.klearvoy.security;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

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
}
