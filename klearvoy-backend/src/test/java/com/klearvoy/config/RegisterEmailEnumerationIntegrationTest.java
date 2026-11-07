package com.klearvoy.config;

import com.klearvoy.entity.SystemSetting;
import com.klearvoy.entity.User;
import com.klearvoy.repository.OperationLogRepository;
import com.klearvoy.repository.SystemSettingRepository;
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
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.TestPropertySource;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 公开注册不能用状态码、错误码或成功文案告诉调用方这个邮箱是否已经注册。
 *
 * <p>已存在的账号走真实库：响应必须和全新邮箱的成功注册一致，库里的口令、姓名、公司
 * 和启用状态保持原样，也不下发登录 Cookie。审核关闭时新用户仍会直接启用。响应里的
 * {@code enabled} 仍是遮罩；{@code pendingReview} 只带回当时的开关，两条邮箱路径相同。
 */
@AutoConfigureTestRestTemplate
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_reg_enum;MODE=MySQL;DB_CLOSE_DELAY=-1",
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
class RegisterEmailEnumerationIntegrationTest {

    private static final String ORIGINAL_PASSWORD = "original-pass-1";
    private static final String ATTACKER_PASSWORD = "attacker-pass-1";
    private static final String STORED_NAME = "库存姓名";
    private static final String STORED_COMPANY = "库存公司";

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private SystemSettingRepository systemSettingRepository;

    @Autowired
    private OperationLogRepository operationLogRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Test
    @DisplayName("已存在邮箱与全新邮箱：状态码、成功文案和响应体一致，且不改库存")
    void existingEmailMatchesFreshRegistration() {
        User stored = user("enum-exists@example.com", true, ORIGINAL_PASSWORD);
        String freshEmail = "enum-fresh@example.com";

        ResponseEntity<Map<String, Object>> fresh = register(
                freshEmail, "探测姓名", "探测公司", ATTACKER_PASSWORD, "10.70.0.1");
        ResponseEntity<Map<String, Object>> collision = register(
                "Enum-Exists@Example.com", "探测姓名二", "探测公司二", ATTACKER_PASSWORD, "10.70.0.2");

        assertAccepted(fresh);
        assertAccepted(collision);
        assertSameAcceptance(fresh, collision);
        assertEquals(Boolean.TRUE, data(fresh).get("pendingReview"), bodyOf(fresh));
        assertFalse(String.valueOf(collision.getBody()).contains(STORED_NAME), bodyOf(collision));
        assertFalse(String.valueOf(collision.getBody()).contains(STORED_COMPANY), bodyOf(collision));
        assertFalse(String.valueOf(collision.getBody()).contains("EMAIL_ALREADY_EXISTS"), bodyOf(collision));
        assertFalse(String.valueOf(collision.getBody()).contains("已被注册"), bodyOf(collision));
        assertNoLoginCookie(collision);

        User after = userRepository.findByEmail("enum-exists@example.com").orElseThrow();
        assertEquals(1L, userRepository.findAll().stream()
                .filter(u -> u.getEmail() != null && u.getEmail().equalsIgnoreCase("enum-exists@example.com"))
                .count());
        assertEquals(stored.getId(), after.getId());
        assertEquals(STORED_NAME, after.getName());
        assertEquals(STORED_COMPANY, after.getCompany());
        assertEquals(Boolean.TRUE, after.getEnabled());
        assertTrue(passwordEncoder.matches(ORIGINAL_PASSWORD, after.getPassword()));
        assertFalse(passwordEncoder.matches(ATTACKER_PASSWORD, after.getPassword()));

        User created = userRepository.findByEmail(freshEmail).orElseThrow();
        assertEquals(Boolean.FALSE, created.getEnabled(), "默认需审核，新用户落库为未启用");
        assertEquals("探测姓名", created.getName());
        assertTrue(passwordEncoder.matches(ATTACKER_PASSWORD, created.getPassword()));

        assertTrue(operationLogRepository.findAll().stream().anyMatch(log ->
                        log.getDetail() != null
                                && log.getDetail().contains("撞邮箱伪成功")
                                && log.getDetail().contains("enum-exists@example.com")
                                && !log.getDetail().contains(ATTACKER_PASSWORD)),
                "撞邮箱要留下审计，且不能记下口令");
    }

