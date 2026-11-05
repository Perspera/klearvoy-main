
package com.klearvoy.config;

import com.klearvoy.service.CustomUserDetailsService;
import jakarta.servlet.DispatcherType;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.authentication.AccountExpiredException;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.AuthenticationProvider;
import org.springframework.security.authentication.CredentialsExpiredException;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.authentication.LockedException;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsChecker;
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
            // CORS 交给安全链处理（OP-84）：`WebConfig` 提供 `CorsConfigurationSource` bean，
            // 这里启用后 Spring Security 会把 CorsFilter 插到**授权之前**——预检被短路放行，
            // 且**被拒绝的响应（401/403）也带 CORS 头**。此前 CORS 由 `WebConfig` 里独立的
            // CorsFilter bean 提供，它排在安全链之后：401 是安全链直接返回的、根本走不到它，
            // 于是响应不带 CORS 头，浏览器只报 "blocked by CORS policy"，把真正的 401 盖住。
            .cors(Customizer.withDefaults())
            .csrf(AbstractHttpConfigurer::disable)
            .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            // 授权规则**先匹配先赢**：越具体的规则越靠前，末尾 `denyAll()` 兜底。
            // 公开集合（permitAll）就是下面显式登记的那些；新增端点不登记即不可达。
            // 回归测试：DefaultDenyAuthorizationIntegrationTest（未登记路径对 USER/ADMIN 都拒绝）、
            // PublicEndpointAuthorizationSnapshotTest（公开面 24 条 / 受保护面 79 条逐条快照）。
            .authorizeHttpRequests(auth -> auth
                // ==================== 容器 ERROR 派发（内部再派发，非客户端路由） ====================
                // 容器在 `response.sendError(...)` / 异常逃出 DispatcherServlet 时会做 error dispatch
                // 转到 `/error`（`BasicErrorController`）。安全过滤器同样作用于 ERROR 派发，
                // 若不显式放行，末尾 `denyAll()` 会把它改写成 403「权限不足」，把真实的 4xx/5xx
                // 掩盖掉（与 OP-92 同一类缺陷，旧版表现为 401）。这里**只按 dispatcherType 匹配**，
                // 不按路径放行：直连 `GET /error`（REQUEST 派发）仍命中 `denyAll()`（匿名 401、
                // 已登录 403），不会因此变成匿名可达端点。
                // 回归测试：ErrorDispatchIntegrationTest。
                .dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()

                // CORS 预检必须排在最前（先匹配先赢）。`.cors()` 已在授权前短路预检，
                // 这条是第二道：有人关掉 `.cors()` 时预检也不会被判 401（OP-83）。
                .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()

                // ==================== 公开写入口（设计公开，仅此四条） ====================
                .requestMatchers(HttpMethod.POST,
                        "/api/auth/register", "/api/auth/login", "/api/auth/logout").permitAll()
                // 联系表单只放行**精确路径**；其余 `/api/contacts/**`（含 PUT/DELETE/导出）
                // 在下方显式 ADMIN。顺序不能反：先匹配先赢，`/**` 在前会把公开提交也挡掉。
                .requestMatchers(HttpMethod.POST, "/api/contacts").permitAll()

                // ==================== 公开读（设计公开） ====================
                .requestMatchers(HttpMethod.GET, "/api/public/settings").permitAll()
                // 单段 `*`（不是 `**`）：将来若加 `/{id}/子资源`，默认拒绝、必须显式登记。
                .requestMatchers(HttpMethod.GET, "/api/public/cases", "/api/public/cases/*").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/public/news", "/api/public/news/*").permitAll()
                .requestMatchers(HttpMethod.GET,
                        "/api/public/health", "/api/public/health/readiness").permitAll()
                // 字典公开读用**精确路径**，不覆盖 `/admin/list`；管理端读在下方单独登记。
                .requestMatchers(HttpMethod.GET, "/api/series").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/materials").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/installation-methods").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/product-categories").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/product-styles").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/surface-finishes").permitAll()

                // ==================== 产品：敏感读优先，公开读随后 ====================
                // 这三条**必须**排在下面 `GET /api/products/*` 之前——否则 `/export`、
                // `/check-code`、`/admin/**` 会先被公开的单段通配命中（先匹配先赢）。
                // `/export` 原先把 URL 层落在 `GET /api/products/**` permitAll，仅靠方法注解拦截；
                // 现在补上 URL 层 ADMIN（匿名直接 401，不再依赖注解是否被误删）。
                .requestMatchers(HttpMethod.GET, "/api/products/export").hasRole("ADMIN")
                .requestMatchers(HttpMethod.GET, "/api/products/check-code/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.GET, "/api/products/admin/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.GET, "/api/products/search").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/products/code/**").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/products/material/**").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/products").permitAll()
                // `/{id}` 详情：单段通配，只匹配一层；上面的 ADMIN 规则已先行命中保留路径。
                .requestMatchers(HttpMethod.GET, "/api/products/*").permitAll()

                // ==================== 文件：全方法 ADMIN ====================
                // 原规则只限定 GET；upload / batch-upload / delete 仅靠方法注解。
                // 改为全方法后，URL 层与 `@PreAuthorize` 两层独立生效。
                .requestMatchers("/api/files", "/api/files/**").hasRole("ADMIN")

                // ==================== 联系表单：POST 已放行，其余全方法 ADMIN ====================
                // 读列表/详情/按状态、PUT 处理、DELETE、CSV 导出全部落在这一条。
                .requestMatchers("/api/contacts", "/api/contacts/**").hasRole("ADMIN")

                // ==================== 字典管理端读（含 draft 译文） ====================
                .requestMatchers(HttpMethod.GET, "/api/series/admin/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.GET, "/api/materials/admin/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.GET, "/api/installation-methods/admin/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.GET, "/api/product-categories/admin/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.GET, "/api/product-styles/admin/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.GET, "/api/surface-finishes/admin/**").hasRole("ADMIN")

                // ==================== 字典写：按方法显式 ADMIN ====================
                // 原来三条写方法都落到 `authenticated()`，仅靠方法注解。这里按方法登记。
                .requestMatchers(HttpMethod.POST,
                        "/api/series", "/api/materials", "/api/installation-methods",
                        "/api/product-categories", "/api/product-styles", "/api/surface-finishes")
                    .hasRole("ADMIN")
                .requestMatchers(HttpMethod.PUT,
                        "/api/series/**", "/api/materials/**", "/api/installation-methods/**",
                        "/api/product-categories/**", "/api/product-styles/**", "/api/surface-finishes/**")
                    .hasRole("ADMIN")
                .requestMatchers(HttpMethod.DELETE,
                        "/api/series/**", "/api/materials/**", "/api/installation-methods/**",
                        "/api/product-categories/**", "/api/product-styles/**", "/api/surface-finishes/**")
                    .hasRole("ADMIN")

                // ==================== 产品写：按方法显式 ADMIN ====================
                // 覆盖 create / copy / update / delete / batch delete / restore / purge。
                .requestMatchers(HttpMethod.POST, "/api/products", "/api/products/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.PUT, "/api/products/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.DELETE, "/api/products/**").hasRole("ADMIN")

                // ==================== 契约面 / 管理面 ====================
                // OP-59：契约面完整列出内部结构，不给 permitAll；prod 另有整体关闭。
                .requestMatchers("/v3/api-docs/**", "/swagger-ui/**", "/swagger-ui.html").hasRole("ADMIN")
                // A-08：管理面路径级兜底。漏注解也是 ADMIN-only（默认拒绝），不再靠人记得。
                .requestMatchers("/api/admin/**").hasRole("ADMIN")

                // ==================== 本人信息 ====================
                // /me 只回当前认证主体，不接 id 入参，登录即可、无需角色。
                .requestMatchers(HttpMethod.GET, "/api/auth/me").authenticated()

                // ==================== 默认拒绝 ====================
                // 从 `authenticated()` 收口为 `denyAll()`：**任何未登记路径（含已登录 USER/ADMIN）
                // 一律 403**。新增端点必须显式登记，否则不可达——不存在"忘登记就自动放行"。
                .anyRequest().denyAll()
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
        // 默认登录前检查在 matches 之前就因 enabled=false 抛 DisabledException。
        // 邮箱不存在时 Spring 会做一次假比对，待审核账号却直接返回，耗时就能分辨这个邮箱已注册。
        // 只把「未启用」挪到比对之后：口令错仍是 BadCredentials；口令对才抛 DisabledException，
        // 由 AuthService.loginInternal 收成与错口令相同的 401，且不签发 Cookie。
        // 锁定、账号过期仍在比对前；凭证过期仍在比对后。
        authProvider.setPreAuthenticationChecks(new PrePasswordAccountStatusCheck());
        authProvider.setPostAuthenticationChecks(new PostPasswordAccountStatusCheck());
        return authProvider;
    }

    @Bean
    public AuthenticationManager authenticationManager(AuthenticationConfiguration config) throws Exception {
        return config.getAuthenticationManager();
    }

    /**
     * 口令比对之前的账号状态：锁定、账号过期。不含「未启用」——那一项在比对之后。
     * 文案与 Spring Security 默认检查一致。
     */
    private static final class PrePasswordAccountStatusCheck implements UserDetailsChecker {

        @Override
        public void check(UserDetails user) {
            if (!user.isAccountNonLocked()) {
                throw new LockedException("User account is locked");
            }
            if (!user.isAccountNonExpired()) {
                throw new AccountExpiredException("User account has expired");
            }
        }
    }

    /**
     * 口令比对成功之后的账号状态：未启用，然后凭证过期。
     * 未启用放在最前，这样「待审核且口令正确」仍抛 {@link DisabledException}，
     * 不会被凭证过期盖掉，也不会在比对失败时提前抛出。
     */
    private static final class PostPasswordAccountStatusCheck implements UserDetailsChecker {

        @Override
        public void check(UserDetails user) {
            if (!user.isEnabled()) {
                throw new DisabledException("User is disabled");
            }
            if (!user.isCredentialsNonExpired()) {
                throw new CredentialsExpiredException("User credentials have expired");
            }
        }
    }
}
