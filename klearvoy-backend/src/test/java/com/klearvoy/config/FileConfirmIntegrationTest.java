package com.klearvoy.config;

import com.klearvoy.repository.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;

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
 * 文件确认上传（{@code POST /api/files/confirm}）的**端到端**测试（OP-76 缺口②）。
 *
 * <p><b>为什么需要它</b>：这条链路的测试此前是"两半各测各的"——
 * {@code FileControllerTest} 是 {@code @WebMvcTest} 且把 {@code FileService} 换成了 {@code @MockBean}
 * （只验了 USER 403 / ADMIN 放行 / 参数透传），{@code FileServiceTest} 又只测 service
 * （伪造类型、跨业务路径、{@code ..} 绕过、大小不一致…）。于是
 * **"控制器参数绑定 → 真实 service 业务校验 → 响应体"整条路没有人走过**：
 * 谁把校验挪了位置、或让某个分支落到 500，两边的测试都还是绿的。
 *
 * <p><b>这里只测不碰 OSS 的分支</b>：真实容器里没法 mock {@code AliOssUtil}，而集成测试
 * 也不该真的去连 OSS。所以覆盖的是"在任何 OSS 调用之前就该被拒"的几条——
 * 穿越路径、缺必填参数、敏感标记的适用范围、以及未配置私有桶时拒绝上传敏感文档。
 * OSS 已配置后的存在性/大小校验由 {@code FileServiceTest} 用 mock 覆盖，两者互补不重复。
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
        // access-key 不是 your- 形态 → isConfigured() 为 true；而 private-bucket 没设 →
        // hasPrivateBucket() 为 false。正是"已配置存储但没配私有桶"这个真实危险态。
        "aliyun.oss.bucket-name=test-bucket",
        "aliyun.oss.access-key-id=test-key",
        "aliyun.oss.access-key-secret=test-secret"
})
class FileConfirmIntegrationTest {

    private static final String CONFIRM = "/api/files/confirm";

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private UserRepository userRepository;

    private ResponseEntity<Map<String, Object>> confirm(String token, String filePath, String businessType,
                                                        String fileSize, String sensitive) {
        // 文件名后缀要落在该 businessType 的白名单内，否则会先被 ① 类型校验拦下，
        // 根本走不到想验的那条规则（products 只收图片、document 收文档）。
        String originalName = "document".equals(businessType) ? "probe.pdf" : "probe.png";
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("fileUrl", "https://example.com/probe.pdf");
        form.add("filePath", filePath);
        form.add("originalName", originalName);
        form.add("businessType", businessType);
        if (fileSize != null) form.add("fileSize", fileSize);
        if (sensitive != null) form.add("sensitive", sensitive);

        HttpHeaders headers = token == null ? new HttpHeaders() : bearer(token);
        headers.setContentType(MediaType.APPLICATION_FORM_URLENCODED);
        return rest.exchange(CONFIRM, HttpMethod.POST, new HttpEntity<>(form, headers),
                new ParameterizedTypeReference<>() {});
    }

    private String adminToken() {
        createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);
        return token(ADMIN_EMAIL, "ADMIN", 0L, Duration.ofHours(1));
    }

    @Test
    @DisplayName("无凭证 → 401（confirm 是管理端入口，未认证必须先被挡住）")
    void unauthenticatedIsRejected() {
        ResponseEntity<Map<String, Object>> resp = confirm(null, "document/probe.pdf", "document", "1024", null);

        assertEquals(HttpStatus.UNAUTHORIZED, resp.getStatusCode());
    }

    @Test
    @DisplayName("USER → 403（授权矩阵在真实安全链上生效）")
    void nonAdminIsForbidden() {
        createUser(userRepository, USER_EMAIL, "USER", true);
        String userToken = token(USER_EMAIL, "USER", 0L, Duration.ofHours(1));

        ResponseEntity<Map<String, Object>> resp = confirm(userToken, "document/probe.pdf", "document", "1024", null);

        assertEquals(HttpStatus.FORBIDDEN, resp.getStatusCode(),
                "普通登录用户不该能调管理端上传确认；这条挂了说明 @PreAuthorize 没生效");
    }

    @Test
    @DisplayName("ADMIN + 路径含 .. → 400 且带业务文案（不是 500、也不是放行）")
    void traversalPathIsRejectedWithBusinessMessage() {
        ResponseEntity<Map<String, Object>> resp =
                confirm(adminToken(), "document/../videos/probe.pdf", "document", "1024", null);

        assertEquals(HttpStatus.BAD_REQUEST, resp.getStatusCode(),
                "穿越路径必须被当成客户端错误：落到 500 会让告警噪声淹没真实故障");
        assertNotNull(resp.getBody());
        assertTrue(String.valueOf(resp.getBody().get("message")).contains("文件路径与业务类型不匹配"),
                "业务校验的文案要如实透出（这是 OP-48 那条前缀绕过的防线），实际：" + resp.getBody().get("message"));
    }

    @Test
    @DisplayName("ADMIN + 缺必填 fileSize → 400（参数绑定层的拒绝）")
    void missingRequiredParamIsRejected() {
        ResponseEntity<Map<String, Object>> resp =
                confirm(adminToken(), "document/probe.pdf", "document", null, null);

        assertEquals(HttpStatus.BAD_REQUEST, resp.getStatusCode());
    }

    @Test
    @DisplayName("ADMIN + 非文档类却标敏感 → 400（业务规则在链路上生效）")
    void sensitiveFlagOutsideDocumentIsRejected() {
        ResponseEntity<Map<String, Object>> resp =
                confirm(adminToken(), "products/probe.png", "products", "1024", "true");

        assertEquals(HttpStatus.BAD_REQUEST, resp.getStatusCode());
        assertNotNull(resp.getBody());
        assertTrue(String.valueOf(resp.getBody().get("message")).contains("只有文档类文件可以标记为敏感"),
                "实际：" + resp.getBody().get("message"));
    }

    @Test
    @DisplayName("ADMIN + 文档类标敏感但未配私有桶 → 400（宁可拒绝上传，也不落公共桶）")
    void sensitiveDocumentWithoutPrivateBucketIsRejected() {
        ResponseEntity<Map<String, Object>> resp =
                confirm(adminToken(), "document/probe.pdf", "document", "1024", "true");

        assertEquals(HttpStatus.BAD_REQUEST, resp.getStatusCode(),
                "未配置私有桶时必须拒绝：降级到公共桶会让「以为私有」的文档对全网可读");
        assertNotNull(resp.getBody());
        assertTrue(String.valueOf(resp.getBody().get("message")).contains("未配置私有存储"),
                "实际：" + resp.getBody().get("message"));
    }
}
