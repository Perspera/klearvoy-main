
package com.klearvoy.config;

import com.klearvoy.service.CustomUserDetailsService;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.AuthenticationProvider;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
public class SecurityConfig {

    private final CustomUserDetailsService userDetailsService;
    private final JwtAuthenticationFilter jwtAuthenticationFilter;
    private final RestAuthErrorHandler restAuthErrorHandler;

    public SecurityConfig(CustomUserDetailsService userDetailsService,
                          JwtAuthenticationFilter jwtAuthenticationFilter,
                          RestAuthErrorHandler restAuthErrorHandler) {
        this.userDetailsService = userDetailsService;
        this.jwtAuthenticationFilter = jwtAuthenticationFilter;
        this.restAuthErrorHandler = restAuthErrorHandler;
    }

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
            .csrf(AbstractHttpConfigurer::disable)
            .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(auth -> auth
                .requestMatchers("/api/auth/register", "/api/auth/login", "/api/auth/logout").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/products/admin/**").hasRole("ADMIN")  // 管理端读取（含内部字段）
                .requestMatchers(HttpMethod.GET, "/api/products/**").permitAll()  // 允许公开查看产品
                .requestMatchers(HttpMethod.POST, "/api/contacts").permitAll()  // 允许公开提交联系表单
                .requestMatchers(HttpMethod.GET, "/api/files/**").authenticated()  // 文件查询需登录
                .requestMatchers("/api/files/admin/**").hasRole("ADMIN")  // 文件管理需ADMIN
                .requestMatchers(HttpMethod.GET, "/api/public/settings").permitAll()  // 允许公开读取网站设置
                .requestMatchers(HttpMethod.GET, "/api/public/cases").permitAll()  // 允许公开读取案例
                .requestMatchers(HttpMethod.GET, "/api/public/news").permitAll()  // 允许公开读取新闻
                .requestMatchers(HttpMethod.GET, "/api/public/health", "/api/public/health/readiness").permitAll()  // 健康检查（liveness + readiness，Nginx/探活/发布流程）
                .requestMatchers(HttpMethod.GET, "/api/series").permitAll()  // 允许公开查看系列
                .requestMatchers(HttpMethod.GET, "/api/materials").permitAll()  // 允许公开查看材质
                .requestMatchers(HttpMethod.GET, "/api/installation-methods").permitAll()  // 允许公开查看安装方式
                .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()  // 允许所有OPTIONS预检请求
                // OP-59：API 契约面要求 ADMIN，且**不给 permitAll**。契约面会完整列出全部端点
                // 与内部字段结构（含 /api/products/admin/** 这类管理端接口），permitAll 等于把
                // 接口清单对全网公开；要求 ADMIN 让"将来有人在 prod 误开 springdoc"只影响
                // 已登录管理员。prod 另有整体关闭（application-prod.yml），两层独立生效。
                .requestMatchers("/v3/api-docs/**", "/swagger-ui/**", "/swagger-ui.html").hasRole("ADMIN")
                .anyRequest().authenticated()
            )
            .authenticationProvider(authenticationProvider())
            .exceptionHandling(ex -> ex
                    .authenticationEntryPoint(restAuthErrorHandler)
                    .accessDeniedHandler(restAuthErrorHandler))
            .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class);
        
        return http.build();
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public AuthenticationProvider authenticationProvider() {
        DaoAuthenticationProvider authProvider = new DaoAuthenticationProvider();
        authProvider.setUserDetailsService(userDetailsService);
        authProvider.setPasswordEncoder(passwordEncoder());
        return authProvider;
    }

    @Bean
    public AuthenticationManager authenticationManager(AuthenticationConfiguration config) throws Exception {
        return config.getAuthenticationManager();
    }
}
