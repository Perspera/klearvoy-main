package com.klearvoy.config;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.entity.Product;
import com.klearvoy.entity.ProductTranslation;
import com.klearvoy.entity.Series;
import com.klearvoy.entity.SeriesTranslation;
import com.klearvoy.repository.ProductRepository;
import com.klearvoy.repository.ProductTranslationRepository;
import com.klearvoy.repository.SeriesRepository;
import com.klearvoy.repository.SeriesTranslationRepository;
import com.klearvoy.repository.UserRepository;
import com.klearvoy.translation.MockTranslationProvider;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

import static com.klearvoy.config.AuthTestSupport.ADMIN_EMAIL;
import static com.klearvoy.config.AuthTestSupport.bearer;
import static com.klearvoy.config.AuthTestSupport.createUser;
import static com.klearvoy.config.AuthTestSupport.token;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 机翻**全链路**集成测试（真实容器 + {@code provider=mock}）。
 *
 * <p><b>目的</b>：用户暂无 API key，本批要求"接口 + 校对流程"能端到端跑通——于是用显式的
 * {@code translation.provider=mock} 打通：生成 → 落 draft → 校对 → 再生成时跳过已校对。
 * 这条链路**完全不联网**（mock provider 不发起任何 HTTP），是"无 key 也能验收"的关键证据。
 *
 * <p><b>同时守住两条红线</b>：① mock 产出带不可混淆的 {@code [MOCK]} 标记；② 机翻**绝不覆盖**
 * 已校对语言（re-generate 时它进 {@code skippedReviewed}）。
 */
@AutoConfigureTestRestTemplate
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_mt;MODE=MySQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.flyway.enabled=false",
        "spring.sql.init.mode=never",
        "aliyun.oss.bucket-name=test-bucket",
        "aliyun.oss.access-key-id=test-key",
        "aliyun.oss.access-key-secret=test-secret",
        // 关键：显式选择 mock provider（绝不作为默认）；enabled=true 但 mock 不需要 key。
        "translation.enabled=true",
        "translation.provider=mock"
})
class TranslationGenerationIntegrationTest {

    private static final String PRODUCT_CODE = "MT-IT-001";
    private static final String SERIES_SLUG = "mt-it-series";
    private static final String ZH_NAME = "机翻联调产品";
    private static final String EN_NAME = "MT Integration Product";

    /** 8 个非源（zh）语言中，en 已校对 → 会被跳过；其余 8 个是生成目标。 */
    private static final List<String> EXPECTED_GENERATED =
            List.of("ru", "es", "pt", "ar", "he", "pl", "sr", "uk");

    @Autowired private TestRestTemplate rest;
    @Autowired private UserRepository userRepository;
    @Autowired private SeriesRepository seriesRepository;
    @Autowired private SeriesTranslationRepository seriesTranslationRepository;
    @Autowired private ProductRepository productRepository;
    @Autowired private ProductTranslationRepository productTranslationRepository;

    private String adminToken;
    private Long productId;

    /**
     * 幂等种数据 + 每次重置产品译文为"zh/en 已校对"的干净状态（生成会写入新行、校对会改状态，
     * 不重置的话同一个 Spring 上下文复用时会互相干扰）。
     */
    @BeforeEach
    void seed() {
        createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);
        adminToken = token(ADMIN_EMAIL, "ADMIN", 0L, Duration.ofHours(1));

        Series series = seriesRepository.findAll().stream()
                .filter(s -> SERIES_SLUG.equals(s.getSlug()))
                .findFirst()
                .orElseGet(() -> {
                    Series s = new Series();
                    s.setSlug(SERIES_SLUG);
                    s.setVersion(0L);
                    return seriesRepository.save(s);
                });
        ensureSeriesTranslation(series.getId(), "zh", "机翻联调系列");
        ensureSeriesTranslation(series.getId(), "en", "MT Series");

        Product product = productRepository.findByCompanyCode(PRODUCT_CODE).orElseGet(() -> {
            Product p = new Product();
            p.setCompanyCode(PRODUCT_CODE);
            p.setInstallationMethod("screw");
            p.setMaterial("steel");
            p.setSeries(series);
            p.setSubtype("");
            p.setStatus("正常");
            p.setCreator("mt-it");
            p.setVersion(0L);
            p.setCreatedAt(LocalDateTime.now());
            p.setUpdatedAt(LocalDateTime.now());
            return productRepository.save(p);
        });
        productId = product.getId();

