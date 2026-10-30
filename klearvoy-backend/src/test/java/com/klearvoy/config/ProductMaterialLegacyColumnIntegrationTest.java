package com.klearvoy.config;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.dto.request.ProductUpdateRequest;
import com.klearvoy.entity.Material;
import com.klearvoy.entity.Product;
import com.klearvoy.entity.ProductMaterial;
import com.klearvoy.entity.ProductTranslation;
import com.klearvoy.repository.MaterialRepository;
import com.klearvoy.repository.ProductMaterialRepository;
import com.klearvoy.repository.ProductRepository;
import com.klearvoy.repository.ProductTranslationRepository;
import com.klearvoy.service.ProductService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.context.TestPropertySource;

import java.time.LocalDateTime;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * R-07：{@code replaceMaterials} 回写遗留列 {@code products.material} 的端到端证明。
 *
 * <p><b>为什么必须打真实容器</b>：这条改动的收益（"单维材质筛选不再静默返回空集"）落在
 * <b>JPQL 派生查询</b>上——{@code ProductRepository#findByMaterial} 读的是主表列，而写入发生在
 * 关联表。单元测试里 {@code ProductRepository} 是 Mockito mock，"回写生效 ⇒ 查询能命中" 这条
 * 因果链根本没被验证：mock 不执行 SQL。只有真库 + 真 JPQL 才能证明。
 *
 * <p><b>复现的分叉现场</b>：产品由导入产生时遗留列是空串（{@code V16} 的口径），后台新 UI 只填
 * {@code materialCodes}。改前：关联行有、遗留列还是空串 ⇒ {@code ?material=X} 返回空集。
 * 改后：{@code replaceMaterials} 以关联表为准回写 ⇒ 同一查询命中。
 *
 * <p>属性与既有集成测试逐字相同，复用同一 Spring 上下文 / H2 库；数据用 {@code IT-R07-} 前缀隔离。
 */
@SpringBootTest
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
class ProductMaterialLegacyColumnIntegrationTest {

    private static final String MAT_A = "it-r07-mat-a";
    private static final String MAT_B = "it-r07-mat-b";

    @Autowired private ProductService productService;
    @Autowired private ProductRepository productRepository;
    @Autowired private ProductMaterialRepository productMaterialRepository;
    @Autowired private ProductTranslationRepository translationRepository;
    @Autowired private MaterialRepository materialRepository;

    private Long matA;
    private Long matB;

    @BeforeEach
    void seed() {
        matA = ensureMaterial(MAT_A, "IT-R07 材质A");
        matB = ensureMaterial(MAT_B, "IT-R07 材质B");
    }

    @Test
    @DisplayName("只传 materialCodes 更新 → 遗留列被回写，单维材质筛选命中（改前返回空集）")
    void updateWithMaterialCodesOnly_legacyColumnFollows_soSingleDimensionFilterHits() {
        Product product = ensureImportedStyleProduct("IT-R07-01");
        Long pid = product.getId();

        // V22 之后单维材质筛选直接走 product_materials，不再依赖遗留列回写：
        // 即使 products.material 是空串，?material=A 也必须命中。这正是 P0-1 要消灭的分叉。
        assertTrue(singleDimensionHits(MAT_A, pid),
                "V22 起单维筛选直接查关联表：遗留列为空串时也必须命中 A —— 否则口径分裂还在");

        ProductUpdateRequest req = new ProductUpdateRequest();
        req.setVersion(product.getVersion());
        req.setMaterialCodes(List.of(MAT_B)); // 只走新字段，不传单值 material
        productService.updateProduct(pid, req);

        // 关联行换成 B —— 这是改前就有的行为。
        List<ProductMaterial> rows = productMaterialRepository.findByProductIdOrderBySortOrderAsc(pid);
        assertEquals(1, rows.size());
        assertEquals(MAT_B, rows.get(0).getMaterial().getCode());

        // 核心断言：改前这里返回空集（遗留列还是空串），改后跟着关联表变成 B。
        assertTrue(singleDimensionHits(MAT_B, pid),
                "只传 materialCodes 更新后，?material=" + MAT_B + " 必须命中；返回空集就是 R-07 的分叉还在");
        assertFalse(singleDimensionHits(MAT_A, pid),
                "旧材质 A 已从关联表移除，遗留列不该还留着它 —— 否则会筛出一条实际没有该材质的产品");
    }

    @Test
    @DisplayName("materialCodes 传空数组 → 遗留列写空串而非 null（列 NOT NULL，写 null 会 500）")
    void updateWithEmptyMaterialCodes_legacyColumnBecomesEmptyStringNotNull() {
        Product product = ensureImportedStyleProduct("IT-R07-02");

        ProductUpdateRequest req = new ProductUpdateRequest();
        req.setVersion(product.getVersion());
        req.setMaterialCodes(List.of());
        productService.updateProduct(product.getId(), req);

        // 真库重查（不信内存里的实体）：写 null 的话这一步之前就撞 NOT NULL 了。
        Product reloaded = productRepository.findById(product.getId()).orElseThrow();
        assertEquals("", reloaded.getMaterial(),
                "空材质应写空串（V16 导入口径），不是 null —— 该列是 varchar(50) NOT NULL");
        assertTrue(productMaterialRepository.findByProductIdOrderBySortOrderAsc(product.getId()).isEmpty());
    }

    /** 单维材质筛选是否命中该产品：直接用仓储的派生查询（JPQL 读主表 legacy 列）。 */
    private boolean singleDimensionHits(String materialCode, Long pid) {
        return productRepository.findByMaterial(materialCode, PageRequest.of(0, 200))
                .getContent().stream().anyMatch(p -> pid.equals(p.getId()));
    }

    /**
     * 造一个"导入形态"的产品：遗留列空串 + 关联行只有 {@link #MAT_A}，译文齐全（zh/en REVIEWED）。
     *
     * <p>幂等：上下文复用 + {@code @BeforeEach} 会重跑，按 companyCode 认领。第二次进来时遗留列
     * 已被上一轮用例改过，故**每次都重置**回初始形态，用例之间不互相污染。
     *
     * @return 保存后的实体（带最新 {@code version}，调用方拿它填乐观锁，别写死 0）
     */
    private Product ensureImportedStyleProduct(String companyCode) {
        Product product = productRepository.findByCompanyCode(companyCode).orElseGet(() -> {
            Product p = new Product();
            p.setCompanyCode(companyCode);
            p.setInstallationMethod("screw");
            // 首次插入就必须给值：products.material 是 varchar(50) NOT NULL（V1 建、无迁移放宽）。
            // 空串 = 导入数据"源数据缺失"的既有口径（V16）。
            p.setMaterial("");
            p.setSubtype("");
            p.setStatus(Product.STATUS_PUBLISHED);
            p.setCreator("it-r07");
            p.setVersion(0L);
            p.setCreatedAt(LocalDateTime.now());
            p.setUpdatedAt(LocalDateTime.now());
            return productRepository.save(p);
        });

        // 每次重置成"导入形态"：遗留列空串、关联行只有 A。
        product.setMaterial("");
        // 乐观锁：上一轮用例把 version 推到 1 了，这里必须用库里真实的版本，不能写死 0。
        product = productRepository.save(product);

        productMaterialRepository.deleteByProductId(product.getId());
        ProductMaterial row = new ProductMaterial();
        row.setProduct(product);
        row.setMaterial(materialRepository.getReferenceById(matA));
        row.setSortOrder(0);
        productMaterialRepository.save(row);

        ensureTranslation(product, "zh", "IT-R07 产品 " + companyCode);
        ensureTranslation(product, "en", "IT-R07 product " + companyCode);
        return product;
    }

    private void ensureTranslation(Product product, String lang, String name) {
        boolean exists = translationRepository.findByProductId(product.getId()).stream()
                .anyMatch(t -> lang.equals(t.getLang()));
        if (exists) {
            return;
        }
        ProductTranslation t = new ProductTranslation();
        t.setProduct(product);
        t.setLang(lang);
        t.setName(name);
        t.setDescription(name);
        t.setReviewStatus(ReviewStatus.REVIEWED);
        translationRepository.save(t);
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
}
