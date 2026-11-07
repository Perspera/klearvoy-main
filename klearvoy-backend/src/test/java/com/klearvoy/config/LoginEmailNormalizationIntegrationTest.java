package com.klearvoy.config;

import com.klearvoy.common.ErrorCode;
import com.klearvoy.entity.User;
import com.klearvoy.repository.UserRepository;
import com.klearvoy.security.LoginRateLimiter;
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

import java.lang.reflect.Field;
import java.util.List;
import java.util.Map;

import static com.klearvoy.config.AuthTestSupport.createUser;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 登录邮箱必须与注册落库同一口径（trim + {@code Locale.ROOT} 小写）。
 *
 * <p>库存是 {@code a@example.com} 时，请求里的 {@code "  A@Example.com "} 若原样交给
 * {@code findByEmail}，会被当成用户不存在，再收成错误口令。账号限流键已经用归一化邮箱，
 * 认证必须用同一个值。错误口令仍是 401，且失败记在归一化键上。
 */
@AutoConfigureTestRestTemplate
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_login_email_norm;MODE=MySQL;DB_CLOSE_DELAY=-1",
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
class LoginEmailNormalizationIntegrationTest {

    private static final String STORED_EMAIL = "a@example.com";
    private static final String REQUEST_EMAIL = "  A@Example.com ";
    private static final String PASSWORD = "correct-password";

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private LoginRateLimiter rateLimiter;

    @Test
    @DisplayName("库存 a@example.com：空格与大小写变体口令正确则登录并写 Cookie；口令错误仍是 401，且账号限流键是归一化邮箱")
    void spacedEmailLogsInWithCookieAndWrongPasswordStays401() {
        User stored = createUser(userRepository, STORED_EMAIL, "USER", true);
        stored.setPassword(passwordEncoder.encode(PASSWORD));
        userRepository.save(stored);

        ResponseEntity<Map<String, Object>> wrong =
                login(REQUEST_EMAIL, "wrong-password", "10.11.4.1");
        assertEquals(HttpStatus.UNAUTHORIZED, wrong.getStatusCode(), bodyOf(wrong));
        assertEquals(ErrorCode.INVALID_CREDENTIALS.getCode(), wrong.getBody().get("message"), bodyOf(wrong));
        assertEquals(Boolean.FALSE, wrong.getBody().get("success"));
        assertNoSetCookie(wrong);
        assertNormalizedAccountKey();

        ResponseEntity<Map<String, Object>> ok =
                login(REQUEST_EMAIL, PASSWORD, "10.11.4.2");
        assertEquals(HttpStatus.OK, ok.getStatusCode(), bodyOf(ok));
        assertEquals(Boolean.TRUE, ok.getBody().get("success"));
        @SuppressWarnings("unchecked")
        Map<String, Object> data = (Map<String, Object>) ok.getBody().get("data");
        assertNotNull(data, bodyOf(ok));
        @SuppressWarnings("unchecked")
        Map<String, Object> user = (Map<String, Object>) data.get("user");
        assertNotNull(user, bodyOf(ok));
        assertEquals(STORED_EMAIL, user.get("email"), bodyOf(ok));
        List<String> cookies = ok.getHeaders().get(HttpHeaders.SET_COOKIE);
        assertNotNull(cookies, "正确口令必须写登录 Cookie");
        assertTrue(cookies.stream().anyMatch(value -> value.contains("klearvoy_token=")), cookies.toString());
    }

    private ResponseEntity<Map<String, Object>> login(String email, String password, String ip) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.set("X-Real-IP", ip);
        return rest.exchange("/api/auth/login", HttpMethod.POST,
                new HttpEntity<>(Map.of("email", email, "password", password), headers),
                new ParameterizedTypeReference<>() {});
    }

    private static String bodyOf(ResponseEntity<Map<String, Object>> resp) {
        return String.valueOf(resp.getBody());
    }

    private static void assertNoSetCookie(ResponseEntity<?> resp) {
        List<String> cookies = resp.getHeaders().get(HttpHeaders.SET_COOKIE);
        assertTrue(cookies == null || cookies.isEmpty(), String.valueOf(cookies));
    }

    /** 错误口令必须记在归一化键上，不能记在带空格或仅大小写不同的原样邮箱上。 */
    private void assertNormalizedAccountKey() {
        Map<String, ?> attempts = rateLimitAttempts();
        assertTrue(attempts.containsKey("account:" + STORED_EMAIL), attempts.keySet().toString());
        assertFalse(attempts.containsKey("account:" + REQUEST_EMAIL), attempts.keySet().toString());
        assertFalse(attempts.containsKey("account:A@Example.com"), attempts.keySet().toString());
    }

    @SuppressWarnings("unchecked")
    private Map<String, ?> rateLimitAttempts() {
        try {
            Field field = LoginRateLimiter.class.getDeclaredField("attempts");
            field.setAccessible(true);
            return (Map<String, ?>) field.get(rateLimiter);
        } catch (ReflectiveOperationException e) {
            throw new IllegalStateException("无法读取登录限流键（字段被改名了？）", e);
        }
    }
}
