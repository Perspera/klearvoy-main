package com.klearvoy.config;

import com.klearvoy.common.ErrorCode;
import com.klearvoy.entity.User;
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
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.TestPropertySource;

import java.util.Map;

import static com.klearvoy.config.AuthTestSupport.createUser;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

/**
 * 未启用 / 待审核账号的登录必须与错误口令无法区分。
 *
 * <p>Spring Security 在比对口令之前就因 {@code enabled=false} 抛 {@code DisabledException}。
 * 若把它映射成 403 {@code ACCOUNT_DISABLED}，客户端能看出这个邮箱已注册且未启用，
 * 而且这次尝试不计入 5 次/15 分钟锁定。这里用真实认证管理器钉住：正确口令、错误口令、
 * 以及已启用账号的错误口令，响应形状相同，且未启用账号上的失败会锁住该账号。
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_disabled_login;MODE=MySQL;DB_CLOSE_DELAY=-1",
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
class DisabledAccountLoginIntegrationTest {

    private static final String PASSWORD = "correct-password";

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Test
    @DisplayName("未启用账号的正确口令与错误口令，都和已启用账号的错误口令同一 401")
    void disabledLoginMatchesBadCredentials() {
        User enabled = user("disabled-login-enabled@example.com", true);
        User pending = user("disabled-login-pending@example.com", false);

        ResponseEntity<Map<String, Object>> enabledWrong =
                login(enabled.getEmail(), "wrong-password", "10.8.0.1");
        ResponseEntity<Map<String, Object>> pendingCorrect =
                login(pending.getEmail(), PASSWORD, "10.8.0.2");
        ResponseEntity<Map<String, Object>> pendingWrong =
                login(pending.getEmail(), "wrong-password", "10.8.0.3");

        assertInvalidCredentials(enabledWrong);
        assertInvalidCredentials(pendingCorrect);
        assertInvalidCredentials(pendingWrong);
        assertEquals(enabledWrong.getBody().get("message"), pendingCorrect.getBody().get("message"));
        assertEquals(enabledWrong.getBody().get("description"), pendingCorrect.getBody().get("description"));
        assertEquals(pendingWrong.getBody().get("message"), pendingCorrect.getBody().get("message"));
        assertEquals(pendingWrong.getBody().get("description"), pendingCorrect.getBody().get("description"));

        ResponseEntity<Map<String, Object>> enabledOk = login(enabled.getEmail(), PASSWORD, "10.8.0.4");
        assertEquals(HttpStatus.OK, enabledOk.getStatusCode(), bodyOf(enabledOk));
        assertEquals(Boolean.TRUE, enabledOk.getBody().get("success"));
    }

    @Test
    @DisplayName("未启用账号上的正确口令计入账号锁定：换 IP 第 6 次仍是 429")
    void disabledCorrectPasswordCountsTowardAccountLockout() {
        User pending = user("disabled-login-lock@example.com", false);
        for (int i = 1; i <= 5; i++) {
            assertInvalidCredentials(login(pending.getEmail(), PASSWORD, "10.8.1." + i));
        }

        ResponseEntity<Map<String, Object>> limited =
                login(pending.getEmail(), PASSWORD, "10.8.1.99");
        assertEquals(HttpStatus.TOO_MANY_REQUESTS, limited.getStatusCode(), bodyOf(limited));
        assertEquals("RATE_LIMITED", limited.getBody().get("message"));
        assertFalse(bodyOf(limited).contains("ACCOUNT_DISABLED"));
        assertFalse(bodyOf(limited).contains("审核"));
    }

    private User user(String email, boolean enabled) {
        User user = createUser(userRepository, email, "USER", enabled);
        user.setPassword(passwordEncoder.encode(PASSWORD));
        return userRepository.save(user);
    }

    private ResponseEntity<Map<String, Object>> login(String email, String password, String ip) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.set("X-Real-IP", ip);
        return rest.exchange("/api/auth/login", HttpMethod.POST,
                new HttpEntity<>(Map.of("email", email, "password", password), headers),
                new ParameterizedTypeReference<>() {});
    }

    private void assertInvalidCredentials(ResponseEntity<Map<String, Object>> resp) {
        assertEquals(HttpStatus.UNAUTHORIZED, resp.getStatusCode(), bodyOf(resp));
        assertEquals(ErrorCode.INVALID_CREDENTIALS.getCode(), resp.getBody().get("message"), bodyOf(resp));
        assertEquals(ErrorCode.INVALID_CREDENTIALS.getZh(), resp.getBody().get("description"), bodyOf(resp));
        assertEquals(Boolean.FALSE, resp.getBody().get("success"));
        String body = bodyOf(resp);
        assertFalse(body.contains("ACCOUNT_DISABLED"), body);
        assertFalse(body.contains("审核"), body);
        assertFalse(body.contains("INTERNAL_ERROR"), body);
    }

    private static String bodyOf(ResponseEntity<Map<String, Object>> resp) {
        return String.valueOf(resp.getBody());
    }
}
