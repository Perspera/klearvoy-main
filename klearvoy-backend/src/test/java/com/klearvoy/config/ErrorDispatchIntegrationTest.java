package com.klearvoy.config;

import com.klearvoy.repository.UserRepository;
import jakarta.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.context.annotation.Bean;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.time.Duration;
import java.util.Map;

import static com.klearvoy.config.AuthTestSupport.ADMIN_EMAIL;
import static com.klearvoy.config.AuthTestSupport.bearer;
import static com.klearvoy.config.AuthTestSupport.createUser;
import static com.klearvoy.config.AuthTestSupport.token;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * ERROR 派发放行的回归测试（**真实容器**）。
 *
 * <p><b>要防的回归</b>：{@code authorizeHttpRequests} 末尾是 {@code denyAll()}，而 Spring Boot 把
 * 安全过滤器同时挂在 {@code ERROR} 派发上。容器在 {@code response.sendError(...)} 或异常逃出
 * {@code DispatcherServlet} 时会做 error dispatch 转发到 {@code /error}；若不放行该派发，
 * {@code denyAll()} 会把真实的 4xx/5xx 改写成 403「权限不足」（只有 {@code /error} 一条规则时，
 * 旧配置则是 401）。这与 OP-92 是同一类缺陷，因此这里显式放行
 * {@code dispatcherTypeMatchers(DispatcherType.ERROR)}。
 *
 * <p><b>为什么用真实容器</b>：error dispatch 是容器行为，MockMvc 不会真的走 error page 转发，
 * 用 MockMvc 测不出「403 改写」这一层。
 *
 * <p><b>探针放在公开面</b>：{@code /api/public/cases/**} 已在 {@code SecurityConfig} 登记为
 * {@code permitAll}，因此探针本身一定能到达控制器；这样"状态被改写"就只可能来自 {@code /error}
 * 那条转发链，判据干净。
 *
 * <p><b>直连 {@code /error} 的反向断言</b>：{@code dispatcherTypeMatchers} 只看派发类型，
 * 不过滤路径。直连 {@code GET /error} 属于 {@code REQUEST} 派发，仍会落进 {@code denyAll()}：
 * 匿名 401、已登录 403 —— 证明放行没有把 {@code /error} 变成匿名可达端点。
 */
@AutoConfigureTestRestTemplate
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_error_dispatch;MODE=MySQL;DB_CLOSE_DELAY=-1",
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
class ErrorDispatchIntegrationTest {

    /** 落在 {@code GET /api/public/cases/*}（匿名可达）的探针，控制器内部主动触发 sendError。 */
    private static final String PROBE = "/api/public/cases/__error-dispatch-probe";

    /** 用 5xx：既覆盖"异常逃逸/服务端错误"场景，也让 403 改写一眼可辨。 */
    private static final int PROBE_STATUS = HttpServletResponse.SC_SERVICE_UNAVAILABLE;

    @TestConfiguration
    static class ProbeControllerConfig {
        @Bean
        ErrorDispatchProbeController errorDispatchProbeController() {
            return new ErrorDispatchProbeController();
        }
    }

    /**
     * ⚠️ 探针不是业务端点：它只做一件事——调用 {@code sendError} 让容器发起 ERROR 派发。
     * 若容器没有真的转发到 {@code /error}，本测试会退化成"普通 503"，因此下面同时断言
     * 响应体是 {@code BasicErrorController} 的错误结构（含 {@code status/path}）。
     */
    @RestController
    static class ErrorDispatchProbeController {
        @GetMapping(PROBE)
        void probe(HttpServletResponse response) throws IOException {
            response.sendError(PROBE_STATUS, "error-dispatch-probe");
        }
    }

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private UserRepository userRepository;

    private String adminToken;

    @BeforeEach
    void seed() {
        createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);
        adminToken = token(ADMIN_EMAIL, "ADMIN", 0L, Duration.ofHours(1));
    }

    @Test
    @DisplayName("ERROR 派发：sendError(503) 保持 503，不被 denyAll 改写成 403/401")
    void errorDispatchKeepsOriginalStatusForAuthenticatedCaller() {
        ResponseEntity<Map<String, Object>> resp = get(PROBE, adminToken);

        assertEquals(PROBE_STATUS, resp.getStatusCode().value(),
                "ERROR 派发必须保留原始状态码；若变成 403，说明 denyAll() 又拦下了 /error 转发。"
                        + "实际响应体：" + resp.getBody());
        assertNotNull(resp.getBody(), "应由 BasicErrorController 输出错误 JSON，而不是空 body");
        assertEquals(PROBE_STATUS, ((Number) resp.getBody().get("status")).intValue(),
                "错误体里的 status 也必须是原始值");
        assertFalse(String.valueOf(resp.getBody().get("message")).contains("ACCESS_DENIED"),
                "错误体不得是安全层写出的 ACCESS_DENIED");
    }

    @Test
    @DisplayName("ERROR 派发：匿名调用同样保留 503（旧配置下这里是 401）")
    void errorDispatchKeepsOriginalStatusForAnonymousCaller() {
        assertEquals(PROBE_STATUS, get(PROBE, null).getStatusCode().value(),
                "error dispatch 的放行与身份无关：匿名也应按原状态码返回");
    }

    @Test
    @DisplayName("直连 GET /error：匿名仍 401（放行只作用于 ERROR 派发）")
    void directErrorPathStillDeniedAnonymously() {
        ResponseEntity<Map<String, Object>> resp = get("/error", null);

        assertEquals(HttpStatus.UNAUTHORIZED, resp.getStatusCode(),
                "dispatcherTypeMatchers 不看路径；直连 /error 是 REQUEST 派发，必须仍被 denyAll 拒绝");
        assertNotNull(resp.getBody());
        assertEquals("UNAUTHORIZED", resp.getBody().get("message"));
    }

    @Test
    @DisplayName("直连 GET /error：已登录 ADMIN 仍 403（denyAll 对未登记路径绝对拒绝）")
    void directErrorPathStillDeniedForAdmin() {
        ResponseEntity<Map<String, Object>> resp = get("/error", adminToken);

        assertEquals(HttpStatus.FORBIDDEN, resp.getStatusCode(),
                "直连 /error 是未登记路径，ADMIN 也不得访问；否则该放行等于扩大了攻击面");
        assertNotNull(resp.getBody());
        assertEquals("ACCESS_DENIED", resp.getBody().get("message"));
        assertTrue(resp.getBody().get("path").toString().startsWith("/error"));
    }

    private ResponseEntity<Map<String, Object>> get(String url, String token) {
        HttpEntity<?> entity = token == null ? HttpEntity.EMPTY : new HttpEntity<>(bearer(token));
        return rest.exchange(url, HttpMethod.GET, entity, new ParameterizedTypeReference<>() {});
    }
}
