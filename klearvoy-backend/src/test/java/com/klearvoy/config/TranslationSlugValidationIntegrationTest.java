package com.klearvoy.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 译文与 slug 的 Bean Validation 必须走 HTTP，而不只是 {@code Validator.validate}。
 *
 * <p>直接调 Validator 只能证明注解写在 DTO 上。两条缝都不会被它抓住：
 * <ul>
 *   <li>控制器方法没写 {@code @Valid}——更新系列 / 材质 / 类目时，超长 slug 或译文
 *       进不到校验，服务先按 id 查找，不存在的 id 返回 <b>404</b>，存在则写进超长列；</li>
 *   <li>控制器有 {@code @Valid}，但 map / list 上没有级联 {@code @Valid}——产品创建的
 *       译文名称、变体编码约束不执行，请求会继续进服务（这里系列不存在，于是 <b>404</b>）。</li>
 * </ul>
 *
 * <p>修之前这些用例是 404（或落库失败的 400/500），不是 {@code VALIDATION_ERROR}。
 * 断言机器码而不是仅仅断言 400，就是为了把「服务层业务拒绝」和「Bean Validation 真的跑了」分开。
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_reqvalid;MODE=MySQL;DB_CLOSE_DELAY=-1",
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
class TranslationSlugValidationIntegrationTest {

    private static final ObjectMapper JSON = new ObjectMapper();

    @Autowired
    private MockMvc mockMvc;

    @Test
    @DisplayName("产品创建：译文名称 201 字 → 400 VALIDATION_ERROR，而不是系列不存在的 404")
    void productCreate_overlongTranslationName_isValidationError() throws Exception {
        Map<String, Object> body = productBody("名".repeat(201));
        mockMvc.perform(post("/api/products")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(body)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.data['translations[zh].name']").exists());
    }

    @Test
    @DisplayName("产品创建：译文名称恰好 200 字不被这条规则拒绝（系列不存在 → 404）")
    void productCreate_translationNameAtLimit_isNotAValidationError() throws Exception {
        Map<String, Object> body = productBody("名".repeat(200));
        mockMvc.perform(post("/api/products")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(body)))
                .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("产品创建：变体编码 81 字 → 400 VALIDATION_ERROR（列表缺 @Valid 时会漏到服务层）")
    void productCreate_overlongVariantCode_isValidationError() throws Exception {
        Map<String, Object> body = productBody("拉手");
        Map<String, Object> variant = new LinkedHashMap<>();
        variant.put("variantCode", "v".repeat(81));
        body.put("variants", List.of(variant));

        mockMvc.perform(post("/api/products")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(body)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.data['variants[0].variantCode']").exists());
    }

    @Test
    @DisplayName("系列更新：不存在的 id + 101 字 slug → 400，不是 404（证明控制器 @Valid 先于查库）")
    void seriesUpdate_overlongSlug_isValidationErrorBeforeLookup() throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("slug", "a".repeat(101));
        body.put("version", 0);

        mockMvc.perform(put("/api/series/999999")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(body)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.data.slug").exists());
    }

    @Test
    @DisplayName("系列创建：中文 slug → VALIDATION_ERROR（格式注解），不是服务层自由文本 400")
    void seriesCreate_illegalSlug_isValidationError() throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("slug", "1条形");
        body.put("translations", Map.of("zh", Map.of("name", "条形")));

        mockMvc.perform(post("/api/series")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(body)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.data.slug").exists());
    }

    @Test
    @DisplayName("系列创建：首尾空白与大写仍可创建，落库为归一化后的小写 slug")
    void seriesCreate_normalizableSlug_created() throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("slug", "  Knob-Handle  ");
        body.put("translations", Map.of("zh", Map.of("name", "旋钮")));

        mockMvc.perform(post("/api/series")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(body)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.slug").value("knob-handle"));
    }

    @Test
    @DisplayName("系列创建：译文名称 101 字 → VALIDATION_ERROR（map 缺 @Valid 时会写进 varchar(100)）")
    void seriesCreate_overlongTranslationName_isValidationError() throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("slug", "overlong-name");
        body.put("translations", Map.of("zh", Map.of("name", "名".repeat(101))));

        mockMvc.perform(post("/api/series")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(body)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.data['translations[zh].name']").exists());
    }

    @ParameterizedTest(name = "更新缺 @Valid 时超长译文应 400 而不是 404：{0}")
    @ValueSource(strings = {
            "/api/materials/999999",
            "/api/installation-methods/999999"
    })
    void dictUpdate_overlongTranslation_isValidationErrorBeforeLookup(String path) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("version", 0);
        body.put("translations", Map.of("zh", Map.of("name", "名".repeat(101))));

        mockMvc.perform(put(path)
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(body)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.data['translations[zh].name']").exists());
    }

    @ParameterizedTest(name = "类目/风格/表面处理更新缺 @Valid 时超长译文应 400 而不是 404：{0}")
    @ValueSource(strings = {
            "/api/product-categories/999999",
            "/api/product-styles/999999",
            "/api/surface-finishes/999999"
    })
    void taxonomyUpdate_overlongTranslation_isValidationErrorBeforeLookup(String path) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("version", 0);
        body.put("translations", Map.of("zh", Map.of("name", "名".repeat(101))));

        mockMvc.perform(put(path)
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(body)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.data['translations[zh].name']").exists());
    }

    @Test
    @DisplayName("类目创建：译文名称 101 字 → VALIDATION_ERROR（创建端已有 @Valid，缺的是级联）")
    void categoryCreate_overlongTranslationName_isValidationError() throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("code", "val-cat");
        body.put("translations", Map.of("zh", Map.of("name", "名".repeat(101))));

        mockMvc.perform(post("/api/product-categories")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(body)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.data['translations[zh].name']").exists());
    }

    @Test
    @DisplayName("新闻创建：译文标题 201 字仍是 VALIDATION_ERROR（这条级联本来就有，防止被拆掉）")
    void newsCreate_overlongTitle_stillValidationError() throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("translations", Map.of("zh", Map.of("title", "题".repeat(201))));

        mockMvc.perform(post("/api/admin/news")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(body)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.data['translations[zh].title']").exists());
    }

    @Test
    @DisplayName("案例创建：译文标题 201 字仍是 VALIDATION_ERROR")
    void caseCreate_overlongTitle_stillValidationError() throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("translations", Map.of("zh", Map.of("title", "题".repeat(201))));

        mockMvc.perform(post("/api/admin/cases")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(body)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.data['translations[zh].title']").exists());
    }

    private static Map<String, Object> productBody(String zhName) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("companyCode", "VAL-PROD-" + zhName.length());
        body.put("installationMethod", "screw");
        body.put("material", "zinc");
        body.put("seriesId", 999999);
        body.put("creator", "tester");
        Map<String, Object> translations = new LinkedHashMap<>();
        translations.put("zh", Map.of("name", zhName));
        translations.put("en", Map.of("name", "Handle"));
        body.put("translations", translations);
        // 创建路径要求至少 1 个变体（见 ProductService#validateVariantsForCreate）；
        // 这些用例要验证的是译文/变体编码的注解校验，故补一个合法变体，
        // 让"上限内"的请求能走到"系列不存在"的 404。
        body.put("variants", List.of(Map.of("sizeText", "1200mm")));
        return body;
    }

    private static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.UserRequestPostProcessor admin() {
        return user("admin@example.invalid").roles("ADMIN");
    }
}
