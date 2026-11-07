package com.klearvoy.config;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.klearvoy.common.ReviewStatus;
import com.klearvoy.entity.Product;
import com.klearvoy.entity.Material;
import com.klearvoy.entity.ProductMaterial;
import com.klearvoy.entity.ProductTranslation;
import com.klearvoy.entity.Series;
import com.klearvoy.entity.SeriesTranslation;
import com.klearvoy.repository.MaterialRepository;
import com.klearvoy.repository.ProductMaterialRepository;
import com.klearvoy.repository.ProductRepository;
import com.klearvoy.repository.ProductTranslationRepository;
import com.klearvoy.repository.SeriesRepository;
import com.klearvoy.repository.SeriesTranslationRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * B5：{@code search} / {@code category} / {@code seriesId} **组合查询**的端到端接线。
 *
 * <p><b>为什么必须打真实容器（不是 MockMvc）</b>：本批的缺陷是
 * {@code ProductController#queryProducts} 的 if-else **编排**（三者只能选一，后出现的维度静默
 * 盖掉前一个）。编排逻辑在控制器里、JPQL 在仓储层——只有走完整 HTTP 链路才能同时验证
 * "控制器把组合参数交给组合查询" 与 "组合查询的 JPQL 真的把三个条件 AND 起来"。
 * 单元测试只能各验一半，中间断掉（例如控制器压根不传 category）照样全绿。
 *
 * <p><b>PUBLIC scope 不变量</b>：公开组合查询必须**只命中 reviewed 译文**（draft 不得成为
 * 公开结果集的存在性探针）。下面既有"draft 命中词搜不到"的断言，也有"翻成 reviewed 就能搜到"
 * 的正向对照——缺了对照，条件把正常命中一起干掉也看不出来。
 *
 * <p>属性与 {@code PublicContentIntegrationTest} / {@code RequestShapeIntegrationTest} 一致，
 * 以便复用同一个 Spring 上下文缓存。数据用**专属**的材质码 / 系列 slug / 关键词，与其它测试类
 * 互不干扰（同一上下文里的 H2 库是共享的）。
 */
@AutoConfigureTestRestTemplate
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
class ProductQueryCombinationIntegrationTest {

    /** 组合查询的关键词：只出现在 P1/P2/P3 的 zh/en 名称里，P4 刻意不含。 */
    private static final String TOKEN = "ZzComboTokenQ9";
    /** draft-only 关键词：只出现在 P4 的 ru（草稿）译文里。 */
    private static final String DRAFT_TOKEN = "ZzDraftOnlyComboQ9";

    private static final String SERIES_A_SLUG = "it-combo-series-a";
    private static final String SERIES_B_SLUG = "it-combo-series-b";
    /** 专属材质码：让 "?category=" 的结果集只含本类种下的产品（共享 H2 库里还有别的测试数据）。 */
    private static final String MATERIAL_STEEL = "it-combo-steel";
    private static final String MATERIAL_WOOD = "it-combo-wood";

    private static final ObjectMapper JSON = new ObjectMapper();

    @Autowired private TestRestTemplate rest;
    @Autowired private ProductRepository productRepository;
    @Autowired private ProductTranslationRepository translationRepository;
    @Autowired private SeriesRepository seriesRepository;
    @Autowired private SeriesTranslationRepository seriesTranslationRepository;
    // V22：材质筛选改走 product_materials，测试数据必须建关联行（只设 products.material 已不够）
    @Autowired private MaterialRepository materialRepository;
    @Autowired private ProductMaterialRepository productMaterialRepository;

    private Long seriesAId;
    private Long seriesBId;
    /** P1：steel + 系列A + 命中 TOKEN。 */
    private Long p1;
    /** P2：wood + 系列B + 命中 TOKEN。 */
    private Long p2;
    /** P3：steel + 系列B + 命中 TOKEN。 */
    private Long p3;
    /** P4：steel + 系列A + 名称**不含** TOKEN；ru 草稿名含 DRAFT_TOKEN。 */
    private Long p4;

    @BeforeEach
    void seed() {
        seriesAId = ensureSeries(SERIES_A_SLUG, "IT Combo Series A");
        seriesBId = ensureSeries(SERIES_B_SLUG, "IT Combo Series B");

        p1 = ensureProduct("IT-CMB-A", MATERIAL_STEEL, seriesAId, "IT combo A " + TOKEN, "IT combo A en " + TOKEN);
        p2 = ensureProduct("IT-CMB-B", MATERIAL_WOOD, seriesBId, "IT combo B " + TOKEN, "IT combo B en " + TOKEN);
        p3 = ensureProduct("IT-CMB-C", MATERIAL_STEEL, seriesBId, "IT combo C " + TOKEN, "IT combo C en " + TOKEN);
        p4 = ensureProduct("IT-CMB-D", MATERIAL_STEEL, seriesAId, "IT combo D no token", "IT combo D en no token");

        // P4 的 ru 行是唯一含 DRAFT_TOKEN 的译文：初始 draft（公开读不得命中）。
        ensureTranslation(p4, "ru", DRAFT_TOKEN, "черновик", ReviewStatus.DRAFT);
        setDraftProbeStatus(ReviewStatus.DRAFT);
    }

    /** 幂等地取到/建出系列（按 slug 认领，理由同产品按 code 认领）。 */
    private Long ensureSeries(String slug, String enName) {
        Series series = seriesRepository.findAll().stream()
                .filter(s -> slug.equals(s.getSlug()))
                .findFirst()
                .orElseGet(() -> {
                    Series s = new Series();
                    s.setSlug(slug);
                    s.setVersion(0L);
                    return seriesRepository.save(s);
                });
        ensureSeriesTranslation(series.getId(), "zh", enName + " 中文");
        ensureSeriesTranslation(series.getId(), "en", enName);
        return series.getId();
    }

    /** 幂等地为系列补一条语言行（存在则跳过）——同一上下文会被复用、@BeforeEach 会跑第二次。 */
    private void ensureSeriesTranslation(Long sid, String lang, String name) {
        boolean exists = seriesTranslationRepository.findBySeriesId(sid).stream()
                .anyMatch(t -> lang.equals(t.getLang()));
        if (exists) {
            return;
        }
        SeriesTranslation t = new SeriesTranslation();
        t.setSeries(seriesRepository.getReferenceById(sid));
        t.setLang(lang);
        t.setName(name);
        t.setReviewStatus(ReviewStatus.REVIEWED);
        seriesTranslationRepository.save(t);
    }

    /** 幂等地取到/建出产品，并补齐 zh/en reviewed 译文。 */
    private Long ensureProduct(String code, String material, Long seriesId, String zhName, String enName) {
        Long pid = productRepository.findByCompanyCode(code)
                .map(Product::getId)
                .orElseGet(() -> {
                    Product p = new Product();
                    p.setCompanyCode(code);
                    p.setInstallationMethod("screw");
                    // 与生产写入一致：遗留列恒为空串，材质只在 product_materials。
                    // 写成材质码会让 searchByFilters 的旧谓词 p.material = :material 假绿。
                    p.setMaterial("");
                    p.setSeries(seriesRepository.getReferenceById(seriesId));
                    p.setSubtype("");
                    p.setStatus("正常");
                    p.setCreator("it-combo");
                    p.setVersion(0L);
                    p.setCreatedAt(LocalDateTime.now());
                    p.setUpdatedAt(LocalDateTime.now());
                    Product saved = productRepository.save(p);
                    linkMaterial(saved, material);
                    return saved.getId();
                });
        ensureTranslation(pid, "zh", zhName, "中文描述", ReviewStatus.REVIEWED);
        ensureTranslation(pid, "en", enName, "en description", ReviewStatus.REVIEWED);
        return pid;
    }

    /** 建材质关联行（V22 起材质筛选的唯一事实源）。字典缺失时按 code 造一条。 */
    private void linkMaterial(Product product, String materialCode) {
        if (materialCode == null || materialCode.isBlank()) {
            return;
        }
        if (!productMaterialRepository.findByProductIdOrderBySortOrderAsc(product.getId()).isEmpty()) {
            return; // 幂等：上下文复用，@BeforeEach 会跑第二次
        }
        Material material = materialRepository.findByCode(materialCode)
                .orElseGet(() -> {
                    Material created = new Material();
                    created.setCode(materialCode);
                    created.setName(materialCode);
                    return materialRepository.save(created);
                });
        ProductMaterial row = new ProductMaterial();
        row.setProduct(product);
        row.setMaterial(material);
        row.setSortOrder(0);
        productMaterialRepository.save(row);
    }

    /** 幂等地补一条产品语言行（存在则跳过）——同一上下文会被复用、@BeforeEach 会跑第二次。 */    private void ensureTranslation(Long pid, String lang, String name, String description, ReviewStatus status) {
        boolean exists = translationRepository.findByProductId(pid).stream()
                .anyMatch(t -> lang.equals(t.getLang()));
        if (exists) {
            return;
        }
        ProductTranslation t = new ProductTranslation();
        t.setProduct(productRepository.getReferenceById(pid));
        t.setLang(lang);
        t.setName(name);
        t.setDescription(description);
        t.setReviewStatus(status);
        translationRepository.save(t);
    }

    /** 把 P4 那条 ru 译文（唯一含 DRAFT_TOKEN 的行）的校对状态设为指定值。 */
    private void setDraftProbeStatus(ReviewStatus status) {
        ProductTranslation row = translationRepository.findByProductId(p4).stream()
                .filter(t -> "ru".equals(t.getLang()))
                .findFirst()
                .orElseThrow(() -> new AssertionError("P4 的 ru 译文行应存在"));
        row.setReviewStatus(status);
        translationRepository.save(row);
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

    // ==================== 组合生效（AND）====================

    @Test
    @DisplayName("组合生效：search + category 同时生效（AND）——交集，不是并集、也不是谁盖掉谁")
    void searchAndCategoryIntersect() {
        List<Long> ids = queryIds("search=" + TOKEN + "&category=" + MATERIAL_STEEL);

        assertTrue(ids.contains(p1) && ids.contains(p3),
                "search+category 应命中 P1(steel,命中) 与 P3(steel,命中)，实际 " + ids);
        assertFalse(ids.contains(p2),
                "P2 是 wood，不该被 category=steel 命中——若出现说明 search 盖掉了 category。实际 " + ids);
        assertFalse(ids.contains(p4),
                "P4 名称不含关键词，不该被 search 命中——若出现说明 category 盖掉了 search。实际 " + ids);
    }

    @Test
    @DisplayName("组合生效：search + seriesId 同时生效（AND）")
    void searchAndSeriesIntersect() {
        List<Long> ids = queryIds("search=" + TOKEN + "&seriesId=" + seriesAId);

        assertTrue(ids.contains(p1), "系列A + 命中关键词 → 应命中 P1，实际 " + ids);
        assertFalse(ids.contains(p2) || ids.contains(p3),
                "P2/P3 在系列B，不该出现——若出现说明 search 盖掉了 seriesId。实际 " + ids);
    }

    @Test
    @DisplayName("组合生效：category + seriesId 同时生效（AND，无 search）")
    void categoryAndSeriesIntersect() {
        List<Long> ids = queryIds("category=" + MATERIAL_STEEL + "&seriesId=" + seriesBId);

        assertTrue(ids.contains(p3), "steel + 系列B → 应命中 P3，实际 " + ids);
        assertFalse(ids.contains(p1),
                "P1 在系列A，不该出现——若出现说明 category 盖掉了 seriesId（旧 if-else 的行为）。实际 " + ids);
        assertFalse(ids.contains(p4), "P4 在系列A，不该出现。实际 " + ids);
    }

    @Test
    @DisplayName("组合生效：三个维度同时生效（AND）")
    void allThreeDimensionsIntersect() {
        List<Long> ids = queryIds("search=" + TOKEN + "&category=" + MATERIAL_STEEL + "&seriesId=" + seriesAId);

        assertTrue(ids.contains(p1), "三者交集只有 P1，实际 " + ids);
        assertEquals(1, ids.size(), "三者 AND 的结果集应恰为 1 条（P1），实际 " + ids);
    }

    // ==================== 单独生效（回归：单维度行为不变）====================

    @Test
    @DisplayName("单独生效：只有 search")
    void searchAloneMatchesAllThree() {
        List<Long> ids = queryIds("search=" + TOKEN);

        assertTrue(ids.contains(p1) && ids.contains(p2) && ids.contains(p3),
                "关键词应命中 P1/P2/P3，实际 " + ids);
        assertFalse(ids.contains(p4), "P4 名称不含关键词，不该出现，实际 " + ids);
    }

    @Test
    @DisplayName("单独生效：只有 category")
    void categoryAloneMatchesSteel() {
        List<Long> ids = queryIds("category=" + MATERIAL_STEEL);

        assertTrue(ids.contains(p1) && ids.contains(p3) && ids.contains(p4),
                "category=steel 应命中 P1/P3/P4，实际 " + ids);
        assertFalse(ids.contains(p2), "P2 是 wood，不该出现，实际 " + ids);
    }

    @Test
    @DisplayName("单独生效：只有 seriesId")
    void seriesAloneMatchesSeriesA() {
        List<Long> ids = queryIds("seriesId=" + seriesAId);

        assertTrue(ids.contains(p1) && ids.contains(p4), "系列A 应命中 P1/P4，实际 " + ids);
        assertFalse(ids.contains(p2) || ids.contains(p3), "P2/P3 在系列B，不该出现，实际 " + ids);
    }

    // ==================== 公开 scope 不泄漏 draft ====================

    @Test
    @DisplayName("公开组合查询不泄漏 draft：唯一命中词只在 draft 译文里 → 结果集不得包含该产品")
    void publicCombinationDoesNotLeakDraft() {
        setDraftProbeStatus(ReviewStatus.DRAFT);

        // 单维度与组合两种入口都必须不泄漏。
        assertFalse(queryIds("search=" + DRAFT_TOKEN).contains(p4),
                "公开 search 命中了 draft-only 译文 → draft 变成公开结果集的存在性探针（B11 回归）");
        assertFalse(queryIds("search=" + DRAFT_TOKEN + "&category=" + MATERIAL_STEEL).contains(p4),
                "公开组合查询（search+category）命中了 draft-only 译文 → 组合查询的 EXISTS 丢了 reviewStatus 条件");
        assertFalse(queryIds("search=" + DRAFT_TOKEN + "&seriesId=" + seriesAId).contains(p4),
                "公开组合查询（search+seriesId）命中了 draft-only 译文 → 组合查询的 EXISTS 丢了 reviewStatus 条件");
    }

    @Test
    @DisplayName("对照：同一 draft-only 词翻成 reviewed 后，公开组合查询必须能命中（证明条件真生效）")
    void reviewedTranslationIsMatched() {
        setDraftProbeStatus(ReviewStatus.REVIEWED);

        assertTrue(queryIds("search=" + DRAFT_TOKEN).contains(p4),
                "翻成 reviewed 后公开 search 必须命中——否则条件把正常命中一起干掉了");
        assertTrue(queryIds("search=" + DRAFT_TOKEN + "&category=" + MATERIAL_STEEL).contains(p4),
                "翻成 reviewed 后公开组合查询必须命中");

        // 复原，避免影响同类内其它用例（上下文复用）。
        setDraftProbeStatus(ReviewStatus.DRAFT);
    }
}
