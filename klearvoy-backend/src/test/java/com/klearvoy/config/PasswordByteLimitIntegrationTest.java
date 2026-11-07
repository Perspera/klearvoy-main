package com.klearvoy.config;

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
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.TestPropertySource;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;

import static com.klearvoy.config.AuthTestSupport.bearer;
import static com.klearvoy.config.AuthTestSupport.createUser;
import static com.klearvoy.config.AuthTestSupport.token;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * BCrypt 只接受最多 72 个 UTF-8 字节。Spring Security 6.4+ 的
 * {@code BCryptPasswordEncoder.encode} 对更长的新口令抛 {@code IllegalArgumentException}；
 * 若在编码前不拦，注册 / 管理员重置会落成 500，而字符数上限挡不住中文（约 25 字即超限）。
 *
 * <p>这里走真实容器和真实编码器：72 字节必须能落库并且能登录，73 字节以及「字符数合法、字节超限」
 * 在注册 / 重置上必须是 400 校验错误，且库中哈希不变。登录时超限口令按错误口令返回 401，
 * 并计入限流，不能落成 500。
 */
@AutoConfigureTestRestTemplate
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_pw72;MODE=MySQL;DB_CLOSE_DELAY=-1",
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
class PasswordByteLimitIntegrationTest {

    private static final String CJK = "密";

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Test
    @DisplayName("注册：72 字节口令成功；73 字节与 25 个汉字返回 400，且不建用户")
    void registerRejectsPasswordsBeyond72Utf8Bytes() {
        assertEquals(3, CJK.getBytes(StandardCharsets.UTF_8).length, "本例用「密」代表 3 字节汉字");
        assertEquals(72, "a".repeat(72).getBytes(StandardCharsets.UTF_8).length);
        assertEquals(73, "a".repeat(73).getBytes(StandardCharsets.UTF_8).length);
        assertEquals(72, CJK.repeat(24).getBytes(StandardCharsets.UTF_8).length);
        assertEquals(75, CJK.repeat(25).getBytes(StandardCharsets.UTF_8).length);

        ResponseEntity<Map<String, Object>> okAscii = register("pw72-ascii@example.com", "a".repeat(72), "10.1.0.1");
        assertEquals(HttpStatus.CREATED, okAscii.getStatusCode(), bodyOf(okAscii));
        assertTrue(passwordEncoder.matches("a".repeat(72), storedPassword("pw72-ascii@example.com")));

        ResponseEntity<Map<String, Object>> okCjk = register("pw72-cjk@example.com", CJK.repeat(24), "10.1.0.2");
        assertEquals(HttpStatus.CREATED, okCjk.getStatusCode(), bodyOf(okCjk));
        assertTrue(passwordEncoder.matches(CJK.repeat(24), storedPassword("pw72-cjk@example.com")));

        ResponseEntity<Map<String, Object>> tooLongAscii =
                register("pw72-ascii73@example.com", "a".repeat(73), "10.1.0.3");
        assertValidation(tooLongAscii, "password");
        assertEquals("PASSWORD_TOO_LONG", fieldError(tooLongAscii, "password"));
        assertTrue(userRepository.findByEmail("pw72-ascii73@example.com").isEmpty(),
                "73 字节被拒后不得留下用户");

        ResponseEntity<Map<String, Object>> tooLongCjk =
                register("pw72-cjk25@example.com", CJK.repeat(25), "10.1.0.4");
        assertValidation(tooLongCjk, "password");
        assertEquals("PASSWORD_TOO_LONG", fieldError(tooLongCjk, "password"),
                "25 个汉字能通过字符数校验，必须由字节检查返回校验错误，而不是 500");
        assertTrue(userRepository.findByEmail("pw72-cjk25@example.com").isEmpty());
    }

    @Test
    @DisplayName("管理员重置：72 字节成功；73 字节与超长汉字返回 400，哈希与版本号不变")
    void adminResetRejectsPasswordsBeyond72Utf8Bytes() {
        User admin = createUser(userRepository, "pw72-admin@example.com", "ADMIN", true);
        User buyer = createUser(userRepository, "pw72-buyer@example.com", "USER", true);
        String before = buyer.getPassword();
        String adminToken = token(admin.getEmail(), "ADMIN", 0L, Duration.ofHours(1));

        ResponseEntity<Map<String, Object>> tooLongAscii = reset(buyer.getId(), adminToken, "a".repeat(73));
        assertEquals(HttpStatus.BAD_REQUEST, tooLongAscii.getStatusCode(), bodyOf(tooLongAscii));
        assertEquals("VALIDATION_ERROR", tooLongAscii.getBody().get("message"));
        assertUnchanged(buyer.getId(), before);

        ResponseEntity<Map<String, Object>> tooLongCjk = reset(buyer.getId(), adminToken, CJK.repeat(25));
        assertValidation(tooLongCjk, "newPassword");
        assertEquals("PASSWORD_TOO_LONG", fieldError(tooLongCjk, "newPassword"));
        assertUnchanged(buyer.getId(), before);

        String accepted = "a".repeat(72);
        ResponseEntity<Map<String, Object>> ok = reset(buyer.getId(), adminToken, accepted);
        assertEquals(HttpStatus.OK, ok.getStatusCode(), bodyOf(ok));
        User after = userRepository.findById(buyer.getId()).orElseThrow();
        assertNotEquals(before, after.getPassword());
        assertTrue(passwordEncoder.matches(accepted, after.getPassword()));
        assertEquals(1L, after.getTokenVersion());
    }

