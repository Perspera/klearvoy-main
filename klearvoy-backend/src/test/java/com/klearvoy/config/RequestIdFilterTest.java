package com.klearvoy.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletRequest;
import jakarta.servlet.ServletResponse;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;

/**
 * O6 可观测性：requestId 过滤器单测——透传/生成、响应头回显、非法字符清洗、MDC 清理。
 * 纯单元测试，不起 Spring 上下文。
 */
public class RequestIdFilterTest {

    private final RequestIdFilter filter = new RequestIdFilter();

    /** 执行过滤器并在"链内"捕获 MDC 值，返回 {链内值, 响应}。 */
    private Object[] run(MockHttpServletRequest req) throws Exception {
        AtomicReference<String> seen = new AtomicReference<>();
        MockHttpServletResponse resp = new MockHttpServletResponse();
        FilterChain chain = new FilterChain() {
            @Override
            public void doFilter(ServletRequest request, ServletResponse response) {
                seen.set(MDC.get(RequestIdFilter.MDC_KEY));
            }
        };
        filter.doFilter(req, resp, chain);
        return new Object[]{seen.get(), resp};
    }

    @Test
    @DisplayName("透传上游 X-Request-Id，响应回显，处理完清除 MDC")
    void passthrough_headerEchoedAndMdcCleared() throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest();
        req.addHeader(RequestIdFilter.HEADER, "req-abc-123");
        Object[] out = run(req);
        String seen = (String) out[0];
        MockHttpServletResponse resp = (MockHttpServletResponse) out[1];

        assertEquals("req-abc-123", seen);
        assertEquals("req-abc-123", resp.getHeader(RequestIdFilter.HEADER));
        assertNull(MDC.get(RequestIdFilter.MDC_KEY), "请求结束后 MDC 必须清理，防止线程复用串号");
    }

    @Test
    @DisplayName("上游未携带时生成 UUID，且响应头与链内 MDC 一致")
    void missingHeader_generatesUuid() throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest();
        Object[] out = run(req);
        String seen = (String) out[0];
        MockHttpServletResponse resp = (MockHttpServletResponse) out[1];

        assertNotNull(seen);
        assertFalse(seen.isEmpty());
        assertEquals(seen, resp.getHeader(RequestIdFilter.HEADER));
        assertNull(MDC.get(RequestIdFilter.MDC_KEY));
    }

    @Test
    @DisplayName("含换行/尖括号等脏字符的 header 被清洗后使用")
    void dirtyHeader_isSanitized() throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest();
        req.addHeader(RequestIdFilter.HEADER, "a\r\nb<c>d");
        Object[] out = run(req);
        String seen = (String) out[0];
        MockHttpServletResponse resp = (MockHttpServletResponse) out[1];

        assertEquals("abcd", seen, "仅保留字母数字._-");
        assertEquals("abcd", resp.getHeader(RequestIdFilter.HEADER));
        assertNull(MDC.get(RequestIdFilter.MDC_KEY));
    }

    @Test
    @DisplayName("超长 header 被截断到 64 字符")
    void longHeader_truncatedTo64() throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest();
        String longId = "x".repeat(100);
        req.addHeader(RequestIdFilter.HEADER, longId);
        Object[] out = run(req);
        String seen = (String) out[0];
        MockHttpServletResponse resp = (MockHttpServletResponse) out[1];

        assertEquals(64, seen.length());
        assertEquals(64, resp.getHeader(RequestIdFilter.HEADER).length());
        assertNull(MDC.get(RequestIdFilter.MDC_KEY));
    }
}
