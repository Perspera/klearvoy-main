package com.klearvoy.config;

import com.klearvoy.entity.FileRecord;
import com.klearvoy.repository.FileRepository;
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
import java.util.List;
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
 * {@code authorizeHttpRequests} 是**先匹配先赢**。{@code /api/files/admin/**} 必须排在
 * {@code GET /api/files/**} 之前：后者若被改回 {@code .authenticated()} 并写到前面，
 * {@code GET /api/files/admin/list} 会先被它匹配走，而 {@code FileController#listAllFiles}
 * 仍是该控制器里**唯一**没写 {@code @PreAuthorize} 的端点——两道防线同时落空，任何
 * **已审核通过**的普通账号都能读到整个文件库。
 * MockMvc 的过滤器装配顺序与真实容器不一致，正是最容易测出假绿的场景。
 *
 * <p>{@code GET /api/files} 与 {@code GET /api/files/{id}} 现同样是 {@code hasRole("ADMIN")}
 * （原先登录即可：不带 businessId 时按类型全表返回，且 {@code filePath} 无条件回传）。
 * 三条身份都要覆盖：匿名 401、USER 403、ADMIN 200。{@code /api/files/admin/list} 原有三条保持。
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

    private static final String QUERY = "/api/files?businessType=PRODUCT";

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private FileRepository fileRepository;

    private String adminToken;
    private String userToken;
    private Long fileId;

    @BeforeEach
    void seed() {
        createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);
        createUser(userRepository, USER_EMAIL, "USER", true);
        adminToken = token(ADMIN_EMAIL, "ADMIN", 0L, Duration.ofHours(1));
        userToken = token(USER_EMAIL, "USER", 0L, Duration.ofHours(1));

        // 同一 Spring 上下文会被其它测试类复用；按 marker 清掉再种，避免 id 漂移。
        List<FileRecord> stale = fileRepository.findByBusinessTypeAndBusinessId("PRODUCT", "file-query-authz");
        if (!stale.isEmpty()) {
            fileRepository.deleteAll(stale);
        }
        FileRecord record = new FileRecord();
        record.setOriginalName("catalog.pdf");
        record.setFileName("catalog.pdf");
        record.setFilePath("files/product/catalog.pdf");
        record.setFileUrl("https://example.com/catalog.pdf");
        record.setFileType("application/pdf");
        record.setBusinessType("PRODUCT");
        record.setBusinessId("file-query-authz");
        record.setFileSize(128L);
        record.setSuffix("pdf");
        record.setSensitive(false);
        fileId = fileRepository.save(record).getId();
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
                "普通用户不得读管理端文件库。若是 200，说明 `GET /api/files/**` 被改回 .authenticated() "
                        + "并排到了 `/api/files/admin/**`(.hasRole(ADMIN)) 前面——先匹配先赢会让后者成为死规则；"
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
    @DisplayName("匿名 GET /api/files 与 GET /api/files/{id} → 401")
    void anonymousFileQueryIsUnauthorized() {
        assertEquals(HttpStatus.UNAUTHORIZED, get(QUERY, null).getStatusCode());
        assertEquals(HttpStatus.UNAUTHORIZED, get("/api/files/" + fileId, null).getStatusCode());
    }

    @Test
    @DisplayName("普通用户 GET /api/files?businessType=PRODUCT 与 GET /api/files/{id} → 403")
    void ordinaryUserCannotQueryFiles() {
        assertEquals(HttpStatus.FORBIDDEN, get(QUERY, userToken).getStatusCode(),
                "GET /api/files 已改为 hasRole(ADMIN)；已审核普通用户不得再按业务类型拉文件元数据");
        assertEquals(HttpStatus.FORBIDDEN, get("/api/files/" + fileId, userToken).getStatusCode(),
                "GET /api/files/{id} 已改为 hasRole(ADMIN)；已审核普通用户不得再按 id 读文件元数据");
    }

    @Test
    @DisplayName("ADMIN GET /api/files 与 GET /api/files/{id} → 200（收紧不能把管理员一起挡掉）")
    void adminCanQueryFiles() {
        ResponseEntity<Map<String, Object>> list = get(QUERY, adminToken);
        assertEquals(HttpStatus.OK, list.getStatusCode(), "管理员必须仍能按业务类型查文件");
        assertNotNull(list.getBody());
        assertEquals(Boolean.TRUE, list.getBody().get("success"));

        ResponseEntity<Map<String, Object>> one = get("/api/files/" + fileId, adminToken);
        assertEquals(HttpStatus.OK, one.getStatusCode(), "管理员必须仍能按 id 查文件");
        assertNotNull(one.getBody());
        assertEquals(Boolean.TRUE, one.getBody().get("success"));
    }
}
