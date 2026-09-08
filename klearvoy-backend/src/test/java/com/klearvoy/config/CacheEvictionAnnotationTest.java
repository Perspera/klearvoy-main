package com.klearvoy.config;

import com.klearvoy.controller.InstallationMethodController;
import com.klearvoy.controller.MaterialController;
import com.klearvoy.controller.SeriesController;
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
            InstallationMethodController.class, CacheNames.INSTALLATION_METHODS
    );

    @Test
    @DisplayName("三个字典控制器：写方法均带 @CacheEvict(allEntries=true) 且缓存名一致")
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
    @DisplayName("三个字典控制器：读方法带 @Cacheable 且缓存名与写方法一致")
    void dictReadMethods_carryCacheableWithMatchingName() {
        for (Map.Entry<Class<?>, String> entry : CACHE_BY_CONTROLLER.entrySet()) {
            for (Method method : entry.getKey().getDeclaredMethods()) {
                if (method.isAnnotationPresent(GetMapping.class)) {
                    Cacheable cacheable = method.getAnnotation(Cacheable.class);
                    assertNotNull(cacheable,
                            () -> "读方法缺少 @Cacheable：" + entry.getKey().getSimpleName() + "#" + method.getName());
                    assertEquals(entry.getValue(), cacheable.value()[0],
                            () -> "读缓存名与写方法不一致：" + entry.getKey().getSimpleName() + "#" + method.getName());
                }
            }
        }
    }

    private boolean isWriteMapping(Method method) {
        return method.isAnnotationPresent(PostMapping.class)
                || method.isAnnotationPresent(PutMapping.class)
                || method.isAnnotationPresent(DeleteMapping.class);
    }
}
