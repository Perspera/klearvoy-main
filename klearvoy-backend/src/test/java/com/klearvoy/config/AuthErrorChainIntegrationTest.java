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
import static com.klearvoy.config.AuthTestSupport.DISABLED_EMAIL;
import static com.klearvoy.config.AuthTestSupport.LOGOUT_EMAIL;
import static com.klearvoy.config.AuthTestSupport.TEST_SECRET;
import static com.klearvoy.config.AuthTestSupport.bearer;
import static com.klearvoy.config.AuthTestSupport.createUser;
import static com.klearvoy.config.AuthTestSupport.token;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

/**
 * {@code X-Auth-Error} 链路的**端到端**测试（OP-76 缺口③）。
 *
 * <p><b>为什么需要它</b>：这条链由两半组成——{@code JwtAuthenticationFilter} 判断"为什么拒"
 * 并写 {@code X-Auth-Error} 头，{@code RestAuthErrorHandler} 读这个头决定响应里的错误码。
 * 两半**各自都有单测**（{@code JwtAuthenticationFilterTest} / {@code RestAuthErrorHandlerTest}），
 * 但没有任何测试把它们**串起来**：谁改了 header 名、或改了错误码的读取口径，
 * 两边单测都是绿的，线上却会退化成笼统的 {@code UNAUTHORIZED}。
 * 而前端正是靠这个错误码决定"静默续期"还是"踢去登录"（{@code TOKEN_EXPIRED} 与
 * {@code INVALID_TOKEN} 的处理不同），退化了就会让用户被无理由登出。
 *
 * <p>用真实容器 + 真 token（不是 {@code @WithMockUser}）：要覆盖的恰恰是"过滤器真的跑过、
 * 真的写了头"这件事，绕开过滤器等于什么都没测。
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
class AuthErrorChainIntegrationTest {

    /** ADMIN 端点、无副作用：链路测试只关心"过没过鉴权"。 */
    private static final String PROTECTED = "/api/admin/settings";

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private UserRepository userRepository;

    private ResponseEntity<Map<String, Object>> get(String url, String token) {
        return rest.exchange(url, HttpMethod.GET,
                token == null ? HttpEntity.EMPTY : new HttpEntity<>(bearer(token)),
                new ParameterizedTypeReference<>() {});
    }

    @Test
    @DisplayName("前提：有效 token + 启用用户 → 链路放行（否则下面几条的 401 可能只是端点本身不可用）")
    void validTokenIsAccepted() {
        createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);
        String token = token(ADMIN_EMAIL, "ADMIN", 0L, Duration.ofHours(1));

        ResponseEntity<Map<String, Object>> resp = get(PROTECTED, token);

        assertEquals(HttpStatus.OK, resp.getStatusCode(),
                "有效 token 应当放行；这条不成立时，下面几条 401 的断言就没有意义");
    }

    @Test
    @DisplayName("被禁用的用户即使持有效 token → 401 + ACCOUNT_DISABLED（旧 token 即时失效）")
    void disabledUserIsRejectedWithAccountDisabled() {
        createUser(userRepository, DISABLED_EMAIL, "USER", false);
        String token = token(DISABLED_EMAIL, "USER", 0L, Duration.ofHours(1));

        ResponseEntity<Map<String, Object>> resp = get(PROTECTED, token);

        assertEquals(HttpStatus.UNAUTHORIZED, resp.getStatusCode());
        assertEquals("ACCOUNT_DISABLED", resp.getBody().get("message"),
                "过滤器判定的原因没有传到响应里：前端会把「被禁用」当成「登录过期」，"
                        + "于是反复尝试续期却永远续不上");
    }

    @Test
    @DisplayName("过期 token → 401 + TOKEN_EXPIRED（与 INVALID_TOKEN 区分，前端据此静默续期）")
    void expiredTokenIsRejectedWithTokenExpired() {
        createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);
        String expired = token(ADMIN_EMAIL, "ADMIN", 0L, Duration.ofHours(-1));

        ResponseEntity<Map<String, Object>> resp = get(PROTECTED, expired);

        assertEquals(HttpStatus.UNAUTHORIZED, resp.getStatusCode());
        assertEquals("TOKEN_EXPIRED", resp.getBody().get("message"),
                "过期与无效混成一个码，前端就没法区分「该静默续期」与「该重新登录」");
    }

    @Test
    @DisplayName("签名不对的 token → 401 + INVALID_TOKEN")
    void wrongSignatureIsRejectedWithInvalidToken() {
        createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);
        String forged = token(ADMIN_EMAIL, "ADMIN", 0L, Duration.ofHours(1),
                "another-secret-key-at-least-32-bytes-long-for-hs256");

        ResponseEntity<Map<String, Object>> resp = get(PROTECTED, forged);

        assertEquals(HttpStatus.UNAUTHORIZED, resp.getStatusCode());
        assertEquals("INVALID_TOKEN", resp.getBody().get("message"));
    }

    @Test
    @DisplayName("改密后旧 token（ver 落后）→ 401 + INVALID_TOKEN（OP-33 撤销机制走完整链路）")
    void staleTokenVersionIsRejected() {
        createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);
        // 库里 token_version = 0，而 token 里写 5 —— 模拟"改密后 token_version 已递增"
        String stale = token(ADMIN_EMAIL, "ADMIN", 5L, Duration.ofHours(1));

        ResponseEntity<Map<String, Object>> resp = get(PROTECTED, stale);

        assertEquals(HttpStatus.UNAUTHORIZED, resp.getStatusCode());
        assertEquals("INVALID_TOKEN", resp.getBody().get("message"),
                "版本号比对发生在过滤器里：这条不成立意味着改密并没有真正撤销旧 token");
    }

    @Test
    @DisplayName("响应体形状：401 也要是结构化 ApiResponse（前端按 message 取码）")
    void unauthorizedBodyIsStructured() {
        ResponseEntity<Map<String, Object>> resp = get(PROTECTED, null);

        assertEquals(HttpStatus.UNAUTHORIZED, resp.getStatusCode());
        Map<String, Object> body = resp.getBody();
        assertNotNull(body);
        assertEquals(Boolean.FALSE, body.get("success"));
        assertEquals("UNAUTHORIZED", body.get("message"), "无凭证时应回落到缺省码");
        assertNotNull(body.get("timestamp"));
    }

    @Test
    @DisplayName("守卫自身有效：测试用的密钥与运行时一致（防空转）")
    void testSecretMatchesRuntime() {
        // 上面几条都依赖"测试签的 token 运行时认"——若 jwt.secret 换了而这里没跟着改，
        // 所有 401 用例会"因为签名不对而通过"，看着全绿其实什么都没验。
        assertEquals(TEST_SECRET, "test-secret-key-at-least-32-bytes-long-for-hs256!!");
        assertEquals(HttpStatus.OK, get(PROTECTED, token(ADMIN_EMAIL, "ADMIN", 0L, Duration.ofMinutes(5))).getStatusCode(),
                "运行时认不出测试签的 token → 说明 jwt.secret 与测试属性不一致");
    }

    // ── 登出：必须让服务端失效，而不只是让浏览器忘掉 ──────────────────────────────

    /** 用户态端点：鉴权通过才有 200、无副作用——比 {@code /api/admin/**} 更适合验"token 还有效吗"。 */
    private static final String SELF = "/api/auth/me";

    private ResponseEntity<Map<String, Object>> post(String url, String token) {
        return rest.exchange(url, HttpMethod.POST,
                token == null ? HttpEntity.EMPTY : new HttpEntity<>(bearer(token)),
                new ParameterizedTypeReference<>() {});
    }

    @Test
    @DisplayName("登出：token_version 自增，同一 token 立刻 401 —— 服务端失效，不只是清 cookie")
    void logoutRevokesIssuedToken() {
        createUser(userRepository, LOGOUT_EMAIL, "USER", true);
        String token = token(LOGOUT_EMAIL, "USER", 0L, Duration.ofHours(1));
        assertEquals(HttpStatus.OK, get(SELF, token).getStatusCode(), "前提：登出前这个 token 可用");

        ResponseEntity<Map<String, Object>> logoutResp = post("/api/auth/logout", token);

        assertEquals(HttpStatus.OK, logoutResp.getStatusCode());
        ResponseEntity<Map<String, Object>> after = get(SELF, token);
        assertEquals(HttpStatus.UNAUTHORIZED, after.getStatusCode(),
                "登出后同一 token 仍可用 = 登出只让浏览器忘了，而 cookie 副本在有效期内继续有效");
        assertEquals("INVALID_TOKEN", after.getBody().get("message"));
        assertEquals(1L, userRepository.findByEmail(LOGOUT_EMAIL).orElseThrow().getTokenVersion(),
                "失效机制必须是 token_version 自增——版本没动却 401，说明拦住它的是别的路径");
    }

    @Test
    @DisplayName("登出：不带 token 也返回 200（幂等；前端要靠它清本地态）")
    void logoutWithoutTokenSucceeds() {
        assertEquals(HttpStatus.OK, post("/api/auth/logout", null).getStatusCode());
    }

    @Test
    @DisplayName("登出：token 已过期仍返回 200 —— 过期后点登出不能「没反应」")
    void logoutWithExpiredTokenStillSucceeds() {
        createUser(userRepository, LOGOUT_EMAIL, "USER", true);
        String expired = token(LOGOUT_EMAIL, "USER", 0L, Duration.ofMinutes(-5));

        assertEquals(HttpStatus.OK, post("/api/auth/logout", expired).getStatusCode(),
                "登出若对过期 token 回 401，前端会走进错误分支——而它本该总能成功");
    }
}
