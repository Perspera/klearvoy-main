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

/**
 * 架构评审 A-08：{@code /api/admin/**} **路径级兜底**的授权接线测试（**真实容器**）。
 *
 * <p><b>缺陷形态（结构性脆弱，非现存漏洞）</b>：{@code SecurityConfig} 此前只有
 * {@code /api/admin/translations/**} 一条管理面路径规则，其余 {@code /api/admin/**}
 * 全部落到末尾的 {@code anyRequest().authenticated()}。当前**无实际漏洞**（
 * {@code OperationLogController} / {@code UserAdminController} 写了类级
 * {@code @PreAuthorize}），但**新增一个忘写注解的控制器 = 任何已登录普通采购商可访问**，
 * 且不会有任何测试或门禁变红。
 *
 * <p><b>为什么本测试要在运行时注册一个"故意不带 @PreAuthorize 的探针控制器"</b>：
 * 这是本守卫**唯一的变异验红手段**。若只测真实的 {@code /api/admin/logs} 与
 * {@code /api/admin/users}，那么它们本来就带类级注解——**删掉兜底规则这两条依然 403**，
 * 测试照样绿，守卫就是**空转**（本仓规矩：失效的守卫比没有守卫更危险）。
 * 而探针控制器**不依赖任何方法级/类级注解**，它的可达性**只由 SecurityConfig 的路径规则决定**：
 * <ul>
 *   <li>兜底存在 → USER 打探针端点得 <b>403</b>；</li>
 *   <li>删掉 {@code .requestMatchers("/api/admin/**").hasRole("ADMIN")} → 探针落到
 *       {@code anyRequest().authenticated()}，USER 得 <b>200</b> → 本测试**精确变红**。</li>
 * </ul>
 *
 * <p><b>本测试断言的四件事</b>：
 * <ol>
 *   <li>匿名 → 401（兜底不是 permitAll）；</li>
 *   <li>探针端点：USER → 403（**兜底真实生效**，这是防空转的核心）；</li>
 *   <li>探针端点：ADMIN → 200（兜底没有把管理员一起挡掉）；</li>
 *   <li>真实管理端点 {@code /api/admin/logs}：USER → 403 / ADMIN → 200（现有端点未被误伤）。</li>
 * </ol>
 *
 * <p>属性与 {@code FileAdminListAuthorizationIntegrationTest} 逐字一致，以复用同一个
 * Spring 上下文（同库名 {@code klearvoy_cors} 是**有意**的）。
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
class AdminAreaAuthorizationIntegrationTest {

    /** 探针端点：**故意不写任何 @PreAuthorize**，其可达性只取决于 SecurityConfig 的路径规则。 */
    private static final String PROBE = "/api/admin/__auth-probe";

    /** 真实管理端点（带类级 @PreAuthorize），用于确认兜底没有误伤。 */
    private static final String REAL_LOGS = "/api/admin/logs";

    /**
     * 探针控制器。放在 {@code @TestConfiguration} 里，**只在测试上下文生效**，
     * 不污染生产代码——但它注册的路径会**真实地**走一遍 SecurityConfig 的规则链，
     * 这正是本测试想要的：验证"路径级兜底"这一层，而不是验证某个控制器有没有写注解。
     */
    @TestConfiguration
    static class ProbeControllerConfig {
        @Bean
        ProbeController adminAreaAuthProbe() {
            return new ProbeController();
        }
    }

    /** ⚠️ 注意这里**没有** {@code @PreAuthorize} —— 这是本测试的前提，不是遗漏。 */
    @RestController
    static class ProbeController {
        @GetMapping(PROBE)
        Map<String, Object> probe() {
            return Map.of("success", true, "note", "reached: admin-area rule did not block a plain USER");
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
    @DisplayName("探针端点（无任何注解）：匿名 → 401（兜底不是 permitAll）")
    void probeAnonymousIsUnauthorized() {
        assertEquals(HttpStatus.UNAUTHORIZED, get(PROBE, null).getStatusCode(),
                "匿名访问 /api/admin/** 必须是 401");
    }

    @Test
    @DisplayName("⚠️ 探针端点（无任何注解）：普通用户 → 403（这是路径级兜底真实生效的证据）")
    void probeNonAdminIsForbidden() {
        ResponseEntity<Map<String, Object>> resp = get(PROBE, userToken);

        assertEquals(HttpStatus.FORBIDDEN, resp.getStatusCode(),
                "普通用户访问一个**不带 @PreAuthorize** 的 /api/admin/* 端点必须被拒。"
                        + "若是 200，说明 SecurityConfig 里 `.requestMatchers(\"/api/admin/**\")"
                        + ".hasRole(\"ADMIN\")` 这条兜底被删掉或挪到了 anyRequest() 之后——"
                        + "先匹配先赢，后者会让兜底成为死规则，于是「新增忘写注解的管理端点」"
                        + "会静默对全体已登录用户开放（架构评审 A-08）。"
                        + "实际响应体：" + resp.getBody());
    }

    @Test
    @DisplayName("探针端点：ADMIN → 200（兜底不能把管理员一起挡掉）")
    void probeAdminIsAllowed() {
        ResponseEntity<Map<String, Object>> resp = get(PROBE, adminToken);

        assertEquals(HttpStatus.OK, resp.getStatusCode(), "管理员必须能访问 /api/admin/**");
        assertNotNull(resp.getBody());
        assertEquals(Boolean.TRUE, resp.getBody().get("success"));
    }

    @Test
    @DisplayName("真实管理端点 /api/admin/logs 未被误伤：USER → 403 / ADMIN → 200")
    void realAdminEndpointStillEnforced() {
        assertEquals(HttpStatus.FORBIDDEN, get(REAL_LOGS, userToken).getStatusCode(),
                "普通用户不得读操作日志");
        assertEquals(HttpStatus.OK, get(REAL_LOGS, adminToken).getStatusCode(),
                "管理员必须仍能读操作日志（兜底不得误伤）");
    }
}