    @Test
    @DisplayName("审核关闭：新用户可登录；两条路的 pendingReview 都是 false，且不覆盖旧口令")
    void approvalOffStillHidesWhetherEmailExists() {
        setApproval("false");
        try {
            String freshEmail = "enum-open@example.com";
            ResponseEntity<Map<String, Object>> fresh = register(
                    freshEmail, "直接启用", "新公司", ATTACKER_PASSWORD, "10.70.1.1");
            User stored = user("enum-open-exists@example.com", true, ORIGINAL_PASSWORD);
            ResponseEntity<Map<String, Object>> collision = register(
                    stored.getEmail(), "想覆盖", "想覆盖公司", ATTACKER_PASSWORD, "10.70.1.2");

            assertSameAcceptance(fresh, collision);
            assertAccepted(fresh);
            assertEquals(Boolean.FALSE, data(fresh).get("enabled"), bodyOf(fresh));
            assertEquals(Boolean.FALSE, data(fresh).get("pendingReview"), bodyOf(fresh));
            assertEquals(Boolean.FALSE, data(collision).get("pendingReview"), bodyOf(collision));
            assertNull(data(fresh).get("id"), bodyOf(fresh));

            User created = userRepository.findByEmail(freshEmail).orElseThrow();
            assertEquals(Boolean.TRUE, created.getEnabled(), "审核关闭时新用户必须直接启用");
            assertEquals(HttpStatus.OK, login(freshEmail, ATTACKER_PASSWORD, "10.70.1.3").getStatusCode());

            User after = userRepository.findByEmail(stored.getEmail()).orElseThrow();
            assertEquals(STORED_NAME, after.getName());
            assertEquals(Boolean.TRUE, after.getEnabled());
            assertTrue(passwordEncoder.matches(ORIGINAL_PASSWORD, after.getPassword()));
            ResponseEntity<Map<String, Object>> attackerLogin =
                    login(stored.getEmail(), ATTACKER_PASSWORD, "10.70.1.4");
            assertEquals(HttpStatus.UNAUTHORIZED, attackerLogin.getStatusCode(), bodyOf(attackerLogin));
            assertEquals("INVALID_CREDENTIALS", attackerLogin.getBody().get("message"));
            ResponseEntity<Map<String, Object>> ownerLogin =
                    login(stored.getEmail(), ORIGINAL_PASSWORD, "10.70.1.5");
            assertEquals(HttpStatus.OK, ownerLogin.getStatusCode(), bodyOf(ownerLogin));
        } finally {
            setApproval("true");
        }
    }

    @Test
    @DisplayName("超长口令：已存在邮箱与全新邮箱都是同一条校验错误")
    void overlongPasswordDoesNotRevealExistingEmail() {
        user("enum-long@example.com", true, ORIGINAL_PASSWORD);
        String tooLong = "密".repeat(25);

        ResponseEntity<Map<String, Object>> existing =
                register("enum-long@example.com", "探测", "公司", tooLong, "10.70.2.1");
        ResponseEntity<Map<String, Object>> unknown =
                register("enum-long-new@example.com", "探测", "公司", tooLong, "10.70.2.2");

        assertEquals(HttpStatus.BAD_REQUEST, existing.getStatusCode(), bodyOf(existing));
        assertEquals(existing.getStatusCode(), unknown.getStatusCode());
        assertEquals("VALIDATION_ERROR", existing.getBody().get("message"));
        assertEquals(existing.getBody().get("message"), unknown.getBody().get("message"));
        assertEquals(existing.getBody().get("description"), unknown.getBody().get("description"));
        assertEquals("PASSWORD_TOO_LONG", fieldError(existing, "password"));
        assertEquals(fieldError(existing, "password"), fieldError(unknown, "password"));
        assertFalse(String.valueOf(existing.getBody()).contains("EMAIL_ALREADY_EXISTS"), bodyOf(existing));
        assertTrue(userRepository.findByEmail("enum-long-new@example.com").isEmpty());
        assertTrue(passwordEncoder.matches(ORIGINAL_PASSWORD,
                userRepository.findByEmail("enum-long@example.com").orElseThrow().getPassword()));
    }

    @Test
    @DisplayName("两个新请求并发撞上唯一键：都回 201 受理，只留下一个用户")
    void concurrentInsertDoesNotLeakEmailExists() throws Exception {
        String email = "enum-race@example.com";
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch start = new CountDownLatch(1);
        try {
            Future<ResponseEntity<Map<String, Object>>> first = pool.submit(() -> {
                start.await();
                return register(email, "并发甲", "公司甲", ATTACKER_PASSWORD, "10.70.3.1");
            });
            Future<ResponseEntity<Map<String, Object>>> second = pool.submit(() -> {
                start.await();
                return register(email, "并发乙", "公司乙", ATTACKER_PASSWORD, "10.70.3.2");
            });
            start.countDown();
            ResponseEntity<Map<String, Object>> a = first.get();
            ResponseEntity<Map<String, Object>> b = second.get();

            assertAccepted(a);
            assertAccepted(b);
            assertSameAcceptance(a, b);
            assertEquals(Boolean.TRUE, data(a).get("pendingReview"), bodyOf(a));
            List<User> rows = userRepository.findAll().stream()
                    .filter(u -> email.equals(u.getEmail()))
                    .toList();
            assertEquals(1, rows.size(), "并发只能留下一行，另一边是伪成功");
        } finally {
            pool.shutdownNow();
        }
    }

