package com.klearvoy.config;

import com.klearvoy.controller.InstallationMethodController;
import com.klearvoy.controller.MaterialController;
import com.klearvoy.controller.ProductCategoryController;
import com.klearvoy.controller.ProductStyleController;
import com.klearvoy.controller.SeriesController;
import com.klearvoy.controller.SurfaceFinishController;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;

import java.lang.annotation.Annotation;
import java.lang.reflect.Method;
import java.util.Arrays;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/**
 * 字典缓存一致性：列表端点带 {@code @Cacheable}，写端点（增/改/删）必须带
 * {@code @CacheEvict(allEntries=true)} 且缓存名一致，保证写后列表立即可见。
 */
public class CacheEvictionAnnotationTest {

    private static final Map<Class<?>, String> CACHE_BY_CONTROLLER = Map.of(
            SeriesController.class, CacheNames.SERIES,
            MaterialController.class, CacheNames.MATERIALS,
            InstallationMethodController.class, CacheNames.INSTALLATION_METHODS,
            // T03 新增的三个字典控制器：与上面三个同范式（公开读 @Cacheable + 写 @CacheEvict(allEntries)）。
            ProductCategoryController.class, CacheNames.PRODUCT_CATEGORIES,
            ProductStyleController.class, CacheNames.PRODUCT_STYLES,
            SurfaceFinishController.class, CacheNames.SURFACE_FINISHES
    );

    @Test
    @DisplayName("六个字典控制器：写方法均带 @CacheEvict(allEntries=true) 且缓存名一致")
    void dictWriteMethods_carryCacheEvictWithAllEntries() {
        for (Map.Entry<Class<?>, String> entry : CACHE_BY_CONTROLLER.entrySet()) {
            for (Method method : entry.getKey().getDeclaredMethods()) {
                if (isWriteMapping(method)) {
                    CacheEvict evict = method.getAnnotation(CacheEvict.class);
                    assertNotNull(evict, () -> "写方法缺少 @CacheEvict：" + entry.getKey().getSimpleName() + "#" + method.getName());
                    assertEquals(entry.getValue(), evict.value()[0],
                            () -> "缓存名不匹配：" + entry.getKey().getSimpleName() + "#" + method.getName());
                    assertTrue(evict.allEntries(),
                            () -> "应清空整个缓存：" + entry.getKey().getSimpleName() + "#" + method.getName());
                }
            }
        }
    }

    @Test
    @DisplayName("六个字典控制器：公开读方法带 @Cacheable 且缓存名一致；管理端读**不得**缓存")
    void dictReadMethods_carryCacheableWithMatchingName() {
        for (Map.Entry<Class<?>, String> entry : CACHE_BY_CONTROLLER.entrySet()) {
            for (Method method : entry.getKey().getDeclaredMethods()) {
                if (!method.isAnnotationPresent(GetMapping.class)) {
                    continue;
                }
                if (isAdminRead(method)) {
                    // 管理端读（G1 的 `/admin/list`）要**实时**反映校对状态，且其数据含 draft、
                    // 与公开读"过滤后"的缓存语义相反——两者**绝不能**共用同一份缓存。
                    // 故管理端读必须**不带** @Cacheable（带上就会读到公开读塞进去的过滤结果）。
                    assertNull(method.getAnnotation(Cacheable.class),
                            () -> "管理端读不应带 @Cacheable：" + entry.getKey().getSimpleName() + "#" + method.getName());
                    continue;
                }
                Cacheable cacheable = method.getAnnotation(Cacheable.class);
                assertNotNull(cacheable,
                        () -> "公开读方法缺少 @Cacheable：" + entry.getKey().getSimpleName() + "#" + method.getName());
                assertEquals(entry.getValue(), cacheable.value()[0],
                        () -> "读缓存名与写方法不一致：" + entry.getKey().getSimpleName() + "#" + method.getName());
            }
        }
    }

    @Test
    @DisplayName("守卫自身有效：确实扫到了 6 个控制器 × 3 个写方法 × 1 个公开读")
    void guardActuallySeesEveryControllerAndMapping() {
        // 上面两条是"对每个扫到的方法断言"——扫不到就全绿。这里把覆盖面本身钉住：
        // 控制器改名/迁移包、或写方法被合并时，守卫的覆盖面变了，必须显式确认而不是静默变窄。
        assertEquals(6, CACHE_BY_CONTROLLER.size(), "字典控制器数量变了：新增/改名后要同步这张表，否则本守卫会空转");
        for (Map.Entry<Class<?>, String> entry : CACHE_BY_CONTROLLER.entrySet()) {
            long writes = Arrays.stream(entry.getKey().getDeclaredMethods()).filter(this::isWriteMapping).count();
            long publicReads = Arrays.stream(entry.getKey().getDeclaredMethods())
                    .filter(m -> m.isAnnotationPresent(GetMapping.class))
                    .filter(m -> !isAdminRead(m))
                    .count();
            assertEquals(3, writes, entry.getKey().getSimpleName() + " 的写方法不是 3 个（POST/PUT/DELETE）——"
                    + "数量变化本身不一定错，但守卫的覆盖面变了，必须显式确认");
            assertEquals(1, publicReads, entry.getKey().getSimpleName() + " 的公开读方法不是 1 个");
        }
        // G1：SeriesController 新增了 1 个管理端读（`GET /api/series/admin/list`，含 draft、不缓存）。
        // 它是 series 特有的（products/news/cases 的管理端读在各自控制器里，不在本守卫范围内）。
        long seriesAdminReads = Arrays.stream(SeriesController.class.getDeclaredMethods())
                .filter(this::isAdminRead)
                .count();
        assertEquals(1, seriesAdminReads,
                "SeriesController 的管理端读方法数量变了（G1 的 /admin/list）——数量变化本身不一定错，"
                        + "但守卫的覆盖面变了，必须显式确认");
    }

    private boolean isWriteMapping(Method method) {
        return method.isAnnotationPresent(PostMapping.class)
                || method.isAnnotationPresent(PutMapping.class)
                || method.isAnnotationPresent(DeleteMapping.class);
    }

    /** GET 且路径以 {@code /admin} 开头 = 管理端读（含 draft、必须不缓存）。 */
    private boolean isAdminRead(Method method) {
        GetMapping mapping = method.getAnnotation(GetMapping.class);
        if (mapping == null) {
            return false;
        }
        for (String path : mapping.value()) {
            if (path.startsWith("/admin")) {
                return true;
            }
        }
        return false;
    }
}
