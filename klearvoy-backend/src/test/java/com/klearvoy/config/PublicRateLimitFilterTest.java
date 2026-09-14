package com.klearvoy.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.JsonNode;
import com.klearvoy.security.IpRateLimiter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

/** 公开端点限流过滤器：联系表单/注册按 IP 限流，命中返回 429。 */
public class PublicRateLimitFilterTest {

    private final ObjectMapper mapper = new ObjectMapper();

    private FilterChain countingChain(AtomicInteger counter) {
        return (request, response) -> counter.incrementAndGet();
    }

    private MockHttpServletRequest post(String uri, String remoteAddr) {
        MockHttpServletRequest req = new MockHttpServletRequest("POST", uri);
        req.setRemoteAddr(remoteAddr);
        return req;
    }

    @Test
    @DisplayName("同一 IP 超过联系表单阈值后返回 429 且不进入业务链（OP-50：阈值已下调为 5 次/分）")
    void contactOverLimit_returns429() throws Exception {
        IpRateLimiter limiter = new IpRateLimiter();
        PublicRateLimitFilter filter = new PublicRateLimitFilter(limiter);
        AtomicInteger chainHits = new AtomicInteger();

        MockHttpServletResponse limited = null;
        for (int i = 0; i < 6; i++) {
            MockHttpServletResponse resp = new MockHttpServletResponse();
            filter.doFilter(post("/api/contacts", "1.2.3.4"), resp, countingChain(chainHits));
            if (i == 5) {
                limited = resp;
            }
        }

        assertEquals(5, chainHits.get(), "前 5 次应进入业务链，第 6 次被拦截");
        assertNotNull(limited);
        assertEquals(429, limited.getStatus());
        assertNotNull(limited.getHeader("Retry-After"));
        JsonNode body = mapper.readTree(limited.getContentAsString());
        assertEquals("RATE_LIMITED", body.get("message").asText());
    }

    @Test
    @DisplayName("不同 IP 各自计数，不互相拖累")
    void differentIps_independentWindows() throws Exception {
        IpRateLimiter limiter = new IpRateLimiter();
        PublicRateLimitFilter filter = new PublicRateLimitFilter(limiter);
        AtomicInteger chainHitsA = new AtomicInteger();
        AtomicInteger chainHitsB = new AtomicInteger();

        for (int i = 0; i < 5; i++) {
            filter.doFilter(post("/api/contacts", "10.0.0.1"), new MockHttpServletResponse(), countingChain(chainHitsA));
        }
        MockHttpServletResponse ipBResp = new MockHttpServletResponse();
        filter.doFilter(post("/api/contacts", "10.0.0.2"), ipBResp, countingChain(chainHitsB));

        assertEquals(200, ipBResp.getStatus(), "新 IP 第一次请求不应被限流");
        assertEquals(1, chainHitsB.get());
        // 同 IP 第 6 次仍被限
        MockHttpServletResponse again = new MockHttpServletResponse();
        filter.doFilter(post("/api/contacts", "10.0.0.1"), again, countingChain(chainHitsA));
        assertEquals(429, again.getStatus());
    }

    @Test
    @DisplayName("GET 与未列入规则的路径不受限流过滤器影响")
    void nonTargetedRequests_passThrough() throws Exception {
        PublicRateLimitFilter filter = new PublicRateLimitFilter(new IpRateLimiter());
        AtomicInteger chainHits = new AtomicInteger();

        MockHttpServletRequest getReq = new MockHttpServletRequest("GET", "/api/contacts");
        getReq.setRemoteAddr("1.2.3.4");
        filter.doFilter(getReq, new MockHttpServletResponse(), countingChain(chainHits));

        assertEquals(1, chainHits.get());
    }
}
