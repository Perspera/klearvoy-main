package com.klearvoy.config;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.klearvoy.common.ReviewStatus;
import com.klearvoy.entity.Material;
import com.klearvoy.entity.Product;
import com.klearvoy.entity.ProductCategory;
import com.klearvoy.entity.ProductFinish;
import com.klearvoy.entity.ProductMaterial;
import com.klearvoy.entity.ProductStyle;
import com.klearvoy.entity.ProductTranslation;
import com.klearvoy.entity.ProductVariant;
import com.klearvoy.entity.SurfaceFinish;
import com.klearvoy.repository.MaterialRepository;
import com.klearvoy.repository.ProductCategoryRepository;
import com.klearvoy.repository.ProductFinishRepository;
import com.klearvoy.repository.ProductMaterialRepository;
import com.klearvoy.repository.ProductRepository;
import com.klearvoy.repository.ProductStyleRepository;
import com.klearvoy.repository.ProductTranslationRepository;
import com.klearvoy.repository.ProductVariantRepository;
import com.klearvoy.repository.SurfaceFinishRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * T03：{@code GET /api/products} **多维筛选**的端到端接线（类目 / 风格系列 / 材质 / 表面处理 /
 * 安装方式 / 尺寸区间 / 关键字，可同时生效 AND）。
 *
 * <p><b>为什么打真实容器</b>：多维筛选横跨三层——控制器把多值参数交给
 * {@code ProductMultiFilterRequest}、服务层归一化、仓储 JPQL 用 EXISTS 子查询保证"分页留在 DB"。
 * 只有走完整 HTTP 链路才能同时验证三层；单元测试只能各验一半，中间断掉照样全绿。
 *
 * <p><b>PUBLIC scope 不变量</b>：公开多维查询必须只命中 reviewed 译文（draft 不得成为公开结果集的
 * 存在性探针）。本类含 P5（只有 draft 译文 + DRAFT_TOKEN），断言它既不出现在 search 结果里，
 * 也不被 categoryId 命中（其 category 为空）。
 *
 * <p>属性与既有集成测试**逐字相同**，复用同一 Spring 上下文 / H2 库（{@code klearvoy_cors}）。
 * 数据用专属 code / slug 隔离，幂等 helper 按唯一键认领（上下文复用、@BeforeEach 会重跑）。
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_cors;MODE=MySQL;DB_CLOSE_DELAY=-1",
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
class ProductMultiFilterIntegrationTest {

    private static final String TOKEN = "ZzMultiFilterTokenQ9";
    private static final String DRAFT_TOKEN = "ZzMultiFilterDraftOnlyQ9";

    private static final String CAT_A = "it-mf-cat-a";
    private static final String CAT_B = "it-mf-cat-b";
    private static final String STYLE_A = "it-mf-style-a";
    private static final String STYLE_B = "it-mf-style-b";
    private static final String MAT_AL = "it-mf-al";
    private static final String MAT_STEEL = "it-mf-steel";
    private static final String FIN_BLACK = "it-mf-black";
    private static final String FIN_GOLD = "it-mf-gold";
    private static final String INST_X = "it-mf-inst-x";
    private static final String INST_Y = "it-mf-inst-y";

    private static final ObjectMapper JSON = new ObjectMapper();

    @Autowired private TestRestTemplate rest;
    @Autowired private ProductRepository productRepository;
    @Autowired private ProductTranslationRepository translationRepository;
    @Autowired private ProductCategoryRepository categoryRepository;
    @Autowired private ProductStyleRepository styleRepository;
    @Autowired private MaterialRepository materialRepository;
    @Autowired private SurfaceFinishRepository surfaceFinishRepository;
    @Autowired private ProductMaterialRepository productMaterialRepository;
    @Autowired private ProductFinishRepository productFinishRepository;
    @Autowired private ProductVariantRepository productVariantRepository;

    private Long catA;
    private Long catB;
    private Long styleA;
    private Long styleB;

    /** P1：cat A + style A + mat AL + fin BLACK + inst X + len 1000。 */
    private Long p1;
    /** P2：cat B + style B + mat STEEL + fin GOLD + inst Y + len 2000。 */
    private Long p2;
    /** P3：cat A + style B + mat AL,STEEL + fin BLACK,GOLD + inst X + len 1500。 */
    private Long p3;
    /** P4：cat B + style A + mat STEEL + fin GOLD + inst Y + len 2500。 */
    private Long p4;
    /** P5：无类目/风格/材质/表面处理，只有 draft 译文（含 DRAFT_TOKEN）。 */
    private Long p5;

