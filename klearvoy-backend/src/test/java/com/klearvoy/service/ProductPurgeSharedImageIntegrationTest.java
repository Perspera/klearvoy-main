package com.klearvoy.service;

import com.klearvoy.entity.Product;
import com.klearvoy.entity.ProductImage;
import com.klearvoy.repository.ProductImageRepository;
import com.klearvoy.repository.ProductRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.test.context.TestPropertySource;

import java.time.LocalDateTime;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

/**
 * 复制产品只复制 {@code product_images.image_path}，与原产品共用 OSS 对象。
 * 彻底清除必须在删对象前看其它产品（含仍在回收站的）规范化后是否还引用同一 key。
 *
 * <p>用真实库而不是 mock 仓储：JPQL 若误滤 {@code deleted_at}，或把本产品自己的行算进去，
 * 单元测试的桩看不出来。OSS 本身不连，只验证 {@link OssCleanupService#afterCommitDelete} 被谁调用。
 */
@SpringBootTest
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_purge;MODE=MySQL;DB_CLOSE_DELAY=-1",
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
class ProductPurgeSharedImageIntegrationTest {

    private static final String SHARED = "images/products/purge-shared.jpg";
    private static final String ONLY = "images/products/purge-only.jpg";
    private static final String RECYCLE = "images/products/purge-recycle.jpg";

    @Autowired
    private ProductService productService;
    @Autowired
    private ProductRepository productRepository;
    @Autowired
    private ProductImageRepository productImageRepository;
    @MockBean
    private OssCleanupService ossCleanupService;

    @Test
    @DisplayName("彻底清除：URL 与相对路径规范化后相同则跳过；回收站里的引用也算；最后一个引用者被清除时才删")
    void purgeSkipsObjectStillReferencedAfterNormalization() {
        Product live = saveProduct("IT-PURGE-LIVE", null);
        Product bin = saveProduct("IT-PURGE-BIN", LocalDateTime.now().minusDays(1));
        Product victim = saveProduct("IT-PURGE-VICTIM", LocalDateTime.now());

        // 在售副本存完整 URL，被清除的产品存相对路径。回收站里另一条产品还指着第三张图。
        saveImage(live, "https://klearvoy.oss-cn-guangzhou.aliyuncs.com/" + SHARED, true);
        saveImage(bin, RECYCLE, true);
        saveImage(victim, SHARED, true);
        saveImage(victim, "https://cdn.example/" + ONLY, false);
        saveImage(victim, "https://klearvoy.oss-cn-guangzhou.aliyuncs.com/" + RECYCLE, false);

        productService.purgeProduct(victim.getId());

        assertTrue(productRepository.findById(victim.getId()).isEmpty(), "被清除的产品行应消失");
        assertEquals(List.of("https://klearvoy.oss-cn-guangzhou.aliyuncs.com/" + SHARED), pathsOf(live.getId()));
        assertEquals(List.of(RECYCLE), pathsOf(bin.getId()));
        verify(ossCleanupService, times(1)).afterCommitDelete(ONLY);
        verify(ossCleanupService, never()).afterCommitDelete(SHARED);
        verify(ossCleanupService, never()).afterCommitDelete(RECYCLE);
        verify(ossCleanupService, times(1)).afterCommitDelete(anyString());

        productService.purgeProduct(bin.getId());

        assertTrue(productRepository.findById(bin.getId()).isEmpty());
        assertEquals(List.of("https://klearvoy.oss-cn-guangzhou.aliyuncs.com/" + SHARED), pathsOf(live.getId()),
                "在售产品的图不能跟着回收站里的产品一起被删");
        verify(ossCleanupService, times(1)).afterCommitDelete(RECYCLE);
        verify(ossCleanupService, never()).afterCommitDelete(SHARED);

        live.setDeletedAt(LocalDateTime.now());
        productRepository.save(live);
        productService.purgeProduct(live.getId());

        assertTrue(productRepository.findById(live.getId()).isEmpty());
        assertTrue(productImageRepository.findByProductIdOrderByIsCoverDescSortOrderAsc(live.getId()).isEmpty());
        verify(ossCleanupService, times(1)).afterCommitDelete(SHARED);
        verify(ossCleanupService, times(1)).afterCommitDelete(ONLY);
        verify(ossCleanupService, times(1)).afterCommitDelete(RECYCLE);
    }

    private List<String> pathsOf(Long productId) {
        return productImageRepository.findByProductIdOrderByIsCoverDescSortOrderAsc(productId).stream()
                .map(ProductImage::getImagePath)
                .toList();
    }

    private Product saveProduct(String code, LocalDateTime deletedAt) {
        Product product = new Product();
        product.setCompanyCode(code);
        product.setInstallationMethod("screw");
        product.setMaterial("");
        product.setCreator("it-purge");
        product.setStatus(Product.STATUS_PUBLISHED);
        product.setVersion(0L);
        product.setDeletedAt(deletedAt);
        return productRepository.save(product);
    }

    private void saveImage(Product product, String path, boolean cover) {
        ProductImage image = new ProductImage();
        image.setProduct(product);
        image.setImagePath(path);
        image.setIsCover(cover);
        image.setSortOrder(cover ? 0 : 1);
        productImageRepository.save(image);
    }
}
