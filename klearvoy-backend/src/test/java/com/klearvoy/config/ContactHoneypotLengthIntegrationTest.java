package com.klearvoy.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.klearvoy.entity.Contact;
import com.klearvoy.repository.ContactRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import java.util.LinkedHashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 蜜罐 {@code website} 不能先被 {@code @Size} 打成 400。
 *
 * <p>非空且不超过 200 时服务层静默丢弃并回 201 受理体。一旦超过 200，Bean Validation
 * 会先失败，{@code GlobalExceptionHandler} 把字段名 {@code website} 放进 {@code data}，
 * 机器人和正常受理就能被区分开。超长仍应走蜜罐：201、同一份成功体、不落库。
 * {@code name}/{@code email}/{@code message} 的长度上限保留。
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_contact_honeypot;MODE=MySQL;DB_CLOSE_DELAY=-1",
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
class ContactHoneypotLengthIntegrationTest {

    private static final ObjectMapper JSON = new ObjectMapper();

    private static final String ACCEPTANCE = "联系表单提交成功";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ContactRepository contactRepository;

    @Test
    @DisplayName("website 长度 201、其余字段合法 → 201 受理同形体，不落库，响应里没有 id")
    void websiteOver200_isAcceptedWithoutPersisting() throws Exception {
        String email = "long-website@example.invalid";
        String website = "w".repeat(201);

        postContact(email, "想了解报价", website, "203.0.113.11")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value(ACCEPTANCE))
                .andExpect(jsonPath("$.data.name").value("张三"))
                .andExpect(jsonPath("$.data.email").value(email))
                .andExpect(jsonPath("$.data.message").value("想了解报价"))
                .andExpect(jsonPath("$.data.status").value("PENDING"))
                .andExpect(jsonPath("$.data.id").doesNotExist());

        assertFalse(stored(email), "超长蜜罐必须丢弃，不能插入新行");
    }

    @Test
    @DisplayName("website 为空、其余字段合法 → 201 且落库")
    void emptyWebsite_isPersisted() throws Exception {
        String email = "empty-website@example.invalid";

        postContact(email, "想了解报价", "", "203.0.113.12")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value(ACCEPTANCE))
                .andExpect(jsonPath("$.data.email").value(email))
                .andExpect(jsonPath("$.data.status").value("PENDING"))
                .andExpect(jsonPath("$.data.id").doesNotExist());

        assertTrue(stored(email), "空蜜罐是正常访客，必须落库");
    }

    @Test
    @DisplayName("message 超过 5000 → 仍是 400，且不落库")
    void messageOver5000_stillRejected() throws Exception {
        String email = "long-message@example.invalid";

        postContact(email, "留".repeat(5001), "", "203.0.113.13")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.data.message").value("留言不能超过 5000 字"));

        assertFalse(stored(email), "留言超长必须在校验层被拒绝");
    }

    private ResultActions postContact(String email, String message, String website, String clientIp) throws Exception {
        Map<String, String> body = new LinkedHashMap<>();
        body.put("name", "张三");
        body.put("email", email);
        body.put("message", message);
        body.put("website", website);
        return mockMvc.perform(post("/api/contacts")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-Real-IP", clientIp)
                .content(JSON.writeValueAsString(body)));
    }

    private boolean stored(String email) {
        return contactRepository.findAll().stream().map(Contact::getEmail).anyMatch(email::equals);
    }
}
