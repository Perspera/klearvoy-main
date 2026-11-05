package com.klearvoy.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 正文、备注、图片列表、发布状态的 Bean Validation 必须走 HTTP，返回 400 {@code VALIDATION_ERROR}。
 *
 * <p>只调 {@code Validator.validate} 证明不了控制器上的 {@code @Valid} 还在。
 * 超长或非法值若漏过注解，产品会因系列不存在变成 404，新闻/案例则会 201 把脏数据写进去。
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_fieldvalid;MODE=MySQL;DB_CLOSE_DELAY=-1",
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
class ContentFieldValidationIntegrationTest {

    /** 与 {@code ContentLimits.TEXT} 相同：65535 / 4。测试里写死，改上限时这里必须一起改。 */
    private static final int TEXT_MAX = 16_383;

    private static final ObjectMapper JSON = new ObjectMapper();

    @Autowired
    private MockMvc mockMvc;

    @Test
    @DisplayName("产品创建：描述超长 → 400，不是系列不存在的 404")
    void productCreate_overlongDescription_isValidationError() throws Exception {
        Map<String, Object> body = productBody("拉手");
        body.put("translations", translations("拉手", "描".repeat(TEXT_MAX + 1)));

        mockMvc.perform(post("/api/products")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(body)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.data['translations[zh].description']").exists());
    }

    @Test
    @DisplayName("产品创建：描述在上限内、状态为测试中 → 不是校验错误（系列不存在 → 404）")
    void productCreate_descriptionAtLimit_andLegalStatus_isNotValidationError() throws Exception {
        Map<String, Object> body = productBody("拉手");
        body.put("translations", translations("拉手", "描".repeat(TEXT_MAX)));
        body.put("status", "测试中");
        body.put("remark", "样品");
        body.put("imagePaths", List.of("images/products/a.jpg"));

        mockMvc.perform(post("/api/products")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(body)))
                .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("产品创建：状态停用 → 400")
    void productCreate_illegalStatus_isValidationError() throws Exception {
        Map<String, Object> body = productBody("拉手");
        body.put("status", "停用");

        mockMvc.perform(post("/api/products")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(body)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.data.status").exists());
    }

    @Test
    @DisplayName("产品更新：备注超长 → 400，不是产品不存在的 404")
    void productUpdate_overlongRemark_isValidationError() throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("remark", "备".repeat(TEXT_MAX + 1));

        mockMvc.perform(put("/api/products/999999")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(body)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.data.remark").exists());
    }

    @Test
    @DisplayName("产品更新：状态停产 → 不是校验错误（产品不存在 → 404）")
    void productUpdate_legalStatus_isNotValidationError() throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("status", "停产");

        mockMvc.perform(put("/api/products/999999")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(body)))
                .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("产品创建：单张图片路径 501 字 → 400")
    void productCreate_overlongImagePathElement_isValidationError() throws Exception {
        Map<String, Object> body = productBody("拉手");
        body.put("imagePaths", List.of("p".repeat(501)));

        mockMvc.perform(post("/api/products")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(body)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.data['imagePaths[0]']").exists());
    }

    @Test
    @DisplayName("产品创建：11 张图 → 400；10 张合法路径不是这条校验错误")
    void productCreate_tooManyImages_isValidationError() throws Exception {
        List<String> tooMany = new ArrayList<>();
        for (int i = 0; i < 11; i++) {
            tooMany.add("images/products/" + i + ".jpg");
        }
        Map<String, Object> over = productBody("拉手");
        over.put("imagePaths", tooMany);

        mockMvc.perform(post("/api/products")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(over)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.data.imagePaths").exists());

        Map<String, Object> ok = productBody("拉手二");
        ok.put("companyCode", "VAL-IMG-10");
        ok.put("imagePaths", tooMany.subList(0, 10));
        mockMvc.perform(post("/api/products")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(ok)))
                .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("新闻创建：正文超长 → 400；上限内且 DRAFT → 201")
    void newsCreate_contentBounds_andDraftStatus() throws Exception {
        Map<String, Object> over = new LinkedHashMap<>();
        over.put("category", "company");
        over.put("translations", Map.of("zh", Map.of(
                "title", "标题",
                "content", "正".repeat(TEXT_MAX + 1))));

        mockMvc.perform(post("/api/admin/news")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(over)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.data['translations[zh].content']").exists());

        Map<String, Object> ok = new LinkedHashMap<>();
        ok.put("category", "company");
        ok.put("status", "DRAFT");
        ok.put("translations", Map.of("zh", Map.of("title", "上限内新闻", "content", "正文")));
        mockMvc.perform(post("/api/admin/news")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(ok)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("DRAFT"));
    }

    @Test
    @DisplayName("新闻更新：非法状态 → 400，不是新闻不存在的 404")
    void newsUpdate_illegalStatus_isValidationError() throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("status", "HIDDEN");

        mockMvc.perform(put("/api/admin/news/999999")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(body)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.data.status").exists());
    }

    @Test
    @DisplayName("案例创建：PUBLISHED 可创建；ARCHIVED → 400")
    void caseCreate_statusAllowlist() throws Exception {
        Map<String, Object> ok = new LinkedHashMap<>();
        ok.put("sector", "office");
        ok.put("status", "PUBLISHED");
        ok.put("translations", Map.of("zh", Map.of("title", "总部大楼", "description", "描述")));
        mockMvc.perform(post("/api/admin/cases")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(ok)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("PUBLISHED"));

        Map<String, Object> bad = new LinkedHashMap<>();
        bad.put("sector", "office");
        bad.put("status", "ARCHIVED");
        bad.put("translations", Map.of("zh", Map.of("title", "非法状态")));
        mockMvc.perform(post("/api/admin/cases")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(bad)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.data.status").exists());
    }

    @Test
    @DisplayName("产品图只接受本桶产品前缀：外链与其它前缀 400，本桶 URL 与相对键不是校验错误")
    void productImages_onlyOwnBucketProductPrefix() throws Exception {
        Map<String, Object> foreign = productBody("外链图");
        foreign.put("imagePaths", List.of("https://evil.example/images/products/a.jpg"));
        mockMvc.perform(post("/api/products")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(foreign)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.data['imagePaths[0]']").value("图片地址只允许本桶产品目录下的对象"));

        Map<String, Object> video = productBody("视频当图");
        video.put("companyCode", "VAL-IMG-VIDEO");
        video.put("imagePath", "https://test-bucket.oss-cn-guangzhou.aliyuncs.com/videos/products/a.mp4");
        mockMvc.perform(post("/api/products")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(video)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.data.imagePath").exists());

        Map<String, Object> relativeBad = productBody("相对键别的前缀");
        relativeBad.put("companyCode", "VAL-IMG-DOC");
        relativeBad.put("imagePaths", List.of("files/document/a.pdf", "videos/products/a.mp4"));
        mockMvc.perform(post("/api/products")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(relativeBad)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.data['imagePaths[0]']").exists())
                .andExpect(jsonPath("$.data['imagePaths[1]']").exists());

        Map<String, Object> own = productBody("本桶图");
        own.put("companyCode", "VAL-IMG-OWN");
        own.put("imagePaths", List.of(
                "https://test-bucket.oss-cn-guangzhou.aliyuncs.com/images/products/a.jpg?x-oss-process=image/resize,w_100",
                "images/products/b.jpg"));
        mockMvc.perform(post("/api/products")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(own)))
                .andExpect(status().isNotFound());

        Map<String, Object> updateBad = new LinkedHashMap<>();
        updateBad.put("imagePaths", List.of("images/products/../videos/products/a.mp4"));
        mockMvc.perform(put("/api/products/999999")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(updateBad)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.data['imagePaths[0]']").exists());
    }

    @Test
    @DisplayName("新闻与案例封面用同一条本桶产品前缀校验")
    void newsAndCaseImage_sameProductPrefixRule() throws Exception {
        Map<String, Object> newsBad = new LinkedHashMap<>();
        newsBad.put("translations", Map.of("zh", Map.of("title", "外链封面")));
        newsBad.put("image", "https://cdn.example/cover.jpg");
        mockMvc.perform(post("/api/admin/news")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(newsBad)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.data.image").value("图片地址只允许本桶产品目录下的对象"));

        Map<String, Object> newsOk = new LinkedHashMap<>();
        newsOk.put("category", "company");
        newsOk.put("status", "DRAFT");
        newsOk.put("translations", Map.of("zh", Map.of("title", "本桶封面")));
        newsOk.put("image", "https://test-bucket.oss-cn-guangzhou.aliyuncs.com/images/products/news.jpg");
        mockMvc.perform(post("/api/admin/news")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(newsOk)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.image")
                        .value("https://test-bucket.oss-cn-guangzhou.aliyuncs.com/images/products/news.jpg"));

        Map<String, Object> newsBlank = new LinkedHashMap<>();
        newsBlank.put("category", "company");
        newsBlank.put("status", "DRAFT");
        newsBlank.put("translations", Map.of("zh", Map.of("title", "无封面")));
        newsBlank.put("image", "");
        mockMvc.perform(post("/api/admin/news")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(newsBlank)))
                .andExpect(status().isCreated());

        Map<String, Object> caseBad = new LinkedHashMap<>();
        caseBad.put("translations", Map.of("zh", Map.of("title", "文档当封面")));
        caseBad.put("image", "files/document/a.pdf");
        mockMvc.perform(post("/api/admin/cases")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(caseBad)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.data.image").exists());

        Map<String, Object> caseOk = new LinkedHashMap<>();
        caseOk.put("sector", "office");
        caseOk.put("status", "DRAFT");
        caseOk.put("translations", Map.of("zh", Map.of("title", "相对键封面")));
        caseOk.put("image", "images/products/case.jpg");
        mockMvc.perform(post("/api/admin/cases")
                        .with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(JSON.writeValueAsString(caseOk)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.image").value("images/products/case.jpg"));
    }

    private static Map<String, Object> productBody(String zhName) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("companyCode", "VAL-" + Integer.toHexString(zhName.hashCode()));
        body.put("installationMethod", "screw");
        body.put("material", "zinc");
        body.put("seriesId", 999999);
        body.put("creator", "tester");
        body.put("translations", translations(zhName, null));
        // 创建路径要求至少 1 个变体（见 ProductService#validateVariantsForCreate）；
        // 这些用例要验证的是其它字段的上限，故补一个合法变体，让请求能走到"系列不存在"的 404。
        body.put("variants", List.of(Map.of("sizeText", "1200mm")));
        return body;
    }

    private static Map<String, Object> translations(String zhName, String zhDescription) {
        Map<String, Object> zh = new LinkedHashMap<>();
        zh.put("name", zhName);
        if (zhDescription != null) {
            zh.put("description", zhDescription);
        }
        Map<String, Object> translations = new LinkedHashMap<>();
        translations.put("zh", zh);
        translations.put("en", Map.of("name", "Handle"));
        return translations;
    }

    private static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.UserRequestPostProcessor admin() {
        return user("admin@example.invalid").roles("ADMIN");
    }
}
