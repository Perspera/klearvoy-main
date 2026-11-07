package com.klearvoy.config;

import com.klearvoy.repository.UserRepository;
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

import java.time.Duration;
import java.util.Map;

import static com.klearvoy.config.AuthTestSupport.ADMIN_EMAIL;
import static com.klearvoy.config.AuthTestSupport.USER_EMAIL;
import static com.klearvoy.config.AuthTestSupport.bearer;
import static com.klearvoy.config.AuthTestSupport.createUser;
import static com.klearvoy.config.AuthTestSupport.token;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 默认拒绝（{@code anyRequest().denyAll()}）的接线测试（**真实容器**）。
 *
 * <p><b>要防的回归</strong>：{@code SecurityConfig} 曾经用 {@code anyRequest().authenticated()} 兜底，
 * 于是「新增一个忘写 {@code @PreAuthorize}、又没登记 URL 规则」的端点 = 任何已启用 USER 都能访问，
 * 且没有任何测试会变红。现在兜底改为 {@code denyAll()}：**未登记路径对所有人（含 ADMIN）都拒绝**。
 *
 * <p><b>为什么探针控制器不带任何注解</b>：它的可达性**只由 SecurityConfig 决定**。
 * 旧配置（authenticated）下 USER 会拿到 200 → 本测试红；新配置下 USER/ADMIN 都是 403 → 绿。
 *
 * <p><b>与用户口径的一处差异（有意）</strong>：用户要求「未登记路径 ADMIN → 200」，但
 * {@code denyAll()} 的语义是**拒绝所有身份**，ADMIN 也到不了。因此这里：
 * <ul>
 *   <li>未登记探针：匿名 401/403、USER 403、<b>ADMIN 403</b>（证明兜底不是"已登录即放行"）；</li>
 *   <li>另设一个落在 {@code /api/admin/**} 的探针：ADMIN 200 / USER 403，作为「放行侧」的对照，
 *       证明拒绝的是"未登记"，不是"管理员"。</li>
 * </ul>
 */
@AutoConfigureTestRestTemplate
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_default_deny;MODE=MySQL;DB_CLOSE_DELAY=-1",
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
class DefaultDenyAuthorizationIntegrationTest {

    /** **不在**任何 URL 规则里的路径：必须靠 denyAll 拒绝。 */
    private static final String UNREGISTERED = "/api/__default-deny-probe";

    /** 落在 {@code /api/admin/**} 的探针：作为「ADMIN 仍可达已登记管理面」的对照。 */
    private static final String ADMIN_COVERED = "/api/admin/__default-deny-admin-probe";

    @TestConfiguration
    static class ProbeControllerConfig {
        @Bean
        DefaultDenyProbeController defaultDenyProbeController() {
            return new DefaultDenyProbeController();
        }
    }

    /** ⚠️ 两个方法都**没有** {@code @PreAuthorize}——这是测试前提，不是遗漏。 */
    @RestController
    static class DefaultDenyProbeController {
        @GetMapping(UNREGISTERED)
        Map<String, Object> unregistered() {
            return Map.of("success", true, "note", "reached: denyAll did not block this path");
        }

        @GetMapping(ADMIN_COVERED)
        Map<String, Object> adminCovered() {
            return Map.of("success", true);
        }
    }

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private UserRepository userRepository;

    private String adminToken;
    private String userToken;

    @BeforeEach
    void seed() {
        createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);
        createUser(userRepository, USER_EMAIL, "USER", true);
        adminToken = token(ADMIN_EMAIL, "ADMIN", 0L, Duration.ofHours(1));
        userToken = token(USER_EMAIL, "USER", 0L, Duration.ofHours(1));
    }

    private ResponseEntity<Map<String, Object>> get(String url, String token) {
        HttpEntity<?> entity = token == null ? HttpEntity.EMPTY : new HttpEntity<>(bearer(token));
        return rest.exchange(url, HttpMethod.GET, entity, new ParameterizedTypeReference<>() {});
    }

    @Test
    @DisplayName("未登记路径：匿名 → 401/403")
    void unregisteredAnonymousIsDenied() {
        HttpStatus status = HttpStatus.valueOf(get(UNREGISTERED, null).getStatusCode().value());
        assertTrue(status == HttpStatus.UNAUTHORIZED || status == HttpStatus.FORBIDDEN,
                "未登记路径不得对匿名开放，实际：" + status);
    }

    @Test
    @DisplayName("⚠️ 未登记路径：已启用 USER → 403（旧配置 authenticated 下这里是 200）")
    void unregisteredUserIsForbidden() {
        ResponseEntity<Map<String, Object>> resp = get(UNREGISTERED, userToken);

        assertEquals(HttpStatus.FORBIDDEN, resp.getStatusCode(),
                "未登记路径必须对已登录 USER 拒绝。若是 200，说明 anyRequest() 又退回 authenticated()，"
                        + "「新增端点忘登记」会静默对全体已登录用户开放。实际响应体：" + resp.getBody());
    }

    @Test
    @DisplayName("未登记路径：ADMIN 同样拒绝（denyAll 是绝对拒绝，不是“仅限管理员”）")
    void unregisteredAdminIsAlsoDenied() {
        assertEquals(HttpStatus.FORBIDDEN, get(UNREGISTERED, adminToken).getStatusCode(),
                "denyAll() 对所有身份生效；ADMIN 也不应到达未登记路径");
    }

    @Test
    @DisplayName("对照：已登记的管理面探针 ADMIN → 200 / USER → 403")
    void registeredAdminPathStillWorks() {
        ResponseEntity<Map<String, Object>> adminResp = get(ADMIN_COVERED, adminToken);
        assertEquals(HttpStatus.OK, adminResp.getStatusCode(), "已登记的 /api/admin/** 不得误伤管理员");
        assertNotNull(adminResp.getBody());

        assertEquals(HttpStatus.FORBIDDEN, get(ADMIN_COVERED, userToken).getStatusCode(),
                "已登记的管理面仍须拒绝普通用户");
    }
}
