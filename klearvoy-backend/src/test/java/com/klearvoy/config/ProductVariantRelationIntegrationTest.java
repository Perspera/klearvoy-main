package com.klearvoy.config;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.klearvoy.common.ReviewStatus;
import com.klearvoy.entity.Material;
import com.klearvoy.entity.Product;
import com.klearvoy.entity.ProductCategory;
import com.klearvoy.entity.ProductFinish;
import com.klearvoy.entity.ProductImage;
import com.klearvoy.entity.ProductMaterial;
import com.klearvoy.entity.ProductStyle;
import com.klearvoy.entity.ProductTranslation;
import com.klearvoy.entity.ProductVariant;
import com.klearvoy.entity.SurfaceFinish;
import com.klearvoy.repository.MaterialRepository;
import com.klearvoy.repository.ProductCategoryRepository;
import com.klearvoy.repository.ProductFinishRepository;
import com.klearvoy.repository.ProductImageRepository;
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
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;

import java.math.BigDecimal;
import java.time.LocalDateTime;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * T03：产品**详情**（{@code GET /api/products/{id}}）返回 SPU 级聚合（类目 / 风格系列 / 材质 /
 * 表面处理）与 SKU 级变体 / 结构化图片。
 *
 * <p><b>为什么打真实容器</b>：详情响应由 {@code ProductService#assemble} 一次性批量装载
 * （各关联各一次查询，避免 N+1），再由 {@code ProductResponse.fromEntity} 组装。任何一环
 * 把参数接错位（正是本批修过的一处：{@code category/style} 与 {@code materials/finishes}
 * 实参顺序颠倒）都会在**编译期无声**（同为 List/对象混用）、只在运行期表现为字段串位——
 * 只有端到端读一次响应体才验得出。
 *
 * <p><b>series 可空（V16）</b>：2026 导入无结构系列信息 → {@code series_id=NULL}。本类种下的
 * 产品**不设 series**，顺带守住"详情/组装不得因 series=null 抛 NPE"这条回归。
 *
 * <p>属性与 {@code ProductMultiFilterIntegrationTest} **逐字相同**，复用同一 Spring 上下文 /
 * H2 库（{@code klearvoy_cors}）。数据用专属 code 隔离，幂等 helper 按唯一键认领。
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
class ProductVariantRelationIntegrationTest {

    private static final String CODE = "IT-VREL-001";
    private static final String CAT = "it-vrel-cat";
    private static final String STYLE = "it-vrel-style";
    private static final String MAT = "it-vrel-mat";
    private static final String FIN = "it-vrel-fin";
    private static final String INST = "it-vrel-inst";
    private static final String IMG = "https://example.invalid/it-vrel-cover.jpg";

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
    @Autowired private ProductImageRepository productImageRepository;

    private Long productId;

    @BeforeEach
    void seed() {
        Long catId = ensureCategory(CAT);
        Long styleId = ensureStyle(STYLE);
        Long matId = ensureMaterial(MAT, "IT VRel 材质");
        Long finId = ensureFinish(FIN);
        productId = ensureProduct(CODE, catId, styleId);
        ensureMaterialLink(productId, matId);
        ensureFinishLink(productId, finId);
        ensureVariant(productId, "7777mm", 7777, INST);
        ensureImage(productId, IMG);
    }

    // ==================== 幂等 seeding ====================

    private Long ensureCategory(String code) {
        return categoryRepository.findByCode(code).map(ProductCategory::getId).orElseGet(() -> {
            ProductCategory c = new ProductCategory();
            c.setCode(code);
            c.setSortOrder(0);
            c.setVersion(0L);
            return categoryRepository.save(c).getId();
        });
    }

    private Long ensureStyle(String code) {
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

    private Long ensureFinish(String code) {
        return surfaceFinishRepository.findByCode(code).map(SurfaceFinish::getId).orElseGet(() -> {
            SurfaceFinish f = new SurfaceFinish();
            f.setCode(code);
            f.setSortOrder(0);
            f.setVersion(0L);
            return surfaceFinishRepository.save(f).getId();
        });
    }

    private Long ensureProduct(String code, Long categoryId, Long styleId) {
        Product product = productRepository.findByCompanyCode(code).orElseGet(() -> {
            Product p = new Product();
            p.setCompanyCode(code);
            p.setInstallationMethod("screw");
            p.setMaterial(code + "-legacy");
            // 刻意不设 series：V16 起 series_id 可空，详情组装不得 NPE。
            p.setCategory(categoryRepository.getReferenceById(categoryId));
            p.setStyle(styleRepository.getReferenceById(styleId));
            p.setSubtype("");
            p.setStatus("正常");
            p.setCreator("it-vrel");
            p.setVersion(0L);
            p.setCreatedAt(LocalDateTime.now());
            p.setUpdatedAt(LocalDateTime.now());
            return productRepository.save(p);
        });
        ensureTranslation(product.getId(), "zh", "IT VRel 产品 " + code, ReviewStatus.REVIEWED);
        ensureTranslation(product.getId(), "en", "IT VRel product " + code, ReviewStatus.REVIEWED);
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

    private void ensureVariant(Long pid, String sizeText, int lengthMm, String installCode) {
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
        v.setCreatedAt(LocalDateTime.now());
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

    private void ensureImage(Long pid, String imagePath) {
        boolean exists = productImageRepository.findByProductIdOrderByIsCoverDescSortOrderAsc(pid).stream()
                .anyMatch(img -> imagePath.equals(img.getImagePath()));
        if (exists) {
            return;
        }
        ProductImage image = new ProductImage();
        image.setProduct(productRepository.getReferenceById(pid));
        image.setImagePath(imagePath);
        image.setIsCover(true);
        image.setSortOrder(0);
        image.setCreatedAt(LocalDateTime.now());
        productImageRepository.save(image);
    }

    /** 取产品详情的 {@code data} 节点（公开端点，无需认证）。 */
    private JsonNode detail() {
        ResponseEntity<String> resp = rest.getForEntity("/api/products/" + productId, String.class);
        assertEquals(200, resp.getStatusCode().value(),
                "GET /api/products/" + productId + " 应返回 200，实际 " + resp.getStatusCode());
        try {
            return JSON.readTree(resp.getBody()).path("data");
        } catch (Exception e) {
            throw new AssertionError("响应不是合法 JSON：" + resp.getBody(), e);
        }
    }

    private static boolean containsCode(JsonNode array, String code) {
        for (JsonNode node : array) {
            if (code.equals(node.path("code").asText())) {
                return true;
            }
        }
        return false;
    }

    // ==================== 断言 ====================

    @Test
    @DisplayName("详情返回 SKU 变体：sizeText / lengthMm / installMethodCode / isDefault 全在")
    void detailReturnsVariants() {
        JsonNode variants = detail().path("variants");

        assertTrue(variants.isArray() && variants.size() >= 1,
                "详情应至少含 1 个变体（SKU 层），实际：" + variants);
        boolean matched = false;
        for (JsonNode v : variants) {
            if ("7777mm".equals(v.path("sizeText").asText())) {
                matched = true;
                assertEquals(7777, v.path("lengthMm").asInt(), "变体长度应为 7777mm");
                assertEquals(INST, v.path("installMethodCode").asText(), "变体安装方式 code 应透出");
                assertTrue(v.path("isDefault").asBoolean(), "该变体应标记为默认");
            }
        }
        assertTrue(matched, "变体应含 sizeText=7777mm，实际：" + variants);
    }

    @Test
    @DisplayName("详情返回 SPU 聚合：类目 / 风格系列 / 材质 / 表面处理")
    void detailReturnsSpuAggregates() {
        JsonNode data = detail();

        assertEquals(CAT, data.path("category").path("code").asText(),
                "详情应带类目 code，实际：" + data.path("category"));
        assertEquals(STYLE, data.path("style").path("code").asText(),
                "详情应带风格系列 code，实际：" + data.path("style"));
        assertTrue(containsCode(data.path("materials"), MAT),
                "materials 应含 " + MAT + "，实际：" + data.path("materials"));
        assertTrue(containsCode(data.path("finishes"), FIN),
                "finishes 应含 " + FIN + "，实际：" + data.path("finishes"));
    }

    @Test
    @DisplayName("详情返回结构化图片（product_images）")
    void detailReturnsProductImages() {
        JsonNode images = detail().path("productImages");

        assertTrue(images.isArray() && images.size() >= 1,
                "详情应带结构化图片数组，实际：" + images);
        boolean matched = false;
        for (JsonNode img : images) {
            if (IMG.equals(img.path("imagePath").asText())) {
                matched = true;
                assertTrue(img.path("isCover").asBoolean(), "封面图应标记 isCover");
            }
        }
        assertTrue(matched, "productImages 应含封面图 " + IMG + "，实际：" + images);
    }

    @Test
    @DisplayName("series 可空（V16）不 NPE：无结构系列的产品详情照常 200，seriesId/seriesSlug 为 null")
    void detailToleratesNullSeries() {
        JsonNode data = detail();

        // 组装时 product.getSeries()==null 就不注入，字段保持 null（Jackson 默认序列化 null → 键存在值为 null）。
        assertTrue(data.path("seriesId").isNull(),
                "无结构系列时 seriesId 应为 null（不得 NPE，也不得臆造值），实际：" + data.path("seriesId"));
        assertTrue(data.path("seriesSlug").isNull(),
                "无结构系列时 seriesSlug 应为 null，实际：" + data.path("seriesSlug"));
        assertTrue(data.path("seriesTranslations").isObject(),
                "seriesTranslations 恒为对象（无系列时为空对象），实际：" + data.path("seriesTranslations"));
    }
}
