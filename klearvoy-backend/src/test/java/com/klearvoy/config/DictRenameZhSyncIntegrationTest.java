package com.klearvoy.config;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.klearvoy.common.ReviewStatus;
import com.klearvoy.entity.InstallationMethod;
import com.klearvoy.entity.InstallationMethodTranslation;
import com.klearvoy.entity.Material;
import com.klearvoy.entity.MaterialTranslation;
import com.klearvoy.entity.Product;
import com.klearvoy.entity.ProductMaterial;
import com.klearvoy.repository.InstallationMethodRepository;
import com.klearvoy.repository.InstallationMethodTranslationRepository;
import com.klearvoy.repository.MaterialRepository;
import com.klearvoy.repository.MaterialTranslationRepository;
import com.klearvoy.repository.ProductMaterialRepository;
import com.klearvoy.repository.ProductRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 管理端字典页改材质 / 安装方式只提交 {@code { name, version }}。
 * 种子数据（V15）里 zh/en 已是 reviewed，公开读又优先用译文，所以只改遗留列
 * {@code name} 时访客仍看到旧中文名。这里守：改名后公开字典和产品聚合都显示新的 zh，en 不动。
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_dictsync;MODE=MySQL;DB_CLOSE_DELAY=-1",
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
class DictRenameZhSyncIntegrationTest {

    private static final String MAT_CODE = "IT-R11-MAT";
    private static final String MAT_ZH = "旧锌合金";
    private static final String MAT_EN = "Old Zinc Alloy";
    private static final String MAT_ZH_NEW = "新锌合金";

    private static final String IM_CODE = "IT-R11-IM";
    private static final String IM_ZH = "旧螺钉安装";
    private static final String IM_EN = "Old Screw Mount";
    private static final String IM_ZH_NEW = "新卡扣安装";

    private static final String PRODUCT_CODE = "IT-R11-PROD";

    private static final ObjectMapper JSON = new ObjectMapper();

    @Autowired private MockMvc mockMvc;
    @Autowired private MaterialRepository materialRepository;
    @Autowired private MaterialTranslationRepository materialTranslationRepository;
    @Autowired private InstallationMethodRepository installationMethodRepository;
    @Autowired private InstallationMethodTranslationRepository installationMethodTranslationRepository;
    @Autowired private ProductRepository productRepository;
    @Autowired private ProductMaterialRepository productMaterialRepository;
    @Autowired private CacheManager cacheManager;

    private Long productId;

    @BeforeEach
    void seed() {
        Material material = ensureMaterial();
        resetMaterialTranslation(material, "zh", MAT_ZH);
        resetMaterialTranslation(material, "en", MAT_EN);

        InstallationMethod method = ensureInstallationMethod();
        resetInstallationTranslation(method, "zh", IM_ZH);
        resetInstallationTranslation(method, "en", IM_EN);

        productId = ensureProduct(material);
        clearCaches();
    }

