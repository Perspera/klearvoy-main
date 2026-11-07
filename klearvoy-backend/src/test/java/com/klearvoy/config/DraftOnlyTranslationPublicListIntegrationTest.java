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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * B5 组合查询的**反向攻击**：证明"只有 draft 译文的产品**仍然**出现在公开列表里"。
 *
 * <p><b>为什么要单独一个用例</b>：{@code review_status} 管的是**译文**、不是**产品记录**。
 * 公开列表**会**包含"只有 draft 译文"的产品——它没有 reviewed 译文只是取不到名字（前端走
 * 回退链到 companyCode），整条记录仍应在列表里。{@code ProductRepository#searchByFilters}
 * 的 javadoc 把这条列为"绝不能给整条查询加 {@code EXISTS(reviewed)} 过滤"（跟踪表 v2.60 ⑨）。
 *
 * <p>但既有测试只从**正面**守了"draft-only 关键词搜不到"（{@code PublicContentIntegrationTest}
 * / {@code ProductQueryCombinationIntegrationTest}）——那是"加了 reviewed 条件"的证据；
 * 一旦有人**矫枉过正**，给整条查询加 {@code EXISTS(reviewed)}，正面测试**照样全绿**，
 * 而这些产品会**整条**从公开列表消失（前端连回退名都拿不到）。本类补上这条反向防线。
 *
 * <p><b>覆盖两条读路径</b>：单维度 {@code ?category=}（走 {@code findByMaterial} 派生查询）
 * 与双维度 {@code ?category=&seriesId=}（走 {@code searchByFilters} 组合查询，{@code search=null}）。
 * 后者才是"整条查询是否被加了 reviewed 过滤"的真正检验点——若加了，本条必红。
 *
 * <p>属性与 {@code ProductQueryCombinationIntegrationTest} **逐字相同**，故复用同一个 Spring
 * 上下文与 H2 库（{@code klearvoy_cors}）。数据用**专属**材质码 / 系列 slug / 公司编码，
 * 与其它测试类互不干扰。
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
class DraftOnlyTranslationPublicListIntegrationTest {

    private static final String SERIES_SLUG = "it-draftonly-series";
    /** 专属材质码：让 "?category=" 的结果集只含本类种下的产品。 */
    private static final String MATERIAL = "it-draft-material";
    /** 只有 draft 译文的产品。 */
    private static final String DRAFT_ONLY_CODE = "IT-DRAFTONLY-001";
    /** 对照产品：同材质、同系列，但有 reviewed 译文。 */
    private static final String REVIEWED_CODE = "IT-DRAFTONLY-002";

    private static final ObjectMapper JSON = new ObjectMapper();

    @Autowired private TestRestTemplate rest;
    @Autowired private ProductRepository productRepository;
    @Autowired private ProductTranslationRepository translationRepository;
    @Autowired private SeriesRepository seriesRepository;
    @Autowired private SeriesTranslationRepository seriesTranslationRepository;
    // V22：材质筛选改走 product_materials，测试数据必须建关联行
    @Autowired private MaterialRepository materialRepository;
    @Autowired private ProductMaterialRepository productMaterialRepository;

    private Long seriesId;
    private Long draftOnlyId;
    private Long reviewedId;

    @BeforeEach
    void seed() {
        seriesId = ensureSeries();
        draftOnlyId = ensureProduct(DRAFT_ONLY_CODE);
        reviewedId = ensureProduct(REVIEWED_CODE);

        // 对照产品：zh/en 都 reviewed（正常可见）。
        ensureTranslation(reviewedId, "zh", "IT reviewed 对照产品", "对照中文描述", ReviewStatus.REVIEWED);
        ensureTranslation(reviewedId, "en", "IT reviewed control product", "control en desc", ReviewStatus.REVIEWED);

        // 目标产品：**所有**语言的译文都是 draft —— 没有任何 reviewed 译文可取名字。
        ensureTranslation(draftOnlyId, "zh", "IT 仅草稿产品", "仅草稿中文描述", ReviewStatus.DRAFT);
        ensureTranslation(draftOnlyId, "en", "IT draft-only product", "draft-only en desc", ReviewStatus.DRAFT);
        // 每次运行都把状态钉回 draft（上下文复用 / 用例顺序无关）。
        setAllTranslationsDraft(draftOnlyId);
    }

    /** 幂等地取到/建出系列（按 slug 认领）。 */
    private Long ensureSeries() {
        Series series = seriesRepository.findAll().stream()
                .filter(s -> SERIES_SLUG.equals(s.getSlug()))
                .findFirst()
                .orElseGet(() -> {
                    Series s = new Series();
                    s.setSlug(SERIES_SLUG);
                    s.setVersion(0L);
                    return seriesRepository.save(s);
                });
        ensureSeriesTranslation(series.getId(), "zh", "IT 仅草稿系列 中文");
        ensureSeriesTranslation(series.getId(), "en", "IT draft-only series");
        return series.getId();
    }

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

    /** 幂等地取到/建出产品（按 companyCode 认领）。 */
    private Long ensureProduct(String code) {
        return productRepository.findByCompanyCode(code)
                .map(Product::getId)
                .orElseGet(() -> {
                    Product p = new Product();
                    p.setCompanyCode(code);
                    p.setInstallationMethod("screw");
                    p.setMaterial(MATERIAL);
                    p.setSeries(seriesRepository.getReferenceById(seriesId));
                    p.setSubtype("");
                    p.setStatus("正常");
                    p.setCreator("it-draftonly");
                    p.setVersion(0L);
                    p.setCreatedAt(LocalDateTime.now());
                    p.setUpdatedAt(LocalDateTime.now());
                    Product saved = productRepository.save(p);
                    linkMaterial(saved);
                    return saved.getId();
                });
    }

    /** 建材质关联行（V22 起材质筛选唯一事实源；只设 products.material 已不够）。 */
    private void linkMaterial(Product product) {
        if (!productMaterialRepository.findByProductIdOrderBySortOrderAsc(product.getId()).isEmpty()) {
            return; // 幂等
        }
        Material material = materialRepository.findByCode(MATERIAL)
                .orElseGet(() -> {
                    Material created = new Material();
                    created.setCode(MATERIAL);
                    created.setName(MATERIAL);
                    return materialRepository.save(created);
                });
        ProductMaterial row = new ProductMaterial();
        row.setProduct(product);
        row.setMaterial(material);
        row.setSortOrder(0);
        productMaterialRepository.save(row);
    }

    /** 幂等地补一条语言行（存在则跳过）——同一上下文会被复用、@BeforeEach 会跑第二次。 */
    private void ensureTranslation(Long pid, String lang, String name, String description, ReviewStatus status) {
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

    /** 把某产品的所有译文行都设成 draft（保证"只有 draft 译文"这一前提成立）。 */
    private void setAllTranslationsDraft(Long pid) {
        for (ProductTranslation row : translationRepository.findByProductId(pid)) {
            row.setReviewStatus(ReviewStatus.DRAFT);
            translationRepository.save(row);
        }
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

    /** 取某产品在公开列表里的响应节点（找不到返回 null）。 */
    private JsonNode nodeOf(String query, Long id) {
        ResponseEntity<String> resp = rest.getForEntity("/api/products?" + query + "&size=200", String.class);
        assertEquals(200, resp.getStatusCode().value(), "GET /api/products?" + query + " 应返回 200");
        try {
            for (JsonNode node : JSON.readTree(resp.getBody()).path("data").path("content")) {
                if (node.path("id").asLong() == id) {
                    return node;
                }
            }
            return null;
        } catch (Exception e) {
            throw new AssertionError("响应不是合法 JSON：" + resp.getBody(), e);
        }
    }

    @Test
    @DisplayName("单维度 category：只有 draft 译文的产品仍在公开列表里（review_status 管译文、不管产品记录）")
    void draftOnlyProductAppearsInSingleDimensionList() {
        List<Long> ids = queryIds("category=" + MATERIAL);

        assertTrue(ids.contains(draftOnlyId),
                "只有 draft 译文的产品被整条滤掉了 —— review_status 只应影响 search 的 EXISTS，"
                        + "不得让产品记录从公开列表消失（前端靠回退链取 companyCode 当名字）。实际 " + ids);
        // 防空转：对照产品（有 reviewed 译文）必须在同一结果集里，证明查询本身没坏。
        assertTrue(ids.contains(reviewedId), "同材质同系列的对照产品也应在结果集里，实际 " + ids);
    }

    @Test
    @DisplayName("组合 category+seriesId（无 search）：只有 draft 译文的产品仍在公开列表里 —— 组合查询不得整体加 reviewed 过滤")
    void draftOnlyProductAppearsInCombinedList() {
        List<Long> ids = queryIds("category=" + MATERIAL + "&seriesId=" + seriesId);

        assertTrue(ids.contains(draftOnlyId),
                "组合查询（searchByFilters，search=null）把只有 draft 译文的产品整条滤掉了 —— "
                        + "疑似给整条 JPQL 加了 EXISTS(reviewed) 过滤。reviewed 条件**只**应出现在 search 的 EXISTS 里。"
                        + "实际 " + ids);
        assertTrue(ids.contains(reviewedId), "同材质同系列的对照产品也应在结果集里，实际 " + ids);
    }

    @Test
    @DisplayName("公开响应里该产品存在但 translations 被剥空（回退链生效），companyCode 仍在")
    void draftOnlyProductHasEmptyTranslationsButKeepsCompanyCode() {
        JsonNode node = nodeOf("category=" + MATERIAL, draftOnlyId);

        assertNotNull(node, "只有 draft 译文的产品应出现在公开列表里（其译文被剥空，但记录不该消失）");
        assertEquals(DRAFT_ONLY_CODE, node.path("companyCode").asText(),
                "回退链依赖 companyCode，公开响应必须保留它");
        JsonNode translations = node.path("translations");
        assertTrue(translations.isObject() && translations.isEmpty(),
                "所有译文都是 draft → 公开响应里 translations 应为空对象（前端据此走回退链），实际：" + translations);
    }
}