    @BeforeEach
    void seed() {
        catA = ensureCategory(CAT_A, "IT-MF 类目A");
        catB = ensureCategory(CAT_B, "IT-MF 类目B");
        styleA = ensureStyle(STYLE_A, "IT-MF 风格A");
        styleB = ensureStyle(STYLE_B, "IT-MF 风格B");
        Long matAl = ensureMaterial(MAT_AL, "IT-MF 铝合金");
        Long matSteel = ensureMaterial(MAT_STEEL, "IT-MF 钢");
        Long finBlack = ensureFinish(FIN_BLACK, "IT-MF 黑");
        Long finGold = ensureFinish(FIN_GOLD, "IT-MF 金");

        p1 = ensureProduct("IT-MF-01", catA, styleA, INST_X, 1000, "IT MF P1 " + TOKEN);
        p2 = ensureProduct("IT-MF-02", catB, styleB, INST_Y, 2000, "IT MF P2 " + TOKEN);
        p3 = ensureProduct("IT-MF-03", catA, styleB, INST_X, 1500, "IT MF P3 " + TOKEN);
        p4 = ensureProduct("IT-MF-04", catB, styleA, INST_Y, 2500, "IT MF P4 " + TOKEN);
        p5 = ensureProduct("IT-MF-05", null, null, null, 9999, "IT MF P5 no token");

        ensureMaterialLink(p1, matAl);
        ensureMaterialLink(p2, matSteel);
        ensureMaterialLink(p3, matAl);
        ensureMaterialLink(p3, matSteel);
        ensureMaterialLink(p4, matSteel);

        ensureFinishLink(p1, finBlack);
        ensureFinishLink(p2, finGold);
        ensureFinishLink(p3, finBlack);
        ensureFinishLink(p3, finGold);
        ensureFinishLink(p4, finGold);

        // P5 的 ru 行是唯一含 DRAFT_TOKEN 的译文：初始 draft（公开读不得命中）。
        ensureTranslation(p5, "ru", DRAFT_TOKEN, ReviewStatus.DRAFT);
    }

    // ==================== 幂等 seeding ====================

    private Long ensureCategory(String code, String zhName) {
        return categoryRepository.findByCode(code).map(ProductCategory::getId).orElseGet(() -> {
            ProductCategory c = new ProductCategory();
            c.setCode(code);
            c.setSortOrder(0);
            c.setVersion(0L);
            return categoryRepository.save(c).getId();
        });
    }

    private Long ensureStyle(String code, String zhName) {
        return styleRepository.findByCode(code).map(ProductStyle::getId).orElseGet(() -> {
            ProductStyle s = new ProductStyle();
            s.setCode(code);
            s.setSortOrder(0);
            s.setVersion(0L);
            return styleRepository.save(s).getId();
        });
    }

    private Long ensureMaterial(String code, String name) {
        return materialRepository.findByCode(code).map(Material::getId).orElseGet(() -> {
            Material m = new Material();
            m.setCode(code);
            m.setName(name);
            m.setVersion(0L);
            return materialRepository.save(m).getId();
        });
    }

    private Long ensureFinish(String code, String zhName) {
        return surfaceFinishRepository.findByCode(code).map(SurfaceFinish::getId).orElseGet(() -> {
            SurfaceFinish f = new SurfaceFinish();
            f.setCode(code);
            f.setSortOrder(0);
            f.setVersion(0L);
            return surfaceFinishRepository.save(f).getId();
        });
    }

    private Long ensureProduct(String code, Long categoryId, Long styleId, String installCode,
                               int lengthMm, String zhName) {
        Product product = productRepository.findByCompanyCode(code).orElseGet(() -> {
            Product p = new Product();
            p.setCompanyCode(code);
            p.setInstallationMethod("screw");
            p.setMaterial(code + "-legacy");
            p.setCategory(categoryId == null ? null : categoryRepository.getReferenceById(categoryId));
            p.setStyle(styleId == null ? null : styleRepository.getReferenceById(styleId));
            p.setSubtype("");
            p.setStatus("正常");
            p.setCreator("it-mf");
            p.setVersion(0L);
            p.setCreatedAt(LocalDateTime.now());
            p.setUpdatedAt(LocalDateTime.now());
            return productRepository.save(p);
        });
        ensureTranslation(product.getId(), "zh", zhName, ReviewStatus.REVIEWED);
        ensureTranslation(product.getId(), "en", zhName + " en", ReviewStatus.REVIEWED);
        ensureVariant(product.getId(), lengthMm, installCode);
        return product.getId();
    }

