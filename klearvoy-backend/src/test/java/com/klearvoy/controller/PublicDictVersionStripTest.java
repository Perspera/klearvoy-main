package com.klearvoy.controller;

import com.klearvoy.dto.response.DictResponse;
import com.klearvoy.dto.response.ProductCategoryResponse;
import com.klearvoy.dto.response.ProductStyleResponse;
import com.klearvoy.dto.response.SeriesResponse;
import com.klearvoy.dto.response.SurfaceFinishResponse;
import com.klearvoy.service.InstallationMethodService;
import com.klearvoy.service.MaterialService;
import com.klearvoy.service.ProductCategoryService;
import com.klearvoy.service.ProductStyleService;
import com.klearvoy.service.SeriesService;
import com.klearvoy.service.SurfaceFinishService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Map;
import java.util.function.Supplier;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.Mockito.when;

/**
 * 六个字典的公开列表不得带回乐观锁 {@code version}，管理端 {@code /admin/list} 必须保留。
 *
 * <p>新闻/案例公开读已经这么做。字典页更新靠回传 {@code version} 才能 409；
 * 材质和安装方式的管理端列表因此必须继续带版本号。
 */
@ExtendWith(MockitoExtension.class)
class PublicDictVersionStripTest {

    private static final long VERSION = 4L;

    @Mock private SeriesService seriesService;
    @Mock private ProductCategoryService categoryService;
    @Mock private ProductStyleService styleService;
    @Mock private SurfaceFinishService finishService;
    @Mock private MaterialService materialService;
    @Mock private InstallationMethodService installationMethodService;

    private SeriesController seriesController;
    private ProductCategoryController categoryController;
    private ProductStyleController styleController;
    private SurfaceFinishController finishController;
    private MaterialController materialController;
    private InstallationMethodController installationMethodController;

    @BeforeEach
    void setUp() {
        seriesController = new SeriesController(seriesService);
        categoryController = new ProductCategoryController(categoryService);
        styleController = new ProductStyleController(styleService);
        finishController = new SurfaceFinishController(finishService);
        materialController = new MaterialController(materialService);
        installationMethodController = new InstallationMethodController(installationMethodService);
    }

    @Test
    @DisplayName("系列：公开读 version 为 null，管理端列表仍是原值")
    void series() {
        when(seriesService.getAll()).thenAnswer(inv -> java.util.List.of(
                new SeriesResponse(1L, "one-bar", VERSION, Map.of())));
        assertPublicNullAdminKept(
                () -> seriesController.getAll().getBody().getData().get(0).getVersion(),
                () -> seriesController.listAllAdmin().getBody().getData().get(0).getVersion(),
                "系列");
        assertEquals("one-bar", seriesController.getAll().getBody().getData().get(0).getSlug());
    }

    @Test
    @DisplayName("类目：公开读 version 为 null，管理端列表仍是原值")
    void category() {
        when(categoryService.getAll()).thenAnswer(inv -> java.util.List.of(
                new ProductCategoryResponse(1L, "HANDLE", 0, VERSION, Map.of())));
        assertPublicNullAdminKept(
                () -> categoryController.getAll().getBody().getData().get(0).getVersion(),
                () -> categoryController.listAllAdmin().getBody().getData().get(0).getVersion(),
                "类目");
        assertEquals("HANDLE", categoryController.getAll().getBody().getData().get(0).getCode());
    }

    @Test
    @DisplayName("风格：公开读 version 为 null，管理端列表仍是原值")
    void style() {
        when(styleService.getAll()).thenAnswer(inv -> java.util.List.of(
                new ProductStyleResponse(1L, "MODERN", 0, VERSION, Map.of())));
        assertPublicNullAdminKept(
                () -> styleController.getAll().getBody().getData().get(0).getVersion(),
                () -> styleController.listAllAdmin().getBody().getData().get(0).getVersion(),
                "风格");
    }

    @Test
    @DisplayName("表面处理：公开读 version 为 null，管理端列表仍是原值")
    void finish() {
        when(finishService.getAll()).thenAnswer(inv -> java.util.List.of(
                new SurfaceFinishResponse(1L, "GOLD", 0, VERSION, Map.of())));
        assertPublicNullAdminKept(
                () -> finishController.getAll().getBody().getData().get(0).getVersion(),
                () -> finishController.listAllAdmin().getBody().getData().get(0).getVersion(),
                "表面处理");
    }

    @Test
    @DisplayName("材质：公开读 version 为 null，管理端列表仍是原值")
    void material() {
        when(materialService.getAll()).thenAnswer(inv -> java.util.List.of(
                new DictResponse(1L, "SS", "不锈钢", VERSION)));
        assertPublicNullAdminKept(
                () -> materialController.getAll().getBody().getData().get(0).getVersion(),
                () -> materialController.listAllAdmin().getBody().getData().get(0).getVersion(),
                "材质");
        assertEquals("不锈钢", materialController.listAllAdmin().getBody().getData().get(0).getName());
    }

    @Test
    @DisplayName("安装方式：公开读 version 为 null，管理端列表仍是原值")
    void installationMethod() {
        when(installationMethodService.getAll()).thenAnswer(inv -> java.util.List.of(
                new DictResponse(1L, "SCREW", "螺丝固定", VERSION)));
        assertPublicNullAdminKept(
                () -> installationMethodController.getAll().getBody().getData().get(0).getVersion(),
                () -> installationMethodController.listAllAdmin().getBody().getData().get(0).getVersion(),
                "安装方式");
    }

    private static void assertPublicNullAdminKept(Supplier<Long> publicVersion,
                                                   Supplier<Long> adminVersion,
                                                   String label) {
        assertNull(publicVersion.get(), label + "公开读不得带回 version");
        Long kept = adminVersion.get();
        assertNotNull(kept, label + "管理端列表必须带回 version");
        assertEquals(VERSION, kept);
    }
}
