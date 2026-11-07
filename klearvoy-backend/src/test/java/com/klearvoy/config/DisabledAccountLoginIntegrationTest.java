package com.klearvoy.config;

import com.klearvoy.common.ErrorCode;
import com.klearvoy.entity.User;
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
import org.springframework.security.authentication.AuthenticationProvider;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.TestPropertySource;

import java.util.List;
import java.util.Map;

import static com.klearvoy.config.AuthTestSupport.createUser;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 未启用 / 待审核账号的登录必须与错误口令无法区分。
 *
 * <p>若在比对口令之前就因 {@code enabled=false} 抛 {@code DisabledException}，即使响应收成
 * 401，耗时仍能和「邮箱不存在」（会做一次假比对）区分开。{@code SecurityConfig} 把未启用检查
 * 挪到 {@code matches} 之后：未启用任意口令、不存在的用户、已启用但口令错，都恰好比对一次；
 * 口令正确但未启用仍是 401，且不写登录 Cookie。失败同样计入锁定。
 */
@AutoConfigureTestRestTemplate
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

    @Autowired
    private AuthenticationProvider authenticationProvider;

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

    @Test
    @DisplayName("未启用任意口令、不存在用户、已启用但口令错，都恰好比对一次；未启用且口令正确仍是 401 且无 Set-Cookie")
    void passwordIsMatchedOnceBeforeDisabledRejectionAndNoCookieIsIssued() {
        DaoAuthenticationProvider provider = assertInstanceOf(DaoAuthenticationProvider.class, authenticationProvider);
        CountingPasswordEncoder counting = new CountingPasswordEncoder(passwordEncoder);
        provider.setPasswordEncoder(counting);
        try {
            User pending = user("password-match-pending@example.com", false);
            User enabled = user("password-match-enabled@example.com", true);

            counting.reset();
            ResponseEntity<Map<String, Object>> pendingArbitrary =
                    login(pending.getEmail(), "any-password", "10.8.3.1");
            assertInvalidCredentials(pendingArbitrary);
            assertEquals(1, counting.matches, "未启用任意口令应恰好比对一次");

            counting.reset();
            ResponseEntity<Map<String, Object>> missing =
                    login("password-match-missing@example.com", "any-password", "10.8.3.2");
            assertInvalidCredentials(missing);
            assertEquals(1, counting.matches, "不存在的用户应恰好比对一次");

            counting.reset();
            ResponseEntity<Map<String, Object>> enabledWrong =
                    login(enabled.getEmail(), "wrong-password", "10.8.3.3");
            assertInvalidCredentials(enabledWrong);
            assertEquals(1, counting.matches, "已启用但口令错应恰好比对一次");

            counting.reset();
            ResponseEntity<Map<String, Object>> pendingCorrect =
                    login(pending.getEmail(), PASSWORD, "10.8.3.4");
            assertInvalidCredentials(pendingCorrect);
            assertEquals(1, counting.matches, "未启用且口令正确仍应比对一次，再拒绝");
            assertNoSetCookie(pendingCorrect);

            counting.reset();
            ResponseEntity<Map<String, Object>> enabledOk =
                    login(enabled.getEmail(), PASSWORD, "10.8.3.5");
            assertEquals(HttpStatus.OK, enabledOk.getStatusCode(), bodyOf(enabledOk));
            assertEquals(1, counting.matches, "已启用且口令正确应比对一次");
            List<String> cookies = enabledOk.getHeaders().get(HttpHeaders.SET_COOKIE);
            assertNotNull(cookies, "成功登录必须写 Cookie，否则「无 Set-Cookie」断言没有对照");
            assertTrue(cookies.stream().anyMatch(value -> value.contains("klearvoy_token=")), cookies.toString());
        } finally {
            provider.setPasswordEncoder(passwordEncoder);
        }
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

    private static void assertNoSetCookie(ResponseEntity<?> resp) {
        List<String> cookies = resp.getHeaders().get(HttpHeaders.SET_COOKIE);
        assertTrue(cookies == null || cookies.isEmpty(), String.valueOf(cookies));
    }

    /** 只统计 {@link PasswordEncoder#matches}，编码假哈希不计入。 */
    private static final class CountingPasswordEncoder implements PasswordEncoder {

        private final PasswordEncoder delegate;
        private int matches;

        private CountingPasswordEncoder(PasswordEncoder delegate) {
            this.delegate = delegate;
        }

        @Override
        public String encode(CharSequence rawPassword) {
            return delegate.encode(rawPassword);
        }

        @Override
        public boolean matches(CharSequence rawPassword, String encodedPassword) {
            matches++;
            return delegate.matches(rawPassword, encodedPassword);
        }

        private void reset() {
            matches = 0;
        }
    }
}
