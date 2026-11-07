package com.klearvoy.service;

import com.klearvoy.entity.InstallationMethod;
import com.klearvoy.entity.ProductCategory;
import com.klearvoy.entity.ProductStyle;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.repository.InstallationMethodRepository;
import com.klearvoy.repository.InstallationMethodTranslationRepository;
import com.klearvoy.repository.ProductCategoryRepository;
import com.klearvoy.repository.ProductCategoryTranslationRepository;
import com.klearvoy.repository.ProductRepository;
import com.klearvoy.repository.ProductStyleRepository;
import com.klearvoy.repository.ProductStyleTranslationRepository;
import com.klearvoy.repository.ProductVariantRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * F16：字典删除前的产品引用守卫。
 *
 * <p>V14 把 {@code products.category_id}/{@code products.style_id} 的外键建成
 * {@code ON DELETE SET NULL}，删字典不报错而是静默清空归类；V24 只改了 {@code series_id}。
 * 本测试钉住"计数 > 0 即 400，不再继续删译文/主表行"，以及"计数为 0 时照常删除"。
 */
@ExtendWith(MockitoExtension.class)
class TaxonomyDictDeleteGuardTest {

    @Mock private ProductCategoryRepository categoryRepository;
    @Mock private ProductCategoryTranslationRepository categoryTranslationRepository;
    @Mock private ProductRepository productRepository;
    @Mock private ProductStyleRepository styleRepository;
    @Mock private ProductStyleTranslationRepository styleTranslationRepository;
    @Mock private InstallationMethodRepository installationMethodRepository;
    @Mock private InstallationMethodTranslationRepository installationMethodTranslationRepository;
    @Mock private ProductVariantRepository productVariantRepository;
    @Mock private OperationLogService logService;

    private ProductCategoryService categoryService() {
        return new ProductCategoryService(categoryRepository, categoryTranslationRepository,
                logService, productRepository);
    }

    private ProductStyleService styleService() {
        return new ProductStyleService(styleRepository, styleTranslationRepository,
                logService, productRepository);
    }

    private InstallationMethodService installationMethodService() {
        return new InstallationMethodService(installationMethodRepository,
                installationMethodTranslationRepository, productRepository,
                productVariantRepository, logService);
    }

    @Test
    @DisplayName("类目仍被 3 个产品使用 → 400，且不删译文/主表行")
    void deleteCategoryInUse_rejectedWithCount() {
        when(categoryRepository.existsById(5L)).thenReturn(true);
        when(productRepository.countByCategoryId(5L)).thenReturn(3L);

        BusinessException ex = assertThrows(BusinessException.class,
                () -> categoryService().delete(5L));

        assertEquals("产品类目仍被 3 个产品使用，无法删除", ex.getMessage());
        verify(categoryTranslationRepository, never()).deleteByCategoryId(anyLong());
        verify(categoryRepository, never()).deleteById(anyLong());
    }

    @Test
    @DisplayName("风格系列仍被 1 个产品使用 → 400，且不删译文/主表行")
    void deleteStyleInUse_rejectedWithCount() {
        when(styleRepository.existsById(7L)).thenReturn(true);
        when(productRepository.countByStyleId(7L)).thenReturn(1L);

        BusinessException ex = assertThrows(BusinessException.class,
                () -> styleService().delete(7L));

        assertEquals("风格系列仍被 1 个产品使用，无法删除", ex.getMessage());
        verify(styleTranslationRepository, never()).deleteByStyleId(anyLong());
        verify(styleRepository, never()).deleteById(anyLong());
    }

    @Test
    @DisplayName("安装方式仍被产品/变体使用 → 400（没有外键，不拦就会留下孤 code）")
    void deleteInstallMethodInUse_rejected() {
        InstallationMethod method = new InstallationMethod();
        method.setId(11L);
        method.setCode("SCREW");
        when(installationMethodRepository.findById(11L)).thenReturn(java.util.Optional.of(method));
        when(productRepository.countByInstallationMethod("SCREW")).thenReturn(2L);
        when(productVariantRepository.countByInstallMethodCode("SCREW")).thenReturn(1L);

        BusinessException ex = assertThrows(BusinessException.class,
                () -> installationMethodService().delete(11L));

        assertEquals("安装方式仍被 3 个产品/规格使用，无法删除", ex.getMessage());
        verify(installationMethodTranslationRepository, never()).deleteByMethodId(anyLong());
        verify(installationMethodRepository, never()).deleteById(anyLong());
    }

    @Test
    @DisplayName("无产品引用时照常删除（守卫不误拦）")
    void deleteCategoryNotInUse_proceeds() {
        when(categoryRepository.existsById(9L)).thenReturn(true);
        when(productRepository.countByCategoryId(9L)).thenReturn(0L);

        categoryService().delete(9L);

        verify(categoryTranslationRepository).deleteByCategoryId(9L);
        verify(categoryRepository).deleteById(9L);
        verify(logService).logAfterCommit(eq("DELETE"), eq("PRODUCT_CATEGORY"), eq(9L), any(), anyString());
    }
}
