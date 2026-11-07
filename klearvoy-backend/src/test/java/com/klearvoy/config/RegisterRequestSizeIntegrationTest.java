package com.klearvoy.config;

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
import org.springframework.test.context.TestPropertySource;

import java.util.HashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 注册体上未加长度约束的字符串会穿过 Bean Validation，进到 bcrypt 或 users 列。
 * 超长必须在那之前变成 400 {@code VALIDATION_ERROR}，并且不落用户。
 */
@AutoConfigureTestRestTemplate
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_regsize;MODE=MySQL;DB_CLOSE_DELAY=-1",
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
class RegisterRequestSizeIntegrationTest {

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private UserRepository userRepository;

    @Test
    @DisplayName("注册：邮箱超长 → 400 VALIDATION_ERROR，不建用户")
    void register_emailTooLong_is400() {
        assertOversizeRejected("email", emailOfLength(256), "EMAIL_TOO_LONG", "10.8.0.1");
    }

    @Test
    @DisplayName("注册：姓名超长 → 400 VALIDATION_ERROR，不建用户")
    void register_nameTooLong_is400() {
        assertOversizeRejected("name", "名".repeat(101), "NAME_TOO_LONG", "10.8.0.2");
    }

    @Test
    @DisplayName("注册：密码 73 位 → 400 VALIDATION_ERROR，不建用户")
    void register_password73Chars_is400() {
        assertOversizeRejected("password", "p".repeat(73), "PASSWORD_TOO_LONG", "10.8.0.3");
    }

    @Test
    @DisplayName("注册：电话、公司、国家、职位、渠道超列长 → 400，不建用户")
    void register_optionalFieldsTooLong_is400() {
        assertOversizeRejected("phone", "1".repeat(21), "PHONE_TOO_LONG", "10.8.0.4");
        assertOversizeRejected("company", "c".repeat(256), "COMPANY_TOO_LONG", "10.8.0.5");
        assertOversizeRejected("country", "国".repeat(101), "COUNTRY_TOO_LONG", "10.8.0.6");
        assertOversizeRejected("position", "p".repeat(101), "POSITION_TOO_LONG", "10.8.0.7");
        assertOversizeRejected("source", "s".repeat(101), "SOURCE_TOO_LONG", "10.8.0.8");
    }

    private void assertOversizeRejected(String field, String value, String code, String ip) {
        Map<String, String> body = validBody(ip);
        body.put(field, value);
        String lookupEmail = body.get("email");
        ResponseEntity<Map<String, Object>> resp = register(body, ip);

        assertEquals(HttpStatus.BAD_REQUEST, resp.getStatusCode(), bodyOf(resp));
        assertEquals("VALIDATION_ERROR", resp.getBody().get("message"), bodyOf(resp));
        assertEquals(code, fieldError(resp, field), bodyOf(resp));
        assertFalse(String.valueOf(resp.getBody()).contains("INTERNAL_ERROR"));
        assertTrue(userRepository.findByEmail(lookupEmail).isEmpty(),
                field + " 超长被拒后不得留下用户");
    }

    private static Map<String, String> validBody(String ip) {
        Map<String, String> body = new HashMap<>();
        body.put("email", "buyer-" + ip.replace('.', '-') + "@example.com");
        body.put("password", "p".repeat(12));
        body.put("name", "Buyer");
        return body;
    }

    /** 与 DTO 测试同一构造：本地部分 64，域名按短标签拼接，才能过 {@code @Email}。 */
    private static String emailOfLength(int length) {
        String local = "a".repeat(64);
        int domainLen = length - local.length() - 1;
        StringBuilder domain = new StringBuilder();
        while (domain.length() < domainLen) {
            int room = domainLen - domain.length();
            if (!domain.isEmpty()) {
                domain.append('.');
                room--;
            }
            domain.append("b".repeat(Math.min(10, room)));
        }
        return local + "@" + domain;
    }

    private ResponseEntity<Map<String, Object>> register(Map<String, String> body, String ip) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.set("X-Real-IP", ip);
        return rest.exchange("/api/auth/register", HttpMethod.POST, new HttpEntity<>(body, headers),
                new ParameterizedTypeReference<>() {});
    }

    @SuppressWarnings("unchecked")
    private String fieldError(ResponseEntity<Map<String, Object>> resp, String field) {
        Object data = resp.getBody().get("data");
        assertTrue(data instanceof Map, "校验错误的 data 应是字段映射：" + bodyOf(resp));
        return (String) ((Map<String, Object>) data).get(field);
    }

    private static String bodyOf(ResponseEntity<?> resp) {
        return String.valueOf(resp.getBody());
    }
}