    @Test
    @DisplayName("登录：恰好 72 字节可以登录；超过 72 字节是 401 且计入失败，不是 500")
    void loginAccepts72BytesAndCountsLongerPasswordsAsBadCredentials() {
        String ascii = "a".repeat(72);
        User asciiUser = enabledUser("pw72-login-ascii@example.com", ascii);
        ResponseEntity<Map<String, Object>> okAscii = login(asciiUser.getEmail(), ascii, "10.2.0.1");
        assertEquals(HttpStatus.OK, okAscii.getStatusCode(), bodyOf(okAscii));
        assertEquals(Boolean.TRUE, okAscii.getBody().get("success"));

        String cjk = CJK.repeat(24);
        User cjkUser = enabledUser("pw72-login-cjk@example.com", cjk);
        ResponseEntity<Map<String, Object>> okCjk = login(cjkUser.getEmail(), cjk, "10.2.0.2");
        assertEquals(HttpStatus.OK, okCjk.getStatusCode(), bodyOf(okCjk));

        assertBadCredentials(login(asciiUser.getEmail(), "a".repeat(73), "10.2.0.3"));
        assertBadCredentials(login(asciiUser.getEmail(), CJK.repeat(25), "10.2.0.4"));

        // 同一账号连续 5 次超限口令必须记满失败：第 6 次是限流，而不是又一次 500 或无限 401。
        User locked = enabledUser("pw72-login-lock@example.com", "lock-me-please");
        String lockIp = "10.2.0.9";
        for (int i = 0; i < 5; i++) {
            assertBadCredentials(login(locked.getEmail(), "a".repeat(73), lockIp));
        }
        ResponseEntity<Map<String, Object>> limited = login(locked.getEmail(), "a".repeat(73), lockIp);
        assertEquals(HttpStatus.TOO_MANY_REQUESTS, limited.getStatusCode(), bodyOf(limited));
        assertEquals("RATE_LIMITED", limited.getBody().get("message"));
    }

    private User enabledUser(String email, String rawPassword) {
        User user = createUser(userRepository, email, "USER", true);
        user.setPassword(passwordEncoder.encode(rawPassword));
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

    private void assertBadCredentials(ResponseEntity<Map<String, Object>> resp) {
        assertEquals(HttpStatus.UNAUTHORIZED, resp.getStatusCode(), bodyOf(resp));
        assertEquals("INVALID_CREDENTIALS", resp.getBody().get("message"),
                "超限口令必须与错误口令同一响应，不能是 500：" + bodyOf(resp));
        assertFalse(String.valueOf(resp.getBody()).contains("INTERNAL_ERROR"));
    }

    private ResponseEntity<Map<String, Object>> register(String email, String password, String ip) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.set("X-Real-IP", ip);
        Map<String, String> body = Map.of(
                "email", email,
                "password", password,
                "name", "边界");
        return rest.exchange("/api/auth/register", HttpMethod.POST, new HttpEntity<>(body, headers),
                new ParameterizedTypeReference<>() {});
    }

    private ResponseEntity<Map<String, Object>> reset(Long id, String adminToken, String newPassword) {
        HttpHeaders headers = bearer(adminToken);
        headers.setContentType(MediaType.APPLICATION_JSON);
        return rest.exchange("/api/admin/users/" + id + "/password", HttpMethod.PUT,
                new HttpEntity<>(Map.of("newPassword", newPassword), headers),
                new ParameterizedTypeReference<>() {});
    }

    private void assertValidation(ResponseEntity<Map<String, Object>> resp, String field) {
        assertEquals(HttpStatus.BAD_REQUEST, resp.getStatusCode(), bodyOf(resp));
        assertEquals("VALIDATION_ERROR", resp.getBody().get("message"));
        assertFalse(String.valueOf(resp.getBody()).contains("INTERNAL_ERROR"));
        assertTrue(fieldError(resp, field) != null && !fieldError(resp, field).isBlank(),
                "校验错误必须带字段信息：" + bodyOf(resp));
    }

    @SuppressWarnings("unchecked")
    private String fieldError(ResponseEntity<Map<String, Object>> resp, String field) {
        Object data = resp.getBody().get("data");
        assertTrue(data instanceof Map, "校验错误的 data 应是字段映射：" + bodyOf(resp));
        return (String) ((Map<String, Object>) data).get(field);
    }

    private String storedPassword(String email) {
        return userRepository.findByEmail(email).orElseThrow().getPassword();
    }

    private void assertUnchanged(Long id, String passwordBefore) {
        User current = userRepository.findById(id).orElseThrow();
        assertEquals(passwordBefore, current.getPassword(), "拒绝后库中哈希必须原样保留");
        assertEquals(0L, current.getTokenVersion(), "拒绝后不得吊销已有会话");
    }

    private static String bodyOf(ResponseEntity<Map<String, Object>> resp) {
        return String.valueOf(resp.getBody());
    }
}
