package com.klearvoy.config;

import com.klearvoy.repository.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;

import java.time.Duration;
import java.util.Map;

import static com.klearvoy.config.AuthTestSupport.ADMIN_EMAIL;
import static com.klearvoy.config.AuthTestSupport.bearer;
import static com.klearvoy.config.AuthTestSupport.createUser;
import static com.klearvoy.config.AuthTestSupport.token;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

/**
 * 未映射路径必须落 **4xx**，不能落 500（OP-91）——**在真实 servlet 容器里**验证。
 *
 * <p><b>口径变化（默认拒绝加固后）</b>：{@code SecurityConfig} 的兜底已由
 * {@code anyRequest().authenticated()} 收口为 {@code denyAll()}。因此「已登录用户访问未映射路径」
 * 不再走到 DispatcherServlet 的映射解析，而是直接在安全过滤器里被
 * {@link com.klearvoy.config.RestAuthErrorHandler} 判成 <b>403</b>（匿名仍是 401）。
 * 本测试的核心不变量因此收敛为「**4xx，绝不 5xx**」：地址打错不该进 5xx 错误率与告警输入。
 *
 * <p><b>为什么必须用真实容器而不是 MockMvc</b>：这条链涉及"过滤器先于 DispatcherServlet 的映射解析"
 * 这个装配顺序。MockMvc 默认不跑真实过滤器链，会测出一个**假的绿**（本仓在 OP-83 上吃过这个亏，
 * 见 {@code CorsPreflightIntegrationTest}）。
 *
 * <p><b>症状为什么隐蔽</b>：只有**已登录用户**看得见——匿名访客拿到的是 401，一切正常；
 * 已登录用户（或带 token 自测的开发者）拿到的是 500「服务器内部错误」。
 *
 * <p>数据源属性与 {@link CorsPreflightIntegrationTest} / {@link RequestShapeIntegrationTest} 一致，
 * 以复用同一个 Spring 上下文缓存；凭证与 token 的构造复用 {@link AuthTestSupport}
 * （不抄第二份——它存在的原因就是防止两处 claim 结构各自漂移）。
 */
@AutoConfigureTestRestTemplate
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_cors;MODE=MySQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.flyway.enabled=false",
        "spring.sql.init.mode=never",
        "aliyun.oss.bucket-name=test-bucket",
        "aliyun.oss.access-key-id=test-key",
        "aliyun.oss.access-key-secret=test-secret"
})
class NoResourceFoundIntegrationTest {

    /** 一定不存在的路径（无任何 Controller 映射，也不对应任何静态资源）。 */
    private static final String UNMAPPED = "/api/definitely-not-a-real-path";

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private UserRepository userRepository;

    private ResponseEntity<Map<String, Object>> get(String url, String token) {
        return rest.exchange(url, HttpMethod.GET,
                token == null ? HttpEntity.EMPTY : new HttpEntity<>(bearer(token)),
                new ParameterizedTypeReference<>() {});
    }

    private String adminToken() {
        createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);
        return token(ADMIN_EMAIL, "ADMIN", 0L, Duration.ofHours(1));
    }

    @Test
    @DisplayName("已登录用户访问未映射路径 → 403（默认拒绝，仍是 4xx 而非 500）")
    void unmappedPathWithToken_is4xxNot5xx() {
        ResponseEntity<Map<String, Object>> resp = get(UNMAPPED, adminToken());

        assertEquals(HttpStatus.FORBIDDEN, resp.getStatusCode(),
                "收口 denyAll 后未映射路径由安全过滤器直接判 403。核心不变量是 4xx："
                        + "落 500 会让已登录用户被'服务器内部错误'误导，"
                        + "而 5xx 又是告警输入，任何人都能凭构造 URL 灌噪声、淹掉真实的 500。");
    }

    @Test
    @DisplayName("响应体形状：403 也要是结构化 ApiResponse（success=false / ACCESS_DENIED / 权限不足）")
    void unmappedPathBody_isStructuredApiResponse() {
        ResponseEntity<Map<String, Object>> resp = get(UNMAPPED, adminToken());

        assertEquals(HttpStatus.FORBIDDEN, resp.getStatusCode());
        Map<String, Object> body = resp.getBody();
        assertNotNull(body);
        assertEquals(Boolean.FALSE, body.get("success"));
        assertEquals("ACCESS_DENIED", body.get("message"), "message 是机器码，前端按它做 i18n");
        assertEquals("权限不足", body.get("description"), "description 应是 ACCESS_DENIED 的中文文案");
        assertEquals(UNMAPPED, body.get("path"));
        assertNotNull(body.get("timestamp"));
    }

    @Test
    @DisplayName("不带 token 访问同一路径 → 仍 401（放行未映射路径 ≠ 放宽鉴权）")
    void unmappedPathWithoutToken_isStill401() {
        ResponseEntity<Map<String, Object>> resp = get(UNMAPPED, null);

        assertEquals(HttpStatus.UNAUTHORIZED, resp.getStatusCode(),
                "未映射路径不得对匿名放行——鉴权仍应排在映射解析之前。"
                        + "与 OP-83 的反向断言同口径。");
        Map<String, Object> body = resp.getBody();
        assertNotNull(body);
        assertEquals("UNAUTHORIZED", body.get("message"));
    }

    @Test
    @DisplayName("真实端点未被误伤：公开端点 GET /api/public/settings 仍 200")
    void realPublicEndpoint_stillWorks() {
        ResponseEntity<String> resp = rest.getForEntity("/api/public/settings", String.class);

        assertEquals(HttpStatus.OK, resp.getStatusCode(),
                "新 handler 只该接管'未映射路径'，不能把正常路由一并吃掉");
    }

    @Test
    @DisplayName("真实端点未被误伤：管理端点 GET /api/admin/settings（ADMIN token）仍 200")
    void realAdminEndpoint_stillWorks() {
        ResponseEntity<String> resp = rest.exchange("/api/admin/settings", HttpMethod.GET,
                new HttpEntity<>(bearer(adminToken())), String.class);

        assertEquals(HttpStatus.OK, resp.getStatusCode(),
                "带 token 的已映射端点必须仍走原路由，而不是被新的 404 handler 截走");
    }
}
