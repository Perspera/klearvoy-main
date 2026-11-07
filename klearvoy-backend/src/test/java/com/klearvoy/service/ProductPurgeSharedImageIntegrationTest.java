package com.klearvoy.service;

import com.klearvoy.entity.FileRecord;
import com.klearvoy.entity.Product;
import com.klearvoy.entity.ProductImage;
import com.klearvoy.repository.FileRepository;
import com.klearvoy.repository.ProductImageRepository;
import com.klearvoy.repository.ProductRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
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
 * 彻底清除必须在删对象前看其它产品（含仍在回收站的）是否还引用同一公共桶 key，
 * 以及 {@code files.file_path} 按同一规则收成的键。
 * 对不上本桶 host 的 URL 既不删，也不算引用。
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
        "aliyun.oss.endpoint=oss-cn-guangzhou.aliyuncs.com",
        "aliyun.oss.access-key-id=test-key",
        "aliyun.oss.access-key-secret=test-secret"
})
class ProductPurgeSharedImageIntegrationTest {

    private static final String PUBLIC_ORIGIN = "https://test-bucket.oss-cn-guangzhou.aliyuncs.com/";
    private static final String SHARED = "images/products/purge-shared.jpg";
    private static final String ONLY = "images/products/purge-only.jpg";
    private static final String RECYCLE = "images/products/purge-recycle.jpg";

    @Autowired
    private ProductService productService;
    @Autowired
    private ProductRepository productRepository;
    @Autowired
    private ProductImageRepository productImageRepository;
    @Autowired
    private FileRepository fileRepository;
    @MockitoBean
    private OssCleanupService ossCleanupService;

    @Test
    @DisplayName("彻底清除：本桶 URL 与相对路径相同则跳过；外链同路径不算引用；最后一个本桶引用者被清除时才删")
    void purgeSkipsObjectStillReferencedAfterNormalization() {
        Product live = saveProduct("IT-PURGE-LIVE", null);
        Product bin = saveProduct("IT-PURGE-BIN", LocalDateTime.now().minusDays(1));
        Product victim = saveProduct("IT-PURGE-VICTIM", LocalDateTime.now());
        Product foreign = saveProduct("IT-PURGE-FOREIGN", LocalDateTime.now().minusDays(2));

        // 在售副本存本桶 URL（带图片处理参数，对象键仍是路径）。回收站里另一条还指着第三张图。
        // 外链产品用同一路径指着 ONLY / SHARED：不能挡住删除，自己被清除时也不能去删公共桶对象。
        saveImage(live, PUBLIC_ORIGIN + SHARED + "?x-oss-process=image/resize,w_200", true);
        saveImage(bin, RECYCLE, true);
        saveImage(victim, SHARED, true);
        saveImage(victim, PUBLIC_ORIGIN + ONLY, false);
        saveImage(victim, "https://Test-Bucket.Oss-Cn-Guangzhou.Aliyuncs.com/" + RECYCLE, false);
        saveImage(victim, "https://cdn.example/" + ONLY, false);
        saveImage(victim, "https://example.com/images/avatar/" + SHARED, false);
        saveImage(foreign, "https://cdn.example/" + ONLY, true);
        saveImage(foreign, "https://example.com/images/products/" + SHARED, false);

        productService.purgeProduct(victim.getId());

        assertTrue(productRepository.findById(victim.getId()).isEmpty(), "被清除的产品行应消失");
        assertEquals(List.of(PUBLIC_ORIGIN + SHARED + "?x-oss-process=image/resize,w_200"), pathsOf(live.getId()));
        assertEquals(List.of(RECYCLE), pathsOf(bin.getId()));
        verify(ossCleanupService, times(1)).afterCommitDelete(ONLY);
        verify(ossCleanupService, never()).afterCommitDelete(SHARED);
        verify(ossCleanupService, never()).afterCommitDelete(RECYCLE);
        verify(ossCleanupService, never()).afterCommitDelete("images/avatar/" + SHARED);
        verify(ossCleanupService, times(1)).afterCommitDelete(anyString());

        productService.purgeProduct(bin.getId());

        assertTrue(productRepository.findById(bin.getId()).isEmpty());
        assertEquals(List.of(PUBLIC_ORIGIN + SHARED + "?x-oss-process=image/resize,w_200"), pathsOf(live.getId()),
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

        productService.purgeProduct(foreign.getId());

        assertTrue(productRepository.findById(foreign.getId()).isEmpty());
        verify(ossCleanupService, times(3)).afterCommitDelete(anyString());
    }

    @Test
    @DisplayName("彻底清除：files.file_path 用同一键规则对上则跳过，外链同路径不挡产品图")
    void purgeSkipsObjectStillReferencedByFileLibrary() {
        Product victim = saveProduct("IT-PURGE-FILE", LocalDateTime.now());
        String video = "videos/products/purge-file.mp4";
        String document = "files/document/purge-file.pdf";
        String free = "images/products/purge-file-free.jpg";
        saveImage(victim, video, true);
        saveImage(victim, document, false);
        saveImage(victim, free, false);
        // 文件库存本桶 URL（带处理参数），产品图存相对键，收成同一个 key 才算仍被引用。
        saveFile(PUBLIC_ORIGIN + video + "?x-oss-process=image/resize,w_10", "videos", "mp4");
        saveFile(document, "document", "pdf");
        // 外链即使路径逐字相同，也不算文件库还在用公共桶对象。
        saveFile("https://cdn.example/" + free, "products", "jpg");

        productService.purgeProduct(victim.getId());

        assertTrue(productRepository.findById(victim.getId()).isEmpty());
        verify(ossCleanupService, never()).afterCommitDelete(video);
        verify(ossCleanupService, never()).afterCommitDelete(document);
        verify(ossCleanupService).afterCommitDelete(free);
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

    private void saveFile(String filePath, String businessType, String suffix) {
        FileRecord record = new FileRecord();
        record.setOriginalName("purge-file." + suffix);
        record.setFileName("purge-file." + suffix);
        record.setFilePath(filePath);
        record.setFileType("application/octet-stream");
        record.setBusinessType(businessType);
        record.setFileSize(1L);
        record.setSuffix(suffix);
        record.setSensitive(false);
        fileRepository.save(record);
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
