package com.klearvoy.service;

import com.klearvoy.dto.request.ProductUpdateRequest;
import com.klearvoy.entity.Product;
import com.klearvoy.exception.OptimisticLockConflictException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.ProductRepository;
import com.klearvoy.repository.SeriesRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;

import java.util.Arrays;
import java.util.Collections;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.*;

/**
 * 删除产品时清理其图片引用的 OSS 对象（DB 删除成功后按对象键调度清理）。
 */
@ExtendWith(MockitoExtension.class)
public class ProductServiceTest {

    @Mock
    private ProductRepository productRepository;

    @Mock
    private SeriesRepository seriesRepository;

    @Mock
    private DictLookupService dictLookupService;

    @Mock
    private OperationLogService logService;

    @Mock
    private OssCleanupService ossCleanupService;

    @InjectMocks
    private ProductService productService;

    private Product productWithImages(Long id) {
        Product p = new Product();
        p.setId(id);
        p.setImagePath("https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/a.jpg");
        p.setImagePaths("[\"images/products/b.jpg\",\"https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/c.jpg\"]");
        return p;
    }

    @Test
    @DisplayName("删除产品：DB 删除后按封面/多图解析出的对象键逐一调度清理")
    void deleteProduct_schedulesOssCleanupForImageKeys() {
        Product product = productWithImages(1L);
        when(productRepository.findById(1L)).thenReturn(Optional.of(product));

        productService.deleteProduct(1L);

        verify(productRepository).deleteById(1L);
        verify(ossCleanupService).afterCommitDelete("images/products/a.jpg");
        verify(ossCleanupService).afterCommitDelete("images/products/b.jpg");
        verify(ossCleanupService).afterCommitDelete("images/products/c.jpg");
    }

    @Test
    @DisplayName("删除不存在的产品 → 抛异常且不触碰 OSS")
    void deleteProduct_notFound_doesNotCleanOss() {
        when(productRepository.findById(999L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> productService.deleteProduct(999L));

        verify(ossCleanupService, never()).afterCommitDelete(anyString());
        verify(productRepository, never()).deleteById(anyLong());
    }

    @Test
    @DisplayName("批量删除：收集所有产品图片对象键并调度清理")
    void batchDeleteProducts_cleansAllImageKeys() {
        Product p1 = productWithImages(1L);
        Product p2 = productWithImages(2L);
        when(productRepository.findAllById(Arrays.asList(1L, 2L))).thenReturn(Arrays.asList(p1, p2));

        productService.batchDeleteProducts(Arrays.asList(1L, 2L));

        verify(productRepository).deleteAllById(Arrays.asList(1L, 2L));
        // 每个产品 3 个键（a/b/c），两个产品共 6 次调度
        verify(ossCleanupService, times(6)).afterCommitDelete(anyString());
    }

    @Test
    @DisplayName("空 id 列表 → 拒绝且无任何清理")
    void batchDeleteProducts_emptyIds_rejected() {
        assertThrows(com.klearvoy.exception.BusinessException.class,
                () -> productService.batchDeleteProducts(Collections.emptyList()));

        verify(ossCleanupService, never()).afterCommitDelete(anyString());
        verify(productRepository, never()).deleteAllById(anyList());
    }

    @Test
    @DisplayName("乐观锁：产品更新提交的版本落后于库中版本 → 409 冲突，且不落库")
    void updateProduct_staleVersionConflicts() {
        Product p = new Product();
        p.setId(1L);
        p.setVersion(2L);
        when(productRepository.findById(1L)).thenReturn(Optional.of(p));

        ProductUpdateRequest req = new ProductUpdateRequest();
        req.setVersion(1L);

        assertThrows(OptimisticLockConflictException.class,
                () -> productService.updateProduct(1L, req));
        verify(productRepository, never()).save(any(Product.class));
    }

    @Test
    @DisplayName("乐观锁：未回传版本号 → 拒绝（可选会让并发保护静默失效）")
    void updateProduct_withoutVersionRejected() {
        Product p = new Product();
        p.setId(1L);
        p.setVersion(0L);
        when(productRepository.findById(1L)).thenReturn(Optional.of(p));

        assertThrows(OptimisticLockConflictException.class,
                () -> productService.updateProduct(1L, new ProductUpdateRequest()));
        verify(productRepository, never()).save(any(Product.class));
    }

    @Test
    @DisplayName("OP-71：getProductsBySeriesId 走分页重载（带 Pageable），不走拉全量的 findBySeriesId(Long)")
    void getProductsBySeriesId_usesPaginatedOverload() {
        Pageable pageable = PageRequest.of(0, 8);
        // 用真实空 Page 而非裸 mock：service 会调用 .map(...)，裸 mock 的 map 默认返回 null
        // 导致断言拿到 null。空 Page 的 map 会返回新的空 Page，链路完整可断言。
        Page<Product> stubPage = new org.springframework.data.domain.PageImpl<>(Collections.emptyList(), pageable, 0);
        when(productRepository.findBySeriesId(7L, pageable)).thenReturn(stubPage);

        var result = productService.getProductsBySeriesId(7L, pageable);

        // 关键断言：分页重载被调，无参（拉全量）重载未被调
        verify(productRepository).findBySeriesId(7L, pageable);
        verify(productRepository, never()).findBySeriesId(7L);
    }
}