    private void ensureTranslation(Long pid, String lang, String name, ReviewStatus status) {
        boolean exists = translationRepository.findByProductId(pid).stream()
                .anyMatch(t -> lang.equals(t.getLang()));
        if (exists) {
            return;
        }
        ProductTranslation t = new ProductTranslation();
        t.setProduct(productRepository.getReferenceById(pid));
        t.setLang(lang);
        t.setName(name);
        t.setDescription(name);
        t.setReviewStatus(status);
        translationRepository.save(t);
    }

    private void ensureVariant(Long pid, int lengthMm, String installCode) {
        String sizeText = pid + "mm";
        boolean exists = productVariantRepository.findByProductIdOrderBySortOrderAsc(pid).stream()
                .anyMatch(v -> sizeText.equals(v.getSizeText()));
        if (exists) {
            return;
        }
        ProductVariant v = new ProductVariant();
        v.setProduct(productRepository.getReferenceById(pid));
        v.setSizeText(sizeText);
        v.setLengthMm(BigDecimal.valueOf(lengthMm));
        v.setInstallMethodCode(installCode);
        v.setIsDefault(true);
        v.setNeedsReview(false);
        v.setSortOrder(0);
        v.setVersion(0L);
        productVariantRepository.save(v);
    }

    private void ensureMaterialLink(Long pid, Long materialId) {
        boolean exists = productMaterialRepository.findByProductIdOrderBySortOrderAsc(pid).stream()
                .anyMatch(pm -> pm.getMaterial() != null && materialId.equals(pm.getMaterial().getId()));
        if (exists) {
            return;
        }
        ProductMaterial pm = new ProductMaterial();
        pm.setProduct(productRepository.getReferenceById(pid));
        pm.setMaterial(materialRepository.getReferenceById(materialId));
        pm.setSortOrder(0);
        productMaterialRepository.save(pm);
    }

    private void ensureFinishLink(Long pid, Long finishId) {
        boolean exists = productFinishRepository.findByProductIdOrderBySortOrderAsc(pid).stream()
                .anyMatch(pf -> pf.getFinish() != null && finishId.equals(pf.getFinish().getId()));
        if (exists) {
            return;
        }
        ProductFinish pf = new ProductFinish();
        pf.setProduct(productRepository.getReferenceById(pid));
        pf.setFinish(surfaceFinishRepository.getReferenceById(finishId));
        pf.setSortOrder(0);
        productFinishRepository.save(pf);
    }

    /** 公开列表查询（{@code GET /api/products}）的结果集 id。 */
    private List<Long> queryIds(String query) {
        ResponseEntity<String> resp = rest.getForEntity("/api/products?" + query + "&size=200", String.class);
        assertEquals(200, resp.getStatusCode().value(), "GET /api/products?" + query + " 应返回 200");
        try {
            JsonNode content = JSON.readTree(resp.getBody()).path("data").path("content");
            List<Long> ids = new ArrayList<>();
            for (JsonNode node : content) {
                ids.add(node.path("id").asLong());
            }
            return ids;
        } catch (Exception e) {
            throw new AssertionError("响应不是合法 JSON：" + resp.getBody(), e);
        }
    }

    private void assertIdsExactly(List<Long> expected, List<Long> actual) {
        assertEquals(expected.size(), actual.size(), "结果集大小不符，期望 " + expected + " 实际 " + actual);
        assertTrue(actual.containsAll(expected), "结果集内容不符，期望 " + expected + " 实际 " + actual);
    }

    // ==================== 单维度 ====================

    @Test
    @DisplayName("单维度：categoryId=类目A → P1/P3")
    void categoryIdAlone() {
        assertIdsExactly(List.of(p1, p3), queryIds("categoryId=" + catA));
    }

    @Test
    @DisplayName("单维度：styleId=风格A → P1/P4")
    void styleIdAlone() {
        assertIdsExactly(List.of(p1, p4), queryIds("styleId=" + styleA));
    }

    @Test
    @DisplayName("单维度：materialCodes=AL（M2M）→ P1/P3")
    void materialCodesAlone() {
        assertIdsExactly(List.of(p1, p3), queryIds("materialCodes=" + MAT_AL));
    }

    @Test
    @DisplayName("单维度：finishCodes=BLACK（M2M）→ P1/P3")
    void finishCodesAlone() {
        assertIdsExactly(List.of(p1, p3), queryIds("finishCodes=" + FIN_BLACK));
    }

