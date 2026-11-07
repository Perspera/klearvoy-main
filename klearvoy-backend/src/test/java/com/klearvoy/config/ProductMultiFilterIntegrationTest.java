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
import com.klearvoy.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;

import java.math.BigDecimal;
import java.time.Duration;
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
class ProductMultiFilterIntegrationTest {

    private static final String TOKEN = "ZzMultiFilterTokenQ9";
    private static final String DRAFT_TOKEN = "ZzMultiFilterDraftOnlyQ9";

    /** 管理端多维查询用例的 ADMIN 凭证（与其它集成测试用不同邮箱，避免互相重造用户）。 */
    private static final String MF_ADMIN_EMAIL = "mf-admin@example.com";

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
    /** 只出现在「产品列有、变体空」这条用例上，避免撞进 INST_X / INST_Y 的精确结果集。 */
    private static final String INST_Z = "it-mf-inst-z";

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
    @Autowired private UserRepository userRepository;

    private String adminToken;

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
    /** P6：**两个**变体，长度 12 与 564——跨区间反例（12 < 100、564 > 200，但没有一个在 [100,200]）。 */
    private Long p6;
    /** P7：单个变体，长度 150——区间内正例。 */
    private Long p7;
    /** P8：产品级安装方式 INST_Z，变体 installMethodCode 留空（表单「沿用产品安装方式」）。 */
    private Long p8;
    /** P9：产品级是 INST_Z，但变体显式写了 INST_Y——不得再按产品列回落。 */
    private Long p9;