    private User user(String email, boolean enabled, String rawPassword) {
        userRepository.findByEmail(email).ifPresent(userRepository::delete);
        User user = new User();
        user.setEmail(email);
        user.setPassword(passwordEncoder.encode(rawPassword));
        user.setName(STORED_NAME);
        user.setCompany(STORED_COMPANY);
        user.setRole("USER");
        user.setEnabled(enabled);
        user.setTokenVersion(0L);
        return userRepository.save(user);
    }

    private void setApproval(String value) {
        SystemSetting setting = systemSettingRepository.findBySettingKey("registration_approval").orElseThrow();
        setting.setSettingValue(value);
        systemSettingRepository.save(setting);
    }

    private ResponseEntity<Map<String, Object>> register(
            String email, String name, String company, String password, String ip) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.set("X-Real-IP", ip);
        Map<String, String> body = new LinkedHashMap<>();
        body.put("email", email);
        body.put("password", password);
        body.put("name", name);
        body.put("company", company);
        return rest.exchange("/api/auth/register", HttpMethod.POST, new HttpEntity<>(body, headers),
                new ParameterizedTypeReference<>() {});
    }

    private ResponseEntity<Map<String, Object>> login(String email, String password, String ip) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.set("X-Real-IP", ip);
        return rest.exchange("/api/auth/login", HttpMethod.POST,
                new HttpEntity<>(Map.of("email", email, "password", password), headers),
                new ParameterizedTypeReference<>() {});
    }

    private static void assertAccepted(ResponseEntity<Map<String, Object>> resp) {
        assertEquals(HttpStatus.CREATED, resp.getStatusCode(), bodyOf(resp));
        assertEquals(Boolean.TRUE, resp.getBody().get("success"), bodyOf(resp));
        assertEquals("注册成功", resp.getBody().get("message"), bodyOf(resp));
        assertNull(resp.getBody().get("description"), bodyOf(resp));
        assertEquals(false, data(resp).get("enabled"), bodyOf(resp));
        assertEquals("USER", data(resp).get("role"), bodyOf(resp));
        assertNull(data(resp).get("id"), bodyOf(resp));
        assertNull(data(resp).get("email"), bodyOf(resp));
        assertNull(data(resp).get("name"), bodyOf(resp));
        assertNull(data(resp).get("createdAt"), bodyOf(resp));
        assertFalse(String.valueOf(resp.getBody()).contains("accessToken"), bodyOf(resp));
    }

    private static void assertSameAcceptance(
            ResponseEntity<Map<String, Object>> left, ResponseEntity<Map<String, Object>> right) {
        assertEquals(left.getStatusCode(), right.getStatusCode());
        Map<String, Object> a = new LinkedHashMap<>(left.getBody());
        Map<String, Object> b = new LinkedHashMap<>(right.getBody());
        a.remove("timestamp");
        b.remove("timestamp");
        assertEquals(a, b);
    }

    private static void assertNoLoginCookie(ResponseEntity<?> resp) {
        List<String> cookies = resp.getHeaders().get(HttpHeaders.SET_COOKIE);
        if (cookies == null) {
            return;
        }
        assertTrue(cookies.stream().noneMatch(value -> value.contains("klearvoy_token")),
                cookies.toString());
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> data(ResponseEntity<Map<String, Object>> resp) {
        Object data = resp.getBody().get("data");
        assertTrue(data instanceof Map, bodyOf(resp));
        return (Map<String, Object>) data;
    }

    @SuppressWarnings("unchecked")
    private static String fieldError(ResponseEntity<Map<String, Object>> resp, String field) {
        Object data = resp.getBody().get("data");
        assertTrue(data instanceof Map, bodyOf(resp));
        return (String) ((Map<String, Object>) data).get(field);
    }

    private static String bodyOf(ResponseEntity<Map<String, Object>> resp) {
        return String.valueOf(resp.getBody());
    }
}
