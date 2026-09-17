package com.klearvoy.config;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.filter.CorsFilter;

import static org.junit.jupiter.api.Assertions.*;

/**
 * CORS 白名单配置化——配置收敛后非白名单 Origin 被拒，白名单/通配放行；
 * prod 下通配/缺失白名单拒绝启动（OP-32 fail-fast）。
 * 纯单元测试：直接构造 WebConfig 并运行其 CORS 配置源。
 *
 * <p>OP-84 后 WebConfig 提供的是 {@code CorsConfigurationSource}（交给安全链在授权前处理），
 * 不再自己注册 {@code CorsFilter} bean；这里手工包一层 {@code CorsFilter} 来执行，
 * 语义与 Spring Security 的 {@code .cors()} 内部完全一致（它就是拿这个 source 建 CorsFilter）。
 */
public class WebConfigCorsTest {

    private CorsFilter filterWithPatterns(String patterns) {
        return filterWithPatterns(patterns, new MockEnvironment());
    }

    private CorsFilter filterWithPatterns(String patterns, MockEnvironment env) {
        WebConfig webConfig = new WebConfig(env);
        ReflectionTestUtils.setField(webConfig, "allowedOriginPatterns", patterns);
        return new CorsFilter(webConfig.corsConfigurationSource());
    }

    private MockHttpServletRequest preflight(String origin) {
        MockHttpServletRequest req = new MockHttpServletRequest("OPTIONS", "/api/auth/login");
        req.addHeader("Origin", origin);
        req.addHeader("Access-Control-Request-Method", "POST");
        return req;
    }

    @Test
    @DisplayName("配置白名单后，非白名单 Origin 预检被拒（403）")
    void disallowedOrigin_preflightRejected() throws Exception {
        CorsFilter filter = filterWithPatterns("https://www.klearvoy.com,https://admin.klearvoy.com");
        MockHttpServletResponse resp = new MockHttpServletResponse();

        filter.doFilter(preflight("https://evil.example"), resp, new MockFilterChain());

        assertEquals(403, resp.getStatus(), "非白名单 Origin 应被拒绝");
    }

    @Test
    @DisplayName("配置白名单后，白名单 Origin 预检放行并回显 CORS 头")
    void allowedOrigin_preflightOk() throws Exception {
        CorsFilter filter = filterWithPatterns("https://www.klearvoy.com");
        MockHttpServletResponse resp = new MockHttpServletResponse();

        filter.doFilter(preflight("https://www.klearvoy.com"), resp, new MockFilterChain());

        assertEquals(200, resp.getStatus());
        assertEquals("https://www.klearvoy.com", resp.getHeader("Access-Control-Allow-Origin"));
        assertEquals("true", resp.getHeader("Access-Control-Allow-Credentials"));
    }

    @Test
    @DisplayName("缺省（*）仍放行任意 Origin —— 仅限 dev")
    void defaultWildcard_stillAllows() throws Exception {
        CorsFilter filter = filterWithPatterns("*");
        MockHttpServletResponse resp = new MockHttpServletResponse();

        filter.doFilter(preflight("https://localhost:3000"), resp, new MockFilterChain());

        assertEquals(200, resp.getStatus());
        assertNotNull(resp.getHeader("Access-Control-Allow-Origin"));
    }

    @Test
    @DisplayName("空白配置回退为通配")
    void blankPatterns_fallbackToWildcard() throws Exception {
        CorsFilter filter = filterWithPatterns("   ");
        MockHttpServletResponse resp = new MockHttpServletResponse();

        filter.doFilter(preflight("https://localhost:3000"), resp, new MockFilterChain());

        assertEquals(200, resp.getStatus());
    }

    @Test
    @DisplayName("prod 下空白/通配白名单拒绝启动（OP-32 fail-fast）")
    void prodWildcard_failsFast() {
        MockEnvironment env = new MockEnvironment();
        env.setActiveProfiles("prod");

        assertThrows(IllegalStateException.class, () -> filterWithPatterns("*", env));
        assertThrows(IllegalStateException.class, () -> filterWithPatterns("  ", env));
        assertThrows(IllegalStateException.class, () -> filterWithPatterns(null, env));
    }

    @Test
    @DisplayName("prod 下配置了真实白名单可正常启动（OP-32）")
    void prodWhitelist_ok() throws Exception {
        MockEnvironment env = new MockEnvironment();
        env.setActiveProfiles("prod");
        CorsFilter filter = filterWithPatterns("https://www.klearvoy.com", env);

        MockHttpServletResponse resp = new MockHttpServletResponse();
        filter.doFilter(preflight("https://www.klearvoy.com"), resp, new MockFilterChain());

        assertEquals(200, resp.getStatus());
    }
}
