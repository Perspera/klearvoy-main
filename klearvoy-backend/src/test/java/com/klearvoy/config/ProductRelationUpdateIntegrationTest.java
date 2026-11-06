package com.klearvoy.config;

import com.klearvoy.dto.request.ProductUpdateRequest;
import com.klearvoy.dto.request.ProductVariantRequest;
import com.klearvoy.entity.Material;
import com.klearvoy.entity.Product;
import com.klearvoy.entity.ProductFinish;
import com.klearvoy.entity.ProductMaterial;
import com.klearvoy.entity.ProductVariant;
import com.klearvoy.entity.SurfaceFinish;
import com.klearvoy.repository.MaterialRepository;
import com.klearvoy.repository.ProductFinishRepository;
import com.klearvoy.repository.ProductMaterialRepository;
import com.klearvoy.repository.ProductRepository;
import com.klearvoy.repository.ProductVariantRepository;
import com.klearvoy.repository.SurfaceFinishRepository;
import com.klearvoy.service.ProductService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.TestPropertySource;

import java.time.LocalDateTime;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * KV-24：编辑产品时**原样提交**材质 / 表面处理 / 规格（code 与库里的完全相同）必须成功。
 *
 * <p><b>为什么必须打真实容器</b>：这三张子表都有唯一键
 * （{@code uk_product_materials_product_material}、{@code uk_product_finishes_product_finish}、
 * {@code uk_product_variants_product_size}），而 {@code replace*} 是「派生删除（排队）→ 立即插入」。
 * 单元测试里 Repository 是 Mockito mock，不执行 SQL，唯一键根本不存在；
 * 只有真库才能证明「删完没 flush 就插入」会撞键。
 *
 * <p>属性与既有集成测试逐字相同，复用同一 Spring 上下文 / H2 库；数据用 {@code IT-KV24-} 前缀隔离。
 * 不要在断言里依赖「行的 id 不变」——本用例只断言语义：更新后每个维度仍各剩一条、取值不变。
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
class ProductRelationUpdateIntegrationTest {

    private static final String MAT = "it-kv24-mat";
    private static final String FINISH = "it-kv24-finish";
    private static final String SIZE = "KV24-2.4M";
    private static final String COMPANY_CODE = "IT-KV24-01";

    @Autowired private ProductService productService;
    @Autowired private ProductRepository productRepository;
    @Autowired private ProductMaterialRepository productMaterialRepository;
    @Autowired private ProductFinishRepository productFinishRepository;
    @Autowired private ProductVariantRepository productVariantRepository;
    @Autowired private MaterialRepository materialRepository;
    @Autowired private SurfaceFinishRepository surfaceFinishRepository;

    @BeforeEach
    void seed() {
        ensureMaterial();
        ensureFinish();
    }

    @Test
    @DisplayName("材质/表面处理/规格完全相同地更新 → 不撞唯一键，三组子行都保持一条")
    void updateWithUnchangedRelations_doesNotViolateUniqueKeys() {
        Product product = seedProduct();

        ProductUpdateRequest req = new ProductUpdateRequest();
        req.setVersion(product.getVersion());
        req.setMaterialCodes(List.of(MAT));
        req.setFinishCodes(List.of(FINISH));
        ProductVariantRequest variant = new ProductVariantRequest();
        variant.setSizeText(SIZE);
        variant.setIsDefault(true);
        req.setVariants(List.of(variant));

        productService.updateProduct(product.getId(), req);

        List<ProductMaterial> materials =
                productMaterialRepository.findByProductIdOrderBySortOrderAsc(product.getId());
        assertEquals(1, materials.size(), "材质关联应仍是一条（不是删掉后没插回去）");
        assertEquals(MAT, materials.get(0).getMaterial().getCode());

        List<ProductFinish> finishes =
                productFinishRepository.findByProductIdOrderBySortOrderAsc(product.getId());
        assertEquals(1, finishes.size(), "表面处理关联应仍是一条");
        assertEquals(FINISH, finishes.get(0).getFinish().getCode());

        List<ProductVariant> variants =
                productVariantRepository.findByProductIdOrderBySortOrderAsc(product.getId());
        assertEquals(1, variants.size(), "规格应仍是一条");
        assertEquals(SIZE, variants.get(0).getSizeText());
    }

    /** 幂等：上下文复用 + {@code @BeforeEach} 会重跑，按唯一键认领并重置成初始形态。 */
    private Product seedProduct() {
        Product product = productRepository.findByCompanyCode(COMPANY_CODE).orElseGet(() -> {
            Product p = new Product();
            p.setCompanyCode(COMPANY_CODE);
            p.setInstallationMethod("screw");
            p.setMaterial("");
            p.setSubtype("");
            p.setStatus(Product.STATUS_PUBLISHED);
            p.setCreator("it-kv24");
            p.setVersion(0L);
            p.setCreatedAt(LocalDateTime.now());
            p.setUpdatedAt(LocalDateTime.now());
            return productRepository.save(p);
        });

        productMaterialRepository.deleteByProductId(product.getId());
        productFinishRepository.deleteByProductId(product.getId());
        productVariantRepository.deleteByProductId(product.getId());

        ProductMaterial materialRow = new ProductMaterial();
        materialRow.setProduct(product);
        materialRow.setMaterial(materialRepository.findByCode(MAT).orElseThrow());
        materialRow.setSortOrder(0);
        productMaterialRepository.save(materialRow);

        ProductFinish finishRow = new ProductFinish();
        finishRow.setProduct(product);
        finishRow.setFinish(surfaceFinishRepository.findByCode(FINISH).orElseThrow());
        finishRow.setSortOrder(0);
        productFinishRepository.save(finishRow);

        ProductVariant variantRow = new ProductVariant();
        variantRow.setProduct(product);
        variantRow.setSizeText(SIZE);
        variantRow.setIsDefault(true);
        variantRow.setNeedsReview(false);
        variantRow.setSortOrder(0);
        variantRow.setCreatedAt(LocalDateTime.now());
        productVariantRepository.save(variantRow);

        return product;
    }

    private void ensureMaterial() {
        materialRepository.findByCode(MAT).orElseGet(() -> {
            Material m = new Material();
            m.setCode(MAT);
            m.setName("IT KV24 材质");
            m.setVersion(0L);
            return materialRepository.save(m);
        });
    }

    private void ensureFinish() {
        surfaceFinishRepository.findByCode(FINISH).orElseGet(() -> {
            SurfaceFinish f = new SurfaceFinish();
            f.setCode(FINISH);
            f.setVersion(0L);
            f.setSortOrder(0);
            return surfaceFinishRepository.save(f);
        });
    }
}
