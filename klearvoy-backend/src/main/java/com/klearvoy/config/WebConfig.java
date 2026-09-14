package com.klearvoy.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.filter.CorsFilter;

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

    @Bean
    public CorsFilter corsFilter() {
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

        return new CorsFilter(source);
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

    private boolean isWildcard(List<String> patterns) {
        return patterns.isEmpty() || (patterns.size() == 1 && "*".equals(patterns.get(0)));
    }
}
