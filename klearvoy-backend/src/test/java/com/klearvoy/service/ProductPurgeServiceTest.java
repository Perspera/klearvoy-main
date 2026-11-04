package com.klearvoy.service;

import com.klearvoy.repository.ProductRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Pageable;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 软删除清理的分页与容错语义（P3：按 id 游标推进，避免删除导致跳行）。
 */
@ExtendWith(MockitoExtension.class)
class ProductPurgeServiceTest {

    /** 与 ProductPurgeService#BATCH_SIZE 一致。 */
    private static final int BATCH_SIZE = 200;

    @Mock
    private ProductRepository productRepository;

    @Mock
    private ProductService productService;

    private ProductPurgeService service() {
        return new ProductPurgeService(productRepository, productService);
    }

    private static List<Long> ids(long from, int count) {
        List<Long> ids = new ArrayList<>(count);
        for (int i = 0; i < count; i++) {
            ids.add(from + i);
        }
        return ids;
    }

    @Test
    @DisplayName("按 id 游标推进：上一批行被删除后不会跳过后续行")
    void purge_cursorDoesNotSkipAfterDeletion() {
        when(productRepository.findDeletedIdsBefore(any(), eq(0L), any(Pageable.class)))
                .thenReturn(ids(1, BATCH_SIZE));
        when(productRepository.findDeletedIdsBefore(any(), eq((long) BATCH_SIZE), any(Pageable.class)))
                .thenReturn(ids(BATCH_SIZE + 1, BATCH_SIZE));
        when(productRepository.findDeletedIdsBefore(any(), eq((long) (BATCH_SIZE * 2)), any(Pageable.class)))
                .thenReturn(List.of());

        service().purgeExpiredProducts();

        // 两批共 400 个都被清掉：游标从 0 → 200 → 400，没有因为删除而偏移。
        verify(productService, times(BATCH_SIZE * 2)).purgeProduct(org.mockito.ArgumentMatchers.anyLong());
    }

    @Test
    @DisplayName("单个产品清理失败不中断同批其它产品")
    void purge_singleFailureDoesNotAbortOthers() {
        when(productRepository.findDeletedIdsBefore(any(), eq(0L), any(Pageable.class)))
                .thenReturn(List.of(1L, 2L, 3L));
        doThrow(new RuntimeException("oss down")).when(productService).purgeProduct(2L);

        assertDoesNotThrow(() -> service().purgeExpiredProducts());

        verify(productService).purgeProduct(1L);
        verify(productService).purgeProduct(3L);
    }
}
