package com.klearvoy.config;

import com.klearvoy.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;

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
 * OP-96：{@code GET /api/files/admin/list} 的授权接线测试（**真实容器**）。
 *
 * <p><b>为什么必须真实容器、不能用 MockMvc</b>：本缺陷整条链都长在"安全匹配顺序"上——
 * {@code authorizeHttpRequests} 是**先匹配先赢**，`GET /api/files/**`（{@code .authenticated()}）
 * 只要排在 {@code /api/files/admin/**}（{@code .hasRole("ADMIN")}）之前，后者对 GET 就沦为
 * **死规则**；而 {@code FileController#listAllFiles} 又恰好是该控制器里**唯一**没写
 * {@code @PreAuthorize} 的端点（upload / batch-upload / download-url / delete 四个都有）——
 * 两道防线同时落空，任何**已审核通过**的普通账号都能读到整个文件库。
 * MockMvc 的过滤器装配顺序与真实容器不一致，正是最容易测出假绿的场景。
 *
 * <p><b>三个身份都要覆盖</b>：只测"USER → 403"会漏掉"把 ADMIN 一起挡掉"这种过度收紧；
 * 只测"ADMIN → 200"会漏掉原缺陷。再加一条"普通用户的合法入口不受影响"，
 * 确保收紧 {@code /admin/**} 没有误伤 {@code GET /api/files?businessType=...}。
 *
 * <p>属性与 {@code PublicContentIntegrationTest} / {@code TranslationEndpointIntegrationTest}
 * 逐字一致，以复用同一个 Spring 上下文（同库名 {@code klearvoy_cors} 是**有意**的）。
 */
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
class FileAdminListAuthorizationIntegrationTest {

    private static final String ADMIN_LIST = "/api/files/admin/list";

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
    @DisplayName("匿名 → 401（不是 200）")
    void anonymousIsUnauthorized() {
        assertEquals(HttpStatus.UNAUTHORIZED, get(ADMIN_LIST, null).getStatusCode());
    }

    @Test
    @DisplayName("⚠️ 已登录普通用户 → 403（此前是 200 = 可枚举整个文件库）")
    void nonAdminIsForbidden() {
        ResponseEntity<Map<String, Object>> resp = get(ADMIN_LIST, userToken);

        assertEquals(HttpStatus.FORBIDDEN, resp.getStatusCode(),
                "普通用户不得读管理端文件库。若是 200，说明 `GET /api/files/**`(.authenticated()) "
                        + "又排到了 `/api/files/admin/**`(.hasRole(ADMIN)) 前面——先匹配先赢会让后者成为死规则；"
                        + "同时确认 FileController#listAllFiles 仍然没有 @PreAuthorize（两道防线是独立的）");
    }

    @Test
    @DisplayName("ADMIN → 200（收紧权限不能把管理员一起挡掉）")
    void adminIsAllowed() {
        ResponseEntity<Map<String, Object>> resp = get(ADMIN_LIST, adminToken);

        assertEquals(HttpStatus.OK, resp.getStatusCode(), "管理员必须仍能读文件库");
        assertNotNull(resp.getBody());
        assertEquals(Boolean.TRUE, resp.getBody().get("success"));
    }

    @Test
    @DisplayName("普通用户的合法入口不受影响：GET /api/files?businessType=... 仍是 200")
    void ordinaryFileEndpointStillWorksForUser() {
        assertEquals(HttpStatus.OK, get("/api/files?businessType=PRODUCT", userToken).getStatusCode(),
                "收紧 /admin/list 不能把已登录用户「按业务类型查文件」一起挡掉");
    }
}
