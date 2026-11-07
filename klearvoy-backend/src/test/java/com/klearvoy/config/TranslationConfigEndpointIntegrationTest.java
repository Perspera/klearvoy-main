package com.klearvoy.config;

import com.klearvoy.entity.User;
import com.klearvoy.repository.UserRepository;
import com.klearvoy.translation.TranslationProperties;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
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

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.HashMap;
import java.util.Map;

import static com.klearvoy.config.AuthTestSupport.ADMIN_EMAIL;
import static com.klearvoy.config.AuthTestSupport.USER_EMAIL;
import static com.klearvoy.config.AuthTestSupport.bearer;
import static com.klearvoy.config.AuthTestSupport.createUser;
import static com.klearvoy.config.AuthTestSupport.token;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 机翻配置端点的**真实容器**接线测试（安全 + 热生效 + 不泄露密钥）。
 *
 * <p><b>为什么必须走真实容器</b>：{@code /api/admin/translations/**} 的 ADMIN 规则是靠
 * {@code SecurityConfig} 的匹配顺序生效的，MockMvc 的装配顺序与真实过滤器链不一致，
 * 容易测出假绿。配置端点尤其危险——它能让普通登录用户改掉机翻密钥。
 *
 * <p><b>为什么单独一个 H2 库名 + 独立的 settings-file</b>：本组用例会把
 * {@link TranslationProperties} 这个**单例**改成 enabled=true。若与
 * {@code TranslationEndpointIntegrationTest} 共用 Spring 上下文（属性完全一致时会被缓存复用），
 * 那边"未启用 → 503"的断言就会因为执行顺序不同而随机失败。加一个只属于本类的属性即隔离上下文。
 */
@AutoConfigureTestRestTemplate
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_translation_config;MODE=MySQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.flyway.enabled=false",
        "spring.sql.init.mode=never",
        "aliyun.oss.bucket-name=test-bucket",
        "aliyun.oss.access-key-id=test-key",
        "aliyun.oss.access-key-secret=test-secret",
        "translation.settings-file=target/translation-config-it.env"
})
class TranslationConfigEndpointIntegrationTest {

    private static final String CONFIG = "/api/admin/translations/config";
    private static final String CONFIG_TEST = "/api/admin/translations/config/test";
    private static final String PROVIDERS = "/api/admin/translations/providers";
    private static final String KEY = "sk-integration-abcdefghijkl";

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private TranslationProperties properties;

    private String adminToken;
    private String userToken;

    @BeforeEach
    void setUp() throws IOException {
        User admin = createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);
        User user = createUser(userRepository, USER_EMAIL, "USER", true);
        adminToken = token(admin.getEmail(), "ADMIN", admin.getTokenVersion(), Duration.ofHours(1));
        userToken = token(user.getEmail(), "USER", user.getTokenVersion(), Duration.ofHours(1));

