
package com.klearvoy.config;

import com.klearvoy.service.CustomUserDetailsService;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.AuthenticationProvider;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.Customizer;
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
            // CORS 交给安全链处理（OP-84）：`WebConfig` 提供 `CorsConfigurationSource` bean，
            // 这里启用后 Spring Security 会把 CorsFilter 插到**授权之前**——预检被短路放行，
            // 且**被拒绝的响应（401/403）也带 CORS 头**。此前 CORS 由 `WebConfig` 里独立的
            // CorsFilter bean 提供，它排在安全链之后：401 是安全链直接返回的、根本走不到它，
            // 于是响应不带 CORS 头，浏览器只报 "blocked by CORS policy"，把真正的 401 盖住。
            .cors(Customizer.withDefaults())
            .csrf(AbstractHttpConfigurer::disable)
            .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(auth -> auth
                // CORS 预检规则**保持排在最前**（防空转的兜底，别往下挪）。
                // 上面的 `.cors()` 已经会在授权之前短路放行预检，所以这条不是唯一防线了；
                // 但 `authorizeHttpRequests` 是"先匹配先赢"，预检按规范**不带** Authorization，
                // 只要有人把这条挪到某条"要求认证/角色"的规则之后、又恰好关掉 `.cors()`，
                // 预检就会被判 401。实测过这个组合：`/api/files/admin/**`（不限方法）曾排在本行之前，
                // 导致本地跨端口开发（:3000/:3211 → :8080）时后台"文件库"整页取不到数据（OP-83）。
                // 回归测试：CorsPreflightIntegrationTest（真实容器，覆盖 10 条路径 + 被拒响应带 CORS 头）。
                .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()  // 允许所有OPTIONS预检请求
                .requestMatchers("/api/auth/register", "/api/auth/login", "/api/auth/logout").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/products/admin/**").hasRole("ADMIN")  // 管理端读取（含内部字段）
                // 编码存在性探针只给后台创建/编辑做查重（ProductForm 失焦）。
                // 口径是「任一未删除编码」，含停产/测试中，所以不能对匿名开放。
                // **必须排在下面 `GET /api/products/**` permitAll 之前**（先匹配先赢）。
                // 方法上另有 @PreAuthorize：两条都在时，漏掉其中一条仍是 ADMIN；
                // 两条都漏，匿名 true/false 就能探出未发布编码是否占用。
                // 回归：ProductCompanyCodeExistsAuthorizationIntegrationTest。
                .requestMatchers(HttpMethod.GET, "/api/products/check-code/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.GET, "/api/products/**").permitAll()  // 允许公开查看产品
                .requestMatchers(HttpMethod.POST, "/api/contacts").permitAll()  // 允许公开提交联系表单
                // OP-96：管理端文件库**必须排在下面那条 `GET /api/files/**` 之前**。
                // `authorizeHttpRequests` 是"先匹配先赢"。两条现在都是 hasRole("ADMIN")，
                // 但 `FileController#listAllFiles` 仍是该控制器里**唯一**没写 `@PreAuthorize` 的端点。
                // 若有人把下面这条改回 `.authenticated()` 并写到前面，`GET /api/files/admin/list`
                // 会先被它匹配走，ADMIN 规则对 GET 再次成为**死规则**——任何已审核通过的普通账号
                // 又能读到整个文件库（返回体含 filePath）。管理端模式排在宽泛通配之前，
                // 与上面产品读的写法一致。本行**仍在** OPTIONS 预检那条之后，不会重新触发 OP-83。
                //
                // `GET /api/files` 与 `GET /api/files/{id}` 原先只要求登录。FileResponse 对非敏感
                // 文件回 fileUrl，且无条件回 filePath；不带 businessId 时按 businessType 全表返回、
                // 无分页。已审核采购商因此能拉整库元数据。现与管理端同一口径：hasRole("ADMIN")。
                // 回归：FileAdminListAuthorizationIntegrationTest
                // （admin/list 三条保持；两条查询：匿名 401 / USER 403 / ADMIN 200）。
                .requestMatchers("/api/files/admin/**").hasRole("ADMIN")  // 文件管理需ADMIN
                .requestMatchers(HttpMethod.GET, "/api/files/**").hasRole("ADMIN")  // 文件查询需ADMIN
                .requestMatchers(HttpMethod.GET, "/api/public/settings").permitAll()  // 允许公开读取网站设置
                // OP-09：上面的匹配是**精确路径**，不会自动覆盖子路径，所以单条端点必须单独列出。
                // 少写这一条的症状很隐蔽：匿名访客 401，而本地带 token 自测（或已登录的浏览器）
                // 一切正常——只在无痕窗口/线上才暴露。回归测试：PublicContentIntegrationTest。
                // 用单段通配 `*` 而不是 `**`：只放行 `/api/public/news/{id}` 这一层，
                // 将来若在该路径下加子资源（如 `/{id}/attachments`），会**默认拒绝**并要求显式登记。
                .requestMatchers(HttpMethod.GET, "/api/public/cases", "/api/public/cases/*").permitAll()  // 允许公开读取案例（列表 + 单条）
                .requestMatchers(HttpMethod.GET, "/api/public/news", "/api/public/news/*").permitAll()  // 允许公开读取新闻（列表 + 单条）
                .requestMatchers(HttpMethod.GET, "/api/public/health", "/api/public/health/readiness").permitAll()  // 健康检查（liveness + readiness，Nginx/探活/发布流程）
                .requestMatchers(HttpMethod.GET, "/api/series").permitAll()  // 允许公开查看系列
                // G1：series 管理端读（含 draft 译文）。**必须显式登记**——上面 `GET /api/series`
                // 是**精确路径**，不覆盖子路径；漏登记会让 `/api/series/admin/list` 落到末尾的
                // `anyRequest().authenticated()`，于是**任何已登录用户都能读到含草稿的译文**
                // （= 把未校对的机翻内容提前泄露给普通用户）。放在 `anyRequest()` 之前（先匹配先赢）。
                .requestMatchers(HttpMethod.GET, "/api/series/admin/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.GET, "/api/materials").permitAll()  // 允许公开查看材质
                .requestMatchers(HttpMethod.GET, "/api/installation-methods").permitAll()  // 允许公开查看安装方式
                // T03：字典管理端读（含 draft 译文）必须显式登记为 ADMIN——上面那两条是**精确路径**，
                // 不覆盖子路径；漏登记会让 `/admin/list` 落到末尾的 anyRequest().authenticated()，
                // 于是任何已登录用户都能读到含草稿的译文（= 把未校对的机翻提前泄露给普通用户）。
                // 与 series 的 G1 处理同口径（先匹配先赢，放在宽泛规则之前）。
                .requestMatchers(HttpMethod.GET, "/api/materials/admin/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.GET, "/api/installation-methods/admin/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.GET, "/api/product-categories/admin/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.GET, "/api/product-styles/admin/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.GET, "/api/surface-finishes/admin/**").hasRole("ADMIN")
                // T03：产品类目 / 风格系列 / 表面处理 三个新字典。
                // 公开读只回 reviewed 译文；管理端读（/admin/list，含 draft）必须显式登记为 ADMIN——
                // 上面的 `GET /api/product-categories` 等是**精确路径**，不覆盖子路径，漏登记会让
                // `/admin/list` 落到末尾的 anyRequest().authenticated()（任何已登录用户都能读到草稿）。
                // 放在 anyRequest() 之前（先匹配先赢）。
                .requestMatchers(HttpMethod.GET, "/api/product-categories").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/product-categories/admin/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.GET, "/api/product-styles").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/product-styles/admin/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.GET, "/api/surface-finishes").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/surface-finishes/admin/**").hasRole("ADMIN")
                // OP-59：API 契约面要求 ADMIN，且**不给 permitAll**。契约面会完整列出全部端点
                // 与内部字段结构（含 /api/products/admin/** 这类管理端接口），permitAll 等于把
                // 接口清单对全网公开；要求 ADMIN 让"将来有人在 prod 误开 springdoc"只影响
                // 已登录管理员。prod 另有整体关闭（application-prod.yml），两层独立生效。
                .requestMatchers("/v3/api-docs/**", "/swagger-ui/**", "/swagger-ui.html").hasRole("ADMIN")
                // 机翻 / 校对管理端点（T05）：**必须显式登记为 ADMIN**。
                // 若漏了这条，它会落到末尾的 `anyRequest().authenticated()`——任何"已登录但非 ADMIN"
                // 的用户（含普通 USER）都能触发机翻（烧钱）、并能把机翻草稿标成 reviewed
                // （= 静默伪造已校对内容，绕过人工校对）。这是本批最大的安全陷阱。
                // 放在 `anyRequest()` **之前**（authorizeHttpRequests 是"先匹配先赢"）。
                .requestMatchers("/api/admin/translations/**").hasRole("ADMIN")
                // A-08（架构评审）：**管理面路径级兜底**。
                // 此前只有上面那一条 `/api/admin/translations/**`，其余 `/api/admin/{logs,users}` 与
                // 将来的管理端点**全部落到末尾的 `anyRequest().authenticated()`** → 权限纯靠
                // `@PreAuthorize` 逐点声明。已逐一核对**当前无现存漏洞**（`OperationLogController`
                // 与 `UserAdminController` 都写了**类级** `@PreAuthorize`），但这是**结构性脆弱**：
                // 新增一个忘写注解的 `/api/admin/*` 控制器 = 任何"已登录但非 ADMIN"的普通采购商
                // 即可访问，且**不会有任何测试或门禁变红**。
                // 兜底把该风险从"靠人记得"降为"不可能"——漏注解也仍是 ADMIN-only（默认拒绝）。
                // 位置：必须在 `anyRequest()` **之前**（先匹配先赢）；放在 translations 那条之后
                // 不影响后者（更具体的规则先命中，两者结论一致，无遮蔽）。
                // 回归测试：AdminAreaAuthorizationIntegrationTest（USER 403 / ADMIN 200 +
                // 一条**故意不带注解的探针控制器**证明兜底真实生效）。
                .requestMatchers("/api/admin/**").hasRole("ADMIN")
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