        // 重置：删掉全部译文，重新只留 zh + en（均 reviewed）。
        // 用 deleteAll(findByProductId(...)) 而不是派生删除 deleteByProductId：
        // 后者需要在事务内执行，而测试方法**不能**加 @Transactional——否则 @BeforeEach 的种子
        // 处于未提交事务里，真实容器（另一个连接）读不到，整个集成测试就假绿了。
        productTranslationRepository.deleteAll(productTranslationRepository.findByProductId(productId));
        saveProductTranslation("zh", ZH_NAME, ReviewStatus.REVIEWED);
        saveProductTranslation("en", EN_NAME, ReviewStatus.REVIEWED);
    }

    private void ensureSeriesTranslation(Long seriesId, String lang, String name) {
        boolean exists = seriesTranslationRepository.findBySeriesId(seriesId).stream()
                .anyMatch(t -> lang.equals(t.getLang()));
        if (exists) {
            return;
        }
        SeriesTranslation t = new SeriesTranslation();
        t.setSeries(seriesRepository.getReferenceById(seriesId));
        t.setLang(lang);
        t.setName(name);
        t.setReviewStatus(ReviewStatus.REVIEWED);
        seriesTranslationRepository.save(t);
    }

    private void saveProductTranslation(String lang, String name, ReviewStatus status) {
        ProductTranslation t = new ProductTranslation();
        t.setProduct(productRepository.getReferenceById(productId));
        t.setLang(lang);
        t.setName(name);
        t.setReviewStatus(status);
        productTranslationRepository.save(t);
    }

    private ResponseEntity<Map<String, Object>> generate(boolean force) {
        String url = "/api/admin/translations/product/" + productId + "/generate?force=" + force;
        return rest.exchange(url, HttpMethod.POST,
                new HttpEntity<>(bearer(adminToken)), new ParameterizedTypeReference<>() {});
    }

    private ResponseEntity<Map<String, Object>> review(String lang, boolean approved) {
        String url = "/api/admin/translations/product/" + productId + "/" + lang + "/review";
        return rest.exchange(url, HttpMethod.POST,
                new HttpEntity<>(Map.of("approved", approved), bearer(adminToken)),
                new ParameterizedTypeReference<>() {});
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> data(ResponseEntity<Map<String, Object>> resp) {
        return (Map<String, Object>) resp.getBody().get("data");
    }

    @Test
    @DisplayName("生成：8 个缺失语言落 draft，产出带 [MOCK] 标记；已校对的 en 进 skippedReviewed")
    void generateFillsMissingLanguagesWithMockMarker() {
        ResponseEntity<Map<String, Object>> resp = generate(false);

        assertEquals(HttpStatus.OK, resp.getStatusCode());
        Map<String, Object> data = data(resp);

        @SuppressWarnings("unchecked")
        Map<String, Object> generated = (Map<String, Object>) data.get("generated");
        assertEquals(8, generated.size(), "除源 zh 与已校对 en 外的 8 种语言都应生成");
        assertTrue(generated.keySet().containsAll(EXPECTED_GENERATED));

        @SuppressWarnings("unchecked")
        Map<String, Object> ru = (Map<String, Object>) generated.get("ru");
        assertTrue(String.valueOf(ru.get("name")).startsWith(MockTranslationProvider.MARKER),
                "mock 产出必须带不可混淆的标记，否则运营会把假译文标成已校对上线：" + ru);

        @SuppressWarnings("unchecked")
        List<String> skipped = (List<String>) data.get("skippedReviewed");
        assertTrue(skipped.contains("en"), "已校对的 en 应被跳过而非覆盖：" + skipped);

        // 落库校验：8 行新 draft。
        Map<String, ProductTranslation> rows = new java.util.LinkedHashMap<>();
        for (ProductTranslation t : productTranslationRepository.findByProductId(productId)) {
            rows.put(t.getLang(), t);
        }
        for (String lang : EXPECTED_GENERATED) {
            ProductTranslation row = rows.get(lang);
            assertNotNull(row, "应已落库 " + lang);
            assertEquals(ReviewStatus.DRAFT, row.getReviewStatus(), lang + " 应是 draft（待校对）");
            assertTrue(row.getName().startsWith(MockTranslationProvider.MARKER));
        }
        assertEquals(ReviewStatus.REVIEWED, rows.get("en").getReviewStatus(),
                "已校对的 en 不得被机翻改成 draft");
    }

    @Test
    @DisplayName("校对流转：review(approved=true) → reviewed；再生成时该语言进 skippedReviewed")
    void reviewThenRegenerateSkipsReviewed() {
        generate(false);

        // 校对 ru
        ResponseEntity<Map<String, Object>> reviewed = review("ru", true);
        assertEquals(HttpStatus.OK, reviewed.getStatusCode());
        Map<String, Object> data = data(reviewed);
        @SuppressWarnings("unchecked")
        Map<String, Object> translations = (Map<String, Object>) data.get("translations");
        @SuppressWarnings("unchecked")
        Map<String, Object> ru = (Map<String, Object>) translations.get("ru");
        assertEquals("reviewed", ru.get("reviewStatus"), "校对后该语言应为 reviewed");

        // 再生成：ru 已被 reviewed → 进 skippedReviewed，不再被覆盖
        Map<String, Object> regen = data(generate(false));
        @SuppressWarnings("unchecked")
        List<String> skipped = (List<String>) regen.get("skippedReviewed");
        assertTrue(skipped.contains("ru"), "已校对语言应被跳过：" + skipped);
        @SuppressWarnings("unchecked")
        Map<String, Object> generated = (Map<String, Object>) regen.get("generated");
        assertFalse(generated.containsKey("ru"), "已校对语言不得被重新生成覆盖");
    }

    @Test
    @DisplayName("撤销校对：review(approved=false) → 回到 draft（可撤销、可审计）")
    void unapproveGoesBackToDraft() {
        generate(false);
        review("ru", true);
        ResponseEntity<Map<String, Object>> resp = review("ru", false);

        assertEquals(HttpStatus.OK, resp.getStatusCode());
        Map<String, Object> data = data(resp);
        @SuppressWarnings("unchecked")
        Map<String, Object> translations = (Map<String, Object>) data.get("translations");
        @SuppressWarnings("unchecked")
        Map<String, Object> ru = (Map<String, Object>) translations.get("ru");
        assertEquals("draft", ru.get("reviewStatus"), "撤销校对后应回到 draft");
    }

    @Test
    @DisplayName("校对缺 approved 参数 → 400（不静默当成通过）")
    void reviewWithoutApprovedIs400() {
        String url = "/api/admin/translations/product/" + productId + "/ru/review";
        ResponseEntity<Map<String, Object>> resp = rest.exchange(url, HttpMethod.POST,
                new HttpEntity<>(Map.of(), bearer(adminToken)), new ParameterizedTypeReference<>() {});

        assertEquals(HttpStatus.BAD_REQUEST, resp.getStatusCode());
    }
}
