package com.klearvoy.config;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.env.PropertySource;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.io.ClassPathResource;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.filter.CorsFilter;

import java.io.IOException;
import java.util.List;
import java.util.Map;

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
        // KV-38：白名单后面误加一个星号同样必须拒绝启动（列表里任一 * 都算通配）。
        assertThrows(IllegalStateException.class,
                () -> filterWithPatterns("https://www.klearvoy.com,*", env));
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

    /**
     * prod 白名单必须能由**文档里写的那个环境变量名**驱动。
     *
     * <p>背景（部署前实测发现的接线缺陷）：`WebConfig` 读的属性是
     * {@code app.cors.allowed-origin-patterns}，而三份文档与 `klearvoy-web/.env.example` 让部署人写的
     * 环境变量名是 `CORS_ALLOWED_ORIGINS` —— Spring 的松散绑定**不会**把后者映射到前者
     * （它只认 `APP_CORS_ALLOWED_ORIGIN_PATTERNS`），而 `application-prod.yml` 此前又没有这一项。
     * 实测 A/B（只换这一个变量名）：用文档里的名字 → 启动失败；用松散绑定的名字 → 正常启动。
     * 也就是说"按文档部署"的结果是 **prod 起不来**，而且报的是"必须配置白名单"，
     * 看起来像没配白名单、实际是名字没接上，会把排查方向带偏。
     *
     * <p>现在 `application-prod.yml` 显式写了
     * {@code app.cors.allowed-origin-patterns: ${CORS_ALLOWED_ORIGINS}}，本用例把这条接线钉住：
     * 从**真实 YAML** 加载属性源，注入那个名字才能解析出值，且**没有默认值**——
     * 少了就直接失败并点名变量，不会静默回退 `*`。
     */
    @Test
    @DisplayName("prod 白名单由 CORS_ALLOWED_ORIGINS 驱动，且无默认值（OP-32 接线）")
    void prodWhitelist_wiredFromDocumentedEnvVar() throws IOException {
        ConfigurableEnvironment env = prodYamlEnvironment();
        String property = "app.cors.allowed-origin-patterns";

        assertThrows(IllegalArgumentException.class, () -> env.getProperty(property),
                "不给 CORS_ALLOWED_ORIGINS 时必须解析失败：有默认值就等于把白名单静默放回通配");

        env.getPropertySources().addFirst(new MapPropertySource(
                "drill", Map.of("CORS_ALLOWED_ORIGINS", "https://www.klearvoy.com")));
        assertEquals("https://www.klearvoy.com", env.getProperty(property),
                "文档里写的 CORS_ALLOWED_ORIGINS 必须真的能驱动这个属性");
    }

    /** 只加载 {@code application-prod.yml}（不叠 application.yml）：要验的就是这个文件里的接线。 */
    private ConfigurableEnvironment prodYamlEnvironment() throws IOException {
        List<PropertySource<?>> sources = new YamlPropertySourceLoader()
                .load("application-prod.yml", new ClassPathResource("application-prod.yml"));
        ConfigurableEnvironment env = new StandardEnvironment();
        sources.forEach(source -> env.getPropertySources().addLast(source));
        return env;
    }
}
