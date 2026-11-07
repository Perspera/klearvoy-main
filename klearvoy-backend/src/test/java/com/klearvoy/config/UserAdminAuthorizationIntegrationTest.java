package com.klearvoy.config;

import com.klearvoy.entity.User;
import com.klearvoy.repository.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;

import java.time.Duration;
import java.util.Map;

import static com.klearvoy.config.AuthTestSupport.ADMIN_EMAIL;
import static com.klearvoy.config.AuthTestSupport.bearer;
import static com.klearvoy.config.AuthTestSupport.createUser;
import static com.klearvoy.config.AuthTestSupport.token;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 管理员写操作的授权不变量（R-04）的端到端验证。
 *
 * <p><b>为什么用真容器 + 真 token，而不是 {@code @WithMockUser}</b>：这三个端点要从认证上下文
 * 里取**操作者 id**，而 {@code @WithMockUser} 造出来的主体是 Spring 自己的 {@code User}
 * （字符串 principal），取不到 id —— 控制器会按"身份不明"直接 403
 * （{@code UserAdminController#callerId}）。也就是说 {@code @WithMockUser} 在这条链路上
 * 只能测到 403，测不出真实行为。
 *
 * <p><b>为什么正反两面都写</b>：只断言"该拒的都拒了"，无法发现过度拦截——而这三条不变量的
 * 设计风险恰恰是**挡住合法操作**（管理员交接、帮采购商找回密码）。所以每条都配了"正道仍然
 * 走得通"的用例。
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
class UserAdminAuthorizationIntegrationTest {

    /** 第二个管理员：用独立邮箱，避免与链路测试共用的 ADMIN_EMAIL 抢状态。 */
    private static final String PEER_ADMIN_EMAIL = "r04-peer-admin@example.com";
    /** 下级账号（采购商），用来证明不变量没有误伤"人工兜底重置密码"。 */
    private static final String BUYER_EMAIL = "r04-buyer@example.com";

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private UserRepository userRepository;

    private ResponseEntity<Map<String, Object>> put(String url, String token, Map<String, Object> body) {
        return rest.exchange(url, HttpMethod.PUT, new HttpEntity<>(body, bearer(token)),
                new ParameterizedTypeReference<>() {});
    }

    /** 原样送 JSON，才能表达「省略字段」和 {@code "enabled": null}（{@code Map.of} 放不进 null）。 */
    private ResponseEntity<Map<String, Object>> putJson(String url, String token, String json) {
        HttpHeaders headers = bearer(token);
        headers.setContentType(MediaType.APPLICATION_JSON);
        return rest.exchange(url, HttpMethod.PUT, new HttpEntity<>(json, headers),
                new ParameterizedTypeReference<>() {});
    }

    private static String roleUrl(Long id) {
        return "/api/admin/users/" + id + "/role";
    }

    private static String statusUrl(Long id) {
        return "/api/admin/users/" + id + "/status";
    }

    private static String passwordUrl(Long id) {
        return "/api/admin/users/" + id + "/password";
    }

    private String adminToken() {
        return token(ADMIN_EMAIL, "ADMIN", 0L, Duration.ofHours(1));
    }

    // ---------- 不变量一：不能降级 / 禁用自己 ----------

    @Test
    @DisplayName("R-04 不变量一：管理员把自己降级 → 403 + ACCESS_DENIED，且角色仍是 ADMIN")
    void selfDemoteIsForbidden() {
        User admin = createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);

        ResponseEntity<Map<String, Object>> resp =
                put(roleUrl(admin.getId()), adminToken(), Map.of("role", "USER"));

        assertEquals(HttpStatus.FORBIDDEN, resp.getStatusCode(),
                "自降是「一步把自己关在门外」，必须拒绝");
        assertEquals("ACCESS_DENIED", resp.getBody().get("message"),
                "前端只有这个错误码的 i18n 文案，换成自定义码会退化成中文原文");
        assertEquals("ADMIN", userRepository.findById(admin.getId()).orElseThrow().getRole(),
                "403 必须是「什么都没发生」：若先写库再抛异常，人既看到报错又真的被降级了");
    }

    @Test
    @DisplayName("R-04 不变量一：管理员禁用自己 → 403，且仍然是启用状态")
    void selfDisableIsForbidden() {
        User admin = createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);

        ResponseEntity<Map<String, Object>> resp =
                put(statusUrl(admin.getId()), adminToken(), Map.of("enabled", false));

        assertEquals(HttpStatus.FORBIDDEN, resp.getStatusCode());
        assertTrue(userRepository.findById(admin.getId()).orElseThrow().getEnabled(),
                "禁用自己会让下一次请求就 401（过滤器每请求查 enabled），同样必须拒绝");
    }

    // ---------- 启停必须显式给出 enabled：省略 / null 不得当成禁用 ----------

    @Test
    @DisplayName("启停：请求体省略 enabled → 400，已启用用户保持启用")
    void missingEnabledIsRejected() {
        createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);
        User target = createUser(userRepository, "status-omit@example.com", "USER", true);

        ResponseEntity<Map<String, Object>> resp =
                putJson(statusUrl(target.getId()), adminToken(), "{}");

        assertRejectedWithoutChanging(resp, target.getId(), true);
    }

    @Test
    @DisplayName("启停：enabled 为 null → 400，已启用用户保持启用")
    void nullEnabledIsRejected() {
        createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);
        User target = createUser(userRepository, "status-null@example.com", "USER", true);

        ResponseEntity<Map<String, Object>> resp =
                putJson(statusUrl(target.getId()), adminToken(), "{\"enabled\":null}");

        assertRejectedWithoutChanging(resp, target.getId(), true);
    }

    @Test
    @DisplayName("启停：显式 true 仍能启用待审核用户")
    void explicitEnableStillWorks() {
        createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);
        User pending = createUser(userRepository, "status-enable@example.com", "USER", false);

        ResponseEntity<Map<String, Object>> resp =
                put(statusUrl(pending.getId()), adminToken(), Map.of("enabled", true));

        assertEquals(HttpStatus.OK, resp.getStatusCode(), String.valueOf(resp.getBody()));
        assertTrue(userRepository.findById(pending.getId()).orElseThrow().getEnabled());
    }

    @Test
    @DisplayName("启停：显式 false 仍能禁用其他用户")
    void explicitDisableStillWorks() {
        createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);
        User buyer = createUser(userRepository, "status-disable@example.com", "USER", true);

        ResponseEntity<Map<String, Object>> resp =
                put(statusUrl(buyer.getId()), adminToken(), Map.of("enabled", false));

        assertEquals(HttpStatus.OK, resp.getStatusCode(), String.valueOf(resp.getBody()));
        assertEquals(Boolean.FALSE, userRepository.findById(buyer.getId()).orElseThrow().getEnabled());
    }

    private void assertRejectedWithoutChanging(ResponseEntity<Map<String, Object>> resp,
                                                Long userId, boolean stillEnabled) {
        assertEquals(HttpStatus.BAD_REQUEST, resp.getStatusCode(), String.valueOf(resp.getBody()));
        assertEquals("VALIDATION_ERROR", resp.getBody().get("message"), String.valueOf(resp.getBody()));
        assertEquals("启用状态不能为空", fieldError(resp, "enabled"), String.valueOf(resp.getBody()));
        assertEquals(stillEnabled, userRepository.findById(userId).orElseThrow().getEnabled(),
                "缺省或 null 的 enabled 不得被当成 false 写库");
    }

    @SuppressWarnings("unchecked")
    private static String fieldError(ResponseEntity<Map<String, Object>> resp, String field) {
        Object data = resp.getBody() == null ? null : resp.getBody().get("data");
        assertTrue(data instanceof Map, "校验失败应带回字段错误，实际 " + resp.getBody());
        return String.valueOf(((Map<String, Object>) data).get(field));
    }

    // ---------- 不变量二：不能摘掉最后一个可用管理员 ----------

    @Test
    @DisplayName("R-04 不变量二：降级另一个管理员 → 200（交接必须走得通）")
    void demotingAnotherAdminIsAllowed() {
        createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);
        User other = createUser(userRepository, PEER_ADMIN_EMAIL, "ADMIN", true);

        ResponseEntity<Map<String, Object>> resp =
                put(roleUrl(other.getId()), adminToken(), Map.of("role", "USER"));

        assertEquals(HttpStatus.OK, resp.getStatusCode(),
                "交接流程就是「先加新 ADMIN，再由对方降旧的」；这一条红了说明不变量把正道也堵死了");
        assertEquals("USER", userRepository.findById(other.getId()).orElseThrow().getRole());
    }

    // ---------- 不变量三：不能重置同级密码 ----------

    @Test
    @DisplayName("R-04 不变量三：重置同级管理员的密码 → 403，密码与版本号都不动")
    void resettingPeerAdminPasswordIsForbidden() {
        createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);
        User peer = createUser(userRepository, PEER_ADMIN_EMAIL, "ADMIN", true);
        String before = peer.getPassword();

        ResponseEntity<Map<String, Object>> resp = put(passwordUrl(peer.getId()), adminToken(),
                Map.of("newPassword", "NewPass12345"));

        assertEquals(HttpStatus.FORBIDDEN, resp.getStatusCode());
        User after = userRepository.findById(peer.getId()).orElseThrow();
        assertEquals(before, after.getPassword());
        assertEquals(0L, after.getTokenVersion(),
                "连版本号都不能动：它一旦自增，对方所有设备当场掉线（OP-33 的吊销路径）");
    }

    @Test
    @DisplayName("R-04 不变量三的反面：重置下级（USER）密码 → 200，且新密码已落库")
    void resettingSubordinatePasswordIsAllowed() {
        createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);
        User buyer = createUser(userRepository, BUYER_EMAIL, "USER", true);
        String before = buyer.getPassword();

        ResponseEntity<Map<String, Object>> resp = put(passwordUrl(buyer.getId()), adminToken(),
                Map.of("newPassword", "NewPass12345"));

        assertEquals(HttpStatus.OK, resp.getStatusCode(),
                "帮采购商找回密码是这条通道的设计用途，不能被不变量误伤");
        assertNotEquals(before, userRepository.findById(buyer.getId()).orElseThrow().getPassword(),
                "密码必须真的被重写，不能只是返回 200");
    }
}