    @Test
    @DisplayName("只改材质 name+version：公开材质与产品聚合显示新 zh，en 不变")
    void renameMaterialSyncsZhOnPublicListAndProductAggregation() throws Exception {
        Material material = materialRepository.findByCode(MAT_CODE).orElseThrow();

        mockMvc.perform(put("/api/materials/" + material.getId())
                        .with(user("admin@example.invalid").roles("ADMIN"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"" + MAT_ZH_NEW + "\",\"version\":" + material.getVersion() + "}"))
                .andExpect(status().isOk());

        JsonNode dict = findByCode(publicJson("/api/materials"), MAT_CODE);
        assertNotNull(dict, "公开材质列表应含 " + MAT_CODE);
        assertZhAndEn(dict, MAT_ZH_NEW, MAT_EN);

        JsonNode product = publicJson("/api/products/" + productId);
        JsonNode aggregated = findByCode(product.path("materials"), MAT_CODE);
        assertNotNull(aggregated, "产品聚合 materials 应含 " + MAT_CODE + "，实际：" + product.path("materials"));
        assertEquals(MAT_ZH_NEW, aggregated.path("name").asText(),
                "产品聚合的材质名应跟着 zh 译文走，实际：" + aggregated);
        assertZhAndEn(aggregated, MAT_ZH_NEW, MAT_EN);
    }

    @Test
    @DisplayName("只改安装方式 name+version：公开列表与产品上的名称显示新 zh，en 不变")
    void renameInstallationMethodSyncsZhOnPublicListAndProduct() throws Exception {
        InstallationMethod method = installationMethodRepository.findByCode(IM_CODE).orElseThrow();

        mockMvc.perform(put("/api/installation-methods/" + method.getId())
                        .with(user("admin@example.invalid").roles("ADMIN"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"" + IM_ZH_NEW + "\",\"version\":" + method.getVersion() + "}"))
                .andExpect(status().isOk());

        JsonNode dict = findByCode(publicJson("/api/installation-methods"), IM_CODE);
        assertNotNull(dict, "公开安装方式列表应含 " + IM_CODE);
        assertZhAndEn(dict, IM_ZH_NEW, IM_EN);

        JsonNode product = publicJson("/api/products/" + productId);
        assertEquals(IM_CODE, product.path("installationMethod").asText());
        assertEquals(IM_ZH_NEW, product.path("installationMethodName").asText(),
                "产品上的安装方式名应是改名后的中文，实际：" + product.path("installationMethodName"));
    }

    private static void assertZhAndEn(JsonNode node, String zh, String en) {
        assertEquals(zh, node.path("name").asText(),
                "扁平 name 应与 zh 译文一致，实际：" + node.path("name"));
        JsonNode translations = node.path("translations");
        assertEquals(zh, translations.path("zh").path("name").asText(),
                "zh 译文应改成新名字，实际：" + translations);
        assertEquals("reviewed", translations.path("zh").path("reviewStatus").asText(),
                "同步上去的 zh 必须是 reviewed，否则公开读会剥掉，实际：" + translations.path("zh"));
        assertEquals(en, translations.path("en").path("name").asText(),
                "en 译文不应被改名带走，实际：" + translations.path("en"));
    }

    private JsonNode publicJson(String path) throws Exception {
        String body = mockMvc.perform(get(path))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        JsonNode root = JSON.readTree(body);
        JsonNode data = root.path("data");
        if (data.isMissingNode() || data.isNull()) {
            throw new AssertionError("响应没有 data：" + body);
        }
        return data;
    }

    private static JsonNode findByCode(JsonNode array, String code) {
        if (array == null || !array.isArray()) {
            return null;
        }
        for (JsonNode node : array) {
            if (code.equals(node.path("code").asText())) {
                return node;
            }
        }
        return null;
    }

    private Material ensureMaterial() {
        Material material = materialRepository.findByCode(MAT_CODE).orElseGet(() -> {
            Material created = new Material();
            created.setCode(MAT_CODE);
            created.setName(MAT_ZH);
            created.setVersion(0L);
            return materialRepository.save(created);
        });
        if (!MAT_ZH.equals(material.getName())) {
            material.setName(MAT_ZH);
            material = materialRepository.save(material);
        }
        return material;
    }

    private void resetMaterialTranslation(Material material, String lang, String name) {
        for (MaterialTranslation row : materialTranslationRepository.findByMaterialId(material.getId())) {
            if (lang.equals(row.getLang())) {
                if (!name.equals(row.getName()) || row.getReviewStatus() != ReviewStatus.REVIEWED) {
                    row.setName(name);
                    row.setReviewStatus(ReviewStatus.REVIEWED);
                    materialTranslationRepository.save(row);
                }
                return;
            }
        }
        MaterialTranslation created = new MaterialTranslation();
        created.setMaterial(material);
        created.setLang(lang);
        created.setName(name);
        created.setReviewStatus(ReviewStatus.REVIEWED);
        materialTranslationRepository.save(created);
    }

    private InstallationMethod ensureInstallationMethod() {
        InstallationMethod method = installationMethodRepository.findByCode(IM_CODE).orElseGet(() -> {
            InstallationMethod created = new InstallationMethod();
            created.setCode(IM_CODE);
            created.setName(IM_ZH);
            created.setVersion(0L);
            return installationMethodRepository.save(created);
        });
        if (!IM_ZH.equals(method.getName())) {
            method.setName(IM_ZH);
            method = installationMethodRepository.save(method);
        }
        return method;
    }

    private void resetInstallationTranslation(InstallationMethod method, String lang, String name) {
        for (InstallationMethodTranslation row : installationMethodTranslationRepository.findByMethodId(method.getId())) {
            if (lang.equals(row.getLang())) {
                if (!name.equals(row.getName()) || row.getReviewStatus() != ReviewStatus.REVIEWED) {
                    row.setName(name);
                    row.setReviewStatus(ReviewStatus.REVIEWED);
                    installationMethodTranslationRepository.save(row);
                }
                return;
            }
        }
        InstallationMethodTranslation created = new InstallationMethodTranslation();
        created.setMethod(method);
        created.setLang(lang);
        created.setName(name);
        created.setReviewStatus(ReviewStatus.REVIEWED);
        installationMethodTranslationRepository.save(created);
    }

    private Long ensureProduct(Material material) {
        Product product = productRepository.findByCompanyCode(PRODUCT_CODE).orElseGet(() -> {
            Product created = new Product();
            created.setCompanyCode(PRODUCT_CODE);
            created.setInstallationMethod(IM_CODE);
            created.setMaterial("");
            created.setStatus(Product.STATUS_PUBLISHED);
            created.setCreator("it-r11");
            created.setNeedsReview(false);
            created.setVersion(0L);
            created.setCreatedAt(LocalDateTime.now());
            created.setUpdatedAt(LocalDateTime.now());
            return productRepository.save(created);
        });
        boolean linked = productMaterialRepository.findByProductIdOrderBySortOrderAsc(product.getId()).stream()
                .anyMatch(row -> row.getMaterial() != null && material.getId().equals(row.getMaterial().getId()));
        if (!linked) {
            ProductMaterial link = new ProductMaterial();
            link.setProduct(productRepository.getReferenceById(product.getId()));
            link.setMaterial(materialRepository.getReferenceById(material.getId()));
            link.setSortOrder(0);
            productMaterialRepository.save(link);
        }
        return product.getId();
    }

    private void clearCaches() {
        for (String name : cacheManager.getCacheNames()) {
            Cache cache = cacheManager.getCache(name);
            if (cache != null) {
                cache.clear();
            }
        }
    }
}
