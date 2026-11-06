package com.klearvoy.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.Arrays;
import java.util.List;

@Configuration
public class WebConfig {

    private final Environment env;

    /**
     * CORS 允许来源（逗号分隔的 origin 模式）。
     * dev 缺省 {@code *}（配合 allowCredentials，仅限本地跨端口开发）；
     * 生产必须收敛，经配置项 {@code app.cors.allowed-origin-patterns}（环境变量
     * {@code CORS_ALLOWED_ORIGINS}）注入官网/admin 域名白名单。
     */
    @Value("${app.cors.allowed-origin-patterns:*}")
    private String allowedOriginPatterns;

    public WebConfig(Environment env) {
        this.env = env;
    }

    /**
     * CORS 配置源——交给 **Spring Security 过滤链**在**授权之前**处理
     * （{@code SecurityConfig} 的 {@code .cors(Customizer.withDefaults())} 会按类型取到这个 bean）。
     *
     * <p><b>为什么不注册成独立的 {@code CorsFilter} bean（OP-84）</b>：那样它排在安全链**之后**，
     * 被安全链拒绝的请求（401/403）根本走不到它，响应不带 CORS 头 → 浏览器只报一句
     * {@code blocked by CORS policy: No 'Access-Control-Allow-Origin' header}，
     * 把真正的 401 盖住（OP-83 排查时就走了一次这个弯路：先怀疑 CORS 白名单，实际是被鉴权拒了）。
     * 交给安全链之后，预检在授权前就被短路放行，被拒响应也带 CORS 头。
     *
     * <p>⚠️ <b>CORS 只能有一处</b>：安全链已处理时若再留一个 {@code CorsFilter} bean，
     * 响应会带两个 {@code Access-Control-Allow-Origin}，浏览器直接拒绝（比不修更坏）。
     * 回归测试 {@code CorsPreflightIntegrationTest} 断言该响应头**恰好出现一次**。
     */
    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        List<String> patterns = resolveOriginPatterns();

        // OP-32：prod 下白名单缺失或仍为通配时拒绝启动（此前回退 * + allowCredentials，
        // 等于任意站点可发携带凭据的跨域请求，只靠部署人肉配置收敛）。
        if (env.acceptsProfiles(Profiles.of("prod")) && isWildcard(patterns)) {
            throw new IllegalStateException(
                    "prod profile 下必须配置 app.cors.allowed-origin-patterns 白名单"
                            + "（环境变量 CORS_ALLOWED_ORIGINS），拒绝以通配符 CORS 启动");
        }

        CorsConfiguration config = new CorsConfiguration();
        config.setAllowCredentials(true);
        config.setAllowedOriginPatterns(patterns);
        config.setAllowedHeaders(Arrays.asList("*"));
        config.setAllowedMethods(Arrays.asList("GET", "POST", "PUT", "DELETE", "OPTIONS"));
        config.setExposedHeaders(Arrays.asList("X-New-Token"));

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", config);

        return source;
    }

    /** 逗号分隔字符串 → origin 模式列表；空白/缺省回退为通配（仅应出现在 dev）。 */
    private List<String> resolveOriginPatterns() {
        if (allowedOriginPatterns == null || allowedOriginPatterns.isBlank()) {
            return List.of("*");
        }
        return Arrays.stream(allowedOriginPatterns.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .toList();
    }

    /**
     * KV-38：只要列表里**任一**项含 {@code *} 就算通配。
     *
     * <p>此前只拒绝「恰好单个 *」，于是 {@code https://klearvoy.com,*} 能通过启动检查，
     * 而 {@code setAllowedOriginPatterns} 会按通配匹配任意 Origin，且 {@code allowCredentials(true)}
     * 会把请求 Origin 回显 —— 等于白名单被一个多余星号整体失效。
     */
    private boolean isWildcard(List<String> patterns) {
        return patterns.isEmpty() || patterns.stream().anyMatch(p -> p.contains("*"));
    }
}