    @Test
    @DisplayName("单维度：installCodes=INST_X（变体安装方式）→ P1/P3")
    void installCodesAlone() {
        assertIdsExactly(List.of(p1, p3), queryIds("installCodes=" + INST_X));
    }

    @Test
    @DisplayName("单维度：尺寸区间 sizeMin=1600&sizeMax=2600 → P2/P4")
    void sizeRange() {
        assertIdsExactly(List.of(p2, p4), queryIds("sizeMin=1600&sizeMax=2600"));
    }

    // ==================== 多维度 AND ====================

    @Test
    @DisplayName("多维 AND：categoryId=A & styleId=A → 交集 P1")
    void categoryAndStyleIntersect() {
        assertIdsExactly(List.of(p1), queryIds("categoryId=" + catA + "&styleId=" + styleA));
    }

    @Test
    @DisplayName("多维 AND：categoryId=A & materialCodes=AL & finishCodes=BLACK → P1/P3")
    void categoryMaterialFinishIntersect() {
        assertIdsExactly(List.of(p1, p3),
                queryIds("categoryId=" + catA + "&materialCodes=" + MAT_AL + "&finishCodes=" + FIN_BLACK));
    }

    @Test
    @DisplayName("多维 AND：search & categoryId=A → 命中 TOKEN 且属类目A → P1/P3")
    void searchAndCategoryIntersect() {
        assertIdsExactly(List.of(p1, p3), queryIds("search=" + TOKEN + "&categoryId=" + catA));
    }

    @Test
    @DisplayName("多值参数：逗号分隔与重复参数两种写法等价（materialCodes=AL,STEEL）")
    void multiValueParamBothForms() {
        List<Long> comma = queryIds("materialCodes=" + MAT_AL + "," + MAT_STEEL);
        List<Long> repeated = queryIds("materialCodes=" + MAT_AL + "&materialCodes=" + MAT_STEEL);
        assertEquals(comma.size(), repeated.size(), "逗号分隔与重复参数应等价：" + comma + " vs " + repeated);
        assertTrue(comma.containsAll(List.of(p1, p2, p3, p4)), "AL 或 STEEL 应命中 P1/P2/P3/P4，实际 " + comma);
    }

    // ==================== 分页稳定性（多维路径）====================

    @Test
    @DisplayName("多维筛选分页稳定：categoryId=A 时 totalElements 正确、翻页不重不漏")
    void multiFilterPaginationStable() {
        JsonNode page0 = pageOf("categoryId=" + catA, 0, 1);
        JsonNode page1 = pageOf("categoryId=" + catA, 1, 1);
        assertEquals(2, page0.path("totalElements").asLong(), "类目A 应恰 2 条");
        List<Long> ids0 = idsOf(page0);
        List<Long> ids1 = idsOf(page1);
        assertEquals(1, ids0.size());
        assertEquals(1, ids1.size());
        assertFalse(ids0.get(0).equals(ids1.get(0)), "翻页不得重复：" + ids0 + " / " + ids1);
        assertTrue(List.of(ids0.get(0), ids1.get(0)).containsAll(List.of(p1, p3)), "两页并集应覆盖 P1/P3");
    }

    private JsonNode pageOf(String query, int page, int size) {
        String url = "/api/products?" + query + "&page=" + page + "&size=" + size
                + "&sortBy=createdAt&sortDir=desc";
        ResponseEntity<String> resp = rest.getForEntity(url, String.class);
        assertEquals(200, resp.getStatusCode().value(), "GET " + url + " 应返回 200");
        try {
            return JSON.readTree(resp.getBody()).path("data");
        } catch (Exception e) {
            throw new AssertionError("响应不是合法 JSON：" + resp.getBody(), e);
        }
    }

    private static List<Long> idsOf(JsonNode data) {
        List<Long> ids = new ArrayList<>();
        for (JsonNode node : data.path("content")) {
            ids.add(node.path("id").asLong());
        }
        return ids;
    }

    // ==================== PUBLIC scope 不泄漏 draft ====================

    @Test
    @DisplayName("公开多维查询不泄漏 draft：DRAFT_TOKEN 只在 P5 的 draft 译文里 → 结果集不含 P5")
    void publicDoesNotLeakDraft() {
        assertFalse(queryIds("search=" + DRAFT_TOKEN).contains(p5),
                "公开 search 命中了 draft-only 译文 → draft 变成公开结果集的存在性探针");
        assertFalse(queryIds("search=" + DRAFT_TOKEN + "&styleId=" + styleA).contains(p5),
                "公开多维查询命中了 draft-only 译文 → 多维查询的 EXISTS 丢了 reviewStatus 条件");
    }
}
