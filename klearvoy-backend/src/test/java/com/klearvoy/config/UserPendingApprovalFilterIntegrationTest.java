package com.klearvoy.config;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.klearvoy.entity.User;
import com.klearvoy.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;
import org.springframework.web.util.UriComponentsBuilder;

import java.net.URI;
import java.time.Duration;
import java.util.LinkedHashSet;
import java.util.Set;

import static com.klearvoy.config.AuthTestSupport.ADMIN_EMAIL;
import static com.klearvoy.config.AuthTestSupport.bearer;
import static com.klearvoy.config.AuthTestSupport.createUser;
import static com.klearvoy.config.AuthTestSupport.token;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 待审核用户筛选必须在服务端生效。
 *
 * <p>管理端「只看待审核」若只在当前页上滤 {@code enabled}，直接调
 * {@code GET /api/admin/users?status=pending} 仍会带回已启用账号——客户端不跑那段
 * 前端代码就能绕过。而且已启用用户按 {@code createdAt,id} 倒序占满第 0 页时，
 * 页内过滤会把更早的待审核用户静默变成「没有」。
 *
 * <p>对照行必须同时在：只断言「列表里没有已启用探针」时，查询写成永远为空也会绿。
 */
@AutoConfigureTestRestTemplate
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_user_pending;MODE=MySQL;DB_CLOSE_DELAY=-1",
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
class UserPendingApprovalFilterIntegrationTest {

    private static final ObjectMapper JSON = new ObjectMapper();

    private static final String PENDING_EMAIL = "pending-hidden@pending-filter.test";
    private static final String ENABLED_EMAIL = "enabled-top@pending-filter.test";

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private UserRepository userRepository;

    @BeforeEach
    void seed() {
        userRepository.findAll().stream()
                .filter(u -> u.getEmail() != null && u.getEmail().endsWith("@pending-filter.test"))
                .forEach(userRepository::delete);
        createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);
        // 先插入待审核，再插入已启用：倒序分页时已启用占第 0 页，页内过滤会漏掉待审核。
        saveProbe(PENDING_EMAIL, "隐待审", false);
        saveProbe(ENABLED_EMAIL, "隐已启用", true);
    }

    @Test
    @DisplayName("status=pending 在库里排除已启用用户，而不是只滤当前页")
    void pendingStatusIsAppliedInTheQuery() throws Exception {
        JsonNode unfiltered = list(0, 1, null, null);
        assertEquals(Set.of(ENABLED_EMAIL), emails(unfiltered),
                "前置：size=1 的第 0 页应是后插入的已启用用户；实际 " + unfiltered);
        assertFalse(emails(unfiltered).contains(PENDING_EMAIL),
                "前置：待审核探针不应出现在未筛选的第 0 页，否则测不到「页内过滤会漏人」");

        JsonNode pending = list(0, 1, "pending", null);
        assertEquals(Set.of(PENDING_EMAIL), emails(pending),
                "status=pending 必须返回待审核用户，不能把已启用的第 0 页滤空后交差；实际 " + pending);
        assertEquals(1, pending.path("totalElements").asInt(),
                "待审核总数必须是全库口径，不能是当前页条数；实际 " + pending);
        assertFalse(emails(pending).contains(ENABLED_EMAIL));

        JsonNode enabled = list(0, 10, "enabled", null);
        assertTrue(emails(enabled).contains(ENABLED_EMAIL), "status=enabled 应包含已启用探针");
        assertFalse(emails(enabled).contains(PENDING_EMAIL),
                "status=enabled 不得带回待审核用户；实际 " + enabled);

        JsonNode all = list(0, 10, null, null);
        assertTrue(emails(all).contains(PENDING_EMAIL), "不传 status 时管理端仍要看到待审核用户");
        assertTrue(emails(all).contains(ENABLED_EMAIL), "不传 status 时管理端仍要看到已启用用户");

        JsonNode pendingSearch = list(0, 10, "pending", "隐");
        assertEquals(Set.of(PENDING_EMAIL), emails(pendingSearch),
                "搜索不能把 status 谓词丢掉：姓名都含「隐」时，pending 只能命中待审核；实际 " + pendingSearch);

        JsonNode enabledSearch = list(0, 10, "enabled", "隐待审");
        assertTrue(emails(enabledSearch).isEmpty(),
                "status=enabled 加搜索不得靠放宽状态把待审核用户捞回来；实际 " + enabledSearch);

        JsonNode upper = list(0, 10, "PENDING", null);
        assertEquals(Set.of(PENDING_EMAIL), emails(upper),
                "status 大小写应归一，PENDING 不能被当成未知参数忽略；实际 " + upper);
    }

    @Test
    @DisplayName("未知 status 返回 400，不能当成没传而把全表交出去")
    void unknownStatusIsRejected() throws Exception {
        ResponseEntity<String> resp = exchange(0, 10, "false", null);
        assertEquals(HttpStatus.BAD_REQUEST, resp.getStatusCode(), resp.getBody());
        assertTrue(resp.getBody() != null && resp.getBody().contains("无效的用户状态"),
                "拒绝文案应说明 status 不合法，实际：" + resp.getBody());
        assertFalse(resp.getBody().contains(ENABLED_EMAIL),
                "400 响应不应夹带用户列表");
    }

    private void saveProbe(String email, String name, boolean enabled) {
        userRepository.findByEmail(email).ifPresent(userRepository::delete);
        User user = new User();
        user.setEmail(email);
        user.setPassword("$2a$10$integration-test-placeholder-hash");
        user.setName(name);
        user.setRole("USER");
        user.setEnabled(enabled);
        user.setTokenVersion(0L);
        userRepository.save(user);
    }

    private String adminToken() {
        return token(ADMIN_EMAIL, "ADMIN", 0L, Duration.ofHours(1));
    }

    private JsonNode list(int page, int size, String status, String search) throws Exception {
        ResponseEntity<String> resp = exchange(page, size, status, search);
        assertEquals(HttpStatus.OK, resp.getStatusCode(), resp.getBody());
        return JSON.readTree(resp.getBody()).path("data");
    }

    /**
     * 用 {@link URI} 而不是拼好的查询串：{@code TestRestTemplate} 会把字符串当模板再编码一次，
     * {@code %} 变成 {@code %25}，中文关键字到服务层就只剩转义后的百分号。
     */
    private ResponseEntity<String> exchange(int page, int size, String status, String search) {
        UriComponentsBuilder builder = UriComponentsBuilder.fromPath("/api/admin/users")
                .queryParam("page", page)
                .queryParam("size", size);
        if (status != null) {
            builder.queryParam("status", status);
        }
        if (search != null) {
            builder.queryParam("search", search);
        }
        URI uri = builder.build().encode().toUri();
        return rest.exchange(uri, HttpMethod.GET, new HttpEntity<>(bearer(adminToken())), String.class);
    }

    private static Set<String> emails(JsonNode data) {
        Set<String> out = new LinkedHashSet<>();
        for (JsonNode node : data.path("content")) {
            out.add(node.path("email").asText());
        }
        return out;
    }

}