        // 单例状态在每个用例前复位：否则前一个用例打开的开关会污染后一个
        properties.setEnabled(false);
        properties.setApiKey("");
        properties.setBaseUrl("https://api.deepseek.com/v1");
        properties.setModel("deepseek-chat");
        Files.deleteIfExists(settingsFile());
    }

    @AfterEach
    void tearDown() throws IOException {
        properties.setEnabled(false);
        properties.setApiKey("");
        Files.deleteIfExists(settingsFile());
    }

    private static Path settingsFile() {
        return Path.of("target", "translation-config-it.env");
    }

    // ───────────────────────── 安全 ─────────────────────────

    @Test
    @DisplayName("未认证访问配置端点 → 401（不能因为路径写在 admin 前缀下就默认可读）")
    void anonymousRejected() {
        assertEquals(HttpStatus.UNAUTHORIZED, rest.getForEntity(CONFIG, String.class).getStatusCode());
        assertEquals(HttpStatus.UNAUTHORIZED, rest.postForEntity(CONFIG_TEST, null, String.class).getStatusCode());
    }

    @Test
    @DisplayName("普通 USER 读/改配置 → 403（否则任何登录用户都能换掉机翻密钥）")
    void nonAdminRejected() {
        assertEquals(HttpStatus.FORBIDDEN, exchange(CONFIG, HttpMethod.GET, null, userToken).getStatusCode());

        Map<String, Object> body = new HashMap<>();
        body.put("enabled", true);
        body.put("apiKey", "sk-attacker-000000000000");
        assertEquals(HttpStatus.FORBIDDEN, exchange(CONFIG, HttpMethod.PUT, body, userToken).getStatusCode());

        assertFalse(properties.isEnabled(), "被拒绝的请求不得改动配置");
        assertFalse(Files.exists(settingsFile()), "被拒绝的请求不得写文件");
    }

    // ───────────────────────── 读 ─────────────────────────

    @Test
    @DisplayName("ADMIN 读配置：200，且响应体里**没有**明文密钥，只有掩码")
    void adminCanReadMaskedConfig() {
        ResponseEntity<String> res = exchange(CONFIG, HttpMethod.GET, null, adminToken);

        assertEquals(HttpStatus.OK, res.getStatusCode());
        String raw = res.getBody();
        assertNotNull(raw);
        assertTrue(raw.contains("\"hasApiKey\":false"), raw);
        assertTrue(raw.contains("\"apiKeyMasked\":\"\""), raw);
        assertTrue(raw.contains("translation-config-it.env"), "应回配置文件路径：" + raw);
        assertFalse(raw.contains(KEY), "未保存 key 时响应里不应出现任何 key 形态");
    }

    // ───────────────────────── 写 ─────────────────────────

    @Test
    @DisplayName("ADMIN 保存 key → 200；立即生效（providers 变 true）；响应与文件都不回明文")
    void adminCanSaveKeyAndItTakesEffectImmediately() throws IOException {
        Map<String, Object> body = new HashMap<>();
        body.put("enabled", true);
        body.put("apiKey", KEY);

        ResponseEntity<String> res = exchange(CONFIG, HttpMethod.PUT, body, adminToken);
        assertEquals(HttpStatus.OK, res.getStatusCode());
        String raw = res.getBody();
        assertNotNull(raw);
        assertTrue(raw.contains("\"hasApiKey\":true"), raw);
        assertFalse(raw.contains(KEY), "保存响应里不得回显明文密钥：" + raw);

        // 热生效：不需要重启，providers 立刻变 true
        ResponseEntity<String> providers = exchange(PROVIDERS, HttpMethod.GET, null, adminToken);
        assertTrue(providers.getBody().contains("\"enabled\":true"), providers.getBody());

        // 落盘：重启后仍能恢复
        String fileContent = Files.readString(settingsFile(), StandardCharsets.UTF_8);
        assertTrue(fileContent.contains("TRANSLATION_ENABLED=true"), fileContent);
        assertTrue(fileContent.contains("TRANSLATION_API_KEY=" + KEY), fileContent);
    }

    @Test
    @DisplayName("启用但没有 key → 400，且文件不落盘（拦住「保存成功、重启起不来」）")
    void enableWithoutKeyRejected() {
        Map<String, Object> body = new HashMap<>();
        body.put("enabled", true);

        ResponseEntity<String> res = exchange(CONFIG, HttpMethod.PUT, body, adminToken);

        assertEquals(HttpStatus.BAD_REQUEST, res.getStatusCode());
        assertFalse(Files.exists(settingsFile()), "被拒绝时不得写文件");
        assertFalse(properties.isEnabled());
    }

    @Test
    @DisplayName("启用状态下清除 key → 400（否则下次重启服务起不来）")
    void clearKeyWhileEnabledRejected() {
        Map<String, Object> save = new HashMap<>();
        save.put("enabled", true);
        save.put("apiKey", KEY);
        exchange(CONFIG, HttpMethod.PUT, save, adminToken);

        Map<String, Object> clear = new HashMap<>();
        clear.put("clearApiKey", true);
        ResponseEntity<String> res = exchange(CONFIG, HttpMethod.PUT, clear, adminToken);

        assertEquals(HttpStatus.BAD_REQUEST, res.getStatusCode());
        assertEquals(KEY, properties.getApiKey());
    }

    // ───────────────────────── 自检 ─────────────────────────

    @Test
    @DisplayName("未启用时自检 → 200 + ok=false（诊断结果不是业务失败，不返 5xx）")
    void testConnectionWhenDisabledReturnsOkFalse() {
        ResponseEntity<String> res = exchange(CONFIG_TEST, HttpMethod.POST, null, adminToken);

        assertEquals(HttpStatus.OK, res.getStatusCode());
        assertTrue(res.getBody().contains("\"ok\":false"), res.getBody());
        assertTrue(res.getBody().contains("未启用"), res.getBody());
    }

    // ───────────────────────── 工具 ─────────────────────────

    private ResponseEntity<String> exchange(String path, HttpMethod method, Map<String, Object> body, String token) {
        HttpHeaders headers = bearer(token);
        if (body != null) {
            headers.setContentType(MediaType.APPLICATION_JSON);
        }
        HttpEntity<Map<String, Object>> entity = new HttpEntity<>(body, headers);
        return rest.exchange(path, method, entity, new ParameterizedTypeReference<String>() {
        });
    }
}