    @BeforeEach
    void seed() {
        // 管理端多维查询用例需要 ADMIN **真凭证**（/api/products/admin/** 需 ADMIN）：
        // 幂等造用户 + 签一个 ver=0 的 token（复用 AuthTestSupport，claim 结构与生产一致）。
        AuthTestSupport.createUser(userRepository, MF_ADMIN_EMAIL, "ADMIN", true);
        adminToken = AuthTestSupport.token(MF_ADMIN_EMAIL, "ADMIN", 0L, Duration.ofHours(1));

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
        // 尺寸区间的两个对照产品：P6 的两个变体分别落在区间两侧（跨变体反例），P7 落在区间内。
        // 都不挂类目/风格/材质/表面处理、安装方式留空、名称不含 TOKEN——避免干扰本类其它
        // "恰好等于" 的断言（那些用例断言的是精确结果集）。
        p6 = ensureMultiVariantProduct("IT-MF-06", new int[]{12, 564}, "IT MF P6 two variants");
        p7 = ensureMultiVariantProduct("IT-MF-07", new int[]{150}, "IT MF P7 in range");
        // 不挂类目/风格/材质/表面处理、名称不含 TOKEN、长度 1：不进入本类其它精确结果集。
        p8 = ensureInstallFallbackProduct("IT-MF-08", INST_Z, null, "IT MF P8 product install only");
        p9 = ensureInstallFallbackProduct("IT-MF-09", INST_Z, INST_Y, "IT MF P9 explicit variant");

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

    /**
     * 产品级安装方式与变体安装方式可以不一致。变体传 {@code null} = 表单没填、沿用产品列。
     * 不挂类目/风格，名称由调用方保证不含 {@link #TOKEN}。
     */
    private Long ensureInstallFallbackProduct(String code, String productInstall, String variantInstall,
                                              String zhName) {
        Product product = productRepository.findByCompanyCode(code).orElseGet(() -> {
            Product p = new Product();
            p.setCompanyCode(code);
            p.setInstallationMethod(productInstall);
            p.setMaterial("");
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
        ensureVariant(product.getId(), 1, variantInstall);
        return product.getId();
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

    /**
     * 造一个**多规格**产品（一个 SPU 下多个 SKU）——T03 之后的真实形态。
     *
     * <p>刻意不挂类目/风格/材质/表面处理、安装方式留空、名称不含 {@link #TOKEN}：本类其它用例
     * 用的是"精确结果集"断言，新种的数据只要能被它们的任一维度命中就会把它们打红。
     */
    private Long ensureMultiVariantProduct(String code, int[] lengthsMm, String zhName) {
        Product product = productRepository.findByCompanyCode(code).orElseGet(() -> {
            Product p = new Product();
            p.setCompanyCode(code);
            p.setInstallationMethod("screw");
            p.setMaterial(code + "-legacy");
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
        for (int lengthMm : lengthsMm) {
            ensureVariantOfLength(product.getId(), lengthMm);
        }
        return product.getId();
    }

    /** 幂等加一个变体：`sizeText` 用长度本身，好让同一产品下的多个规格互不撞唯一键。 */
    private void ensureVariantOfLength(Long pid, int lengthMm) {
        String sizeText = lengthMm + "mm";
        boolean exists = productVariantRepository.findByProductIdOrderBySortOrderAsc(pid).stream()
                .anyMatch(v -> sizeText.equals(v.getSizeText()));
        if (exists) {
            return;
        }
        ProductVariant v = new ProductVariant();
        v.setProduct(productRepository.getReferenceById(pid));
        v.setSizeText(sizeText);
        v.setLengthMm(BigDecimal.valueOf(lengthMm));
        v.setInstallMethodCode(null);
        v.setIsDefault(false);
        v.setNeedsReview(false);
        v.setSortOrder(lengthMm);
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

    /**
     * 管理端列表查询（{@code GET /api/products/admin/list}）的结果集 id——**需 ADMIN 真凭证**。
     *
     * <p>用来验证"两条逐字相同的 query 行为一致"：公开那条已有 {@link #queryIds} 覆盖，
     * 管理端这条如果只在公开路径上断言，就永远测不到它。
     */
    private List<Long> adminQueryIds(String query) {
        HttpEntity<?> entity = new HttpEntity<>(AuthTestSupport.bearer(adminToken));
        ResponseEntity<String> resp = rest.exchange(
                "/api/products/admin/list?" + query + "&size=200",
                HttpMethod.GET, entity, String.class);
        assertEquals(200, resp.getStatusCode().value(),
                "GET /api/products/admin/list?" + query + " 应返回 200（凭证/权限正确时）");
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
    @DisplayName("变体安装方式留空：筛选回落到产品级 installationMethod（公开与管理端同一口径）")
    void installCodesFallBackToProductColumnWhenVariantBlank() {
        assertTrue(queryIds("installCodes=" + INST_Z).contains(p8),
                "只填了产品级安装方式时，详情看得到、筛选必须也看得到");
        assertTrue(adminQueryIds("installCodes=" + INST_Z).contains(p8),
                "管理端多维查询若仍只看变体列，后台筛选会和公开列表再次分叉");
        assertFalse(queryIds("installCodes=" + INST_X).contains(p8),
                "产品级是 INST_Z，不该被 INST_X 命中");
    }

    @Test
    @DisplayName("变体写了别的安装方式：筛选不回落到产品列")
    void explicitVariantInstallDoesNotFallBackToProductColumn() {
        assertFalse(queryIds("installCodes=" + INST_Z).contains(p9),
                "变体已写 INST_Y，不能再按产品列 INST_Z 命中");
        assertFalse(adminQueryIds("installCodes=" + INST_Z).contains(p9),
                "管理端同样不得把显式变体回落成产品列");
        assertTrue(queryIds("installCodes=" + INST_Y).contains(p9),
                "变体显式安装方式仍应命中");
    }

    @Test
    @DisplayName("单维度：尺寸区间 sizeMin=1600&sizeMax=2600 → P2/P4")
    void sizeRange() {
        assertIdsExactly(List.of(p2, p4), queryIds("sizeMin=1600&sizeMax=2600"));
    }

    // ==================== 尺寸区间必须落在**同一个变体**上 ====================
    //
    // 这一组锁的是一个**假绿**：把 sizeMin / sizeMax 写成两个独立 EXISTS 时，"有个变体 ≥ min"
    // 与"有个变体 ≤ max"可以来自**不同**的变体，于是"最长的比 min 长、最短的比 max 短、但没有
    // 任何一个落在区间内"的产品被误判命中。前端口径（筛选条写的是"按变体长度"）是同一变体 BETWEEN。

    @Test
    @DisplayName("尺寸区间：同一产品不同变体跨区间 → 不得命中（P6 的 12 与 564 都不在 [100,200]）")
    void sizeRangeDoesNotMatchAcrossDifferentVariants() {
        // 反例的判别力：564 满足 ≥100、12 满足 ≤200，但**没有任何一个变体**在 [100,200] 内。
        // 旧实现（两个独立 EXISTS）下本断言会失败——这就是"能验红"的那条。
        assertFalse(queryIds("sizeMin=100&sizeMax=200").contains(p6),
                "跨变体误命中：564 满足 ≥100、12 满足 ≤200，但二者不是同一个变体");
    }

    @Test
    @DisplayName("尺寸区间：同一变体落在区间内 → 必须命中（P7 的 150 ∈ [100,200]）")
    void sizeRangeMatchesWhenSameVariantInRange() {
        assertTrue(queryIds("sizeMin=100&sizeMax=200").contains(p7),
                "150 落在 [100,200] 内，必须命中");
    }

    @Test
    @DisplayName("尺寸区间只给一端：只给 sizeMin 仍生效（不得因 sizeMax 缺省而整支被短路）")
    void sizeMinAloneStillApplies() {
        // 防的是把外层写成 `(:sizeMin IS NULL OR :sizeMax IS NULL OR EXISTS(...))`：
        // 那样只给 sizeMin 时会被 sizeMax 的 NULL 短路掉，筛选**静默失效**（另一种假绿）。
        List<Long> ids = queryIds("sizeMin=560");
        assertTrue(ids.contains(p6), "P6 有 564 ≥ 560，只给 sizeMin 时应命中");
        assertFalse(ids.contains(p7), "P7 最大 150 < 560，不应命中");
    }

    @Test
    @DisplayName("尺寸区间只给一端：只给 sizeMax 仍生效")
    void sizeMaxAloneStillApplies() {
        List<Long> ids = queryIds("sizeMax=13");
        assertTrue(ids.contains(p6), "P6 有 12 ≤ 13，只给 sizeMax 时应命中");
        assertFalse(ids.contains(p7), "P7 是 150 > 13，不应命中");
    }

    @Test
    @DisplayName("尺寸区间两端都不给 → 该维度整体不生效（外层短路为真，不筛掉任何产品）")
    void sizeRangeBothNullDoesNotFilter() {
        // 本类数据里 P6/P7 都无类目，用 search 收敛到本类自己的产品再看区间是否"什么都没筛掉"。
        List<Long> ids = queryIds("search=" + TOKEN + "&sizeMin=&sizeMax=");
        assertTrue(ids.containsAll(List.of(p1, p2, p3, p4)),
                "两端都空时尺寸维度不该生效，期望 P1/P2/P3/P4 全在，实际 " + ids);
    }

    @Test
    @DisplayName("管理端口径与公开口径一致：/admin/list 同样不得跨变体误命中")
    void adminSizeRangeDoesNotMatchAcrossDifferentVariants() {
        // 两条 query 是逐字复制的（只差 reviewStatus 一行），但"逐字复制"这件事本身没有守卫——
        // 只测公开那条的话，管理端那条被改回两个 EXISTS 不会被发现。
        List<Long> ids = adminQueryIds("sizeMin=100&sizeMax=200");
        assertFalse(ids.contains(p6), "管理端多维查询把尺寸区间拆成了两个 EXISTS → 跨变体误命中");
        assertTrue(ids.contains(p7), "150 ∈ [100,200]，管理端应命中");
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
