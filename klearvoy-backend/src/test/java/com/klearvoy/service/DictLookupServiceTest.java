package com.klearvoy.service;

import com.klearvoy.config.CacheNames;
import com.klearvoy.entity.InstallationMethod;
import com.klearvoy.entity.Material;
import com.klearvoy.repository.InstallationMethodRepository;
import com.klearvoy.repository.InstallationMethodTranslationRepository;
import com.klearvoy.repository.MaterialRepository;
import com.klearvoy.repository.MaterialTranslationRepository;
import com.klearvoy.repository.SurfaceFinishRepository;
import com.klearvoy.repository.SurfaceFinishTranslationRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.cache.annotation.Cacheable;

import java.lang.reflect.Method;
import java.util.Arrays;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

/**
 * 产品字典名称映射查询：code->name 映射正确，且方法带 @Cacheable（与字典列表同缓存、
 * 同失效——写接口 allEntries 清空即可覆盖）。
 */
@ExtendWith(MockitoExtension.class)
public class DictLookupServiceTest {

    @Mock
    private MaterialRepository materialRepository;

    @Mock
    private InstallationMethodRepository installationMethodRepository;

    @Mock
    private MaterialTranslationRepository materialTranslationRepository;

    @Mock
    private InstallationMethodTranslationRepository installationMethodTranslationRepository;

    @Mock
    private SurfaceFinishRepository surfaceFinishRepository;

    @Mock
    private SurfaceFinishTranslationRepository surfaceFinishTranslationRepository;

    private DictLookupService service() {
        return new DictLookupService(materialRepository, installationMethodRepository,
                surfaceFinishRepository, materialTranslationRepository,
                installationMethodTranslationRepository, surfaceFinishTranslationRepository);
    }

    @Test
    @DisplayName("材质 code->name 映射正确")
    void materialNameMap_mapsCodesToNames() {
        Material za = new Material();
        za.setCode("ZA");
        za.setName("锌合金");
        Material ss = new Material();
        ss.setCode("SS");
        ss.setName("不锈钢");
        when(materialRepository.findAll()).thenReturn(Arrays.asList(za, ss));

        Map<String, String> map = service().materialNameMap();

        assertEquals(2, map.size());
        assertEquals("锌合金", map.get("ZA"));
        assertEquals("不锈钢", map.get("SS"));
    }

    @Test
    @DisplayName("安装方式 code->name 映射正确")
    void installationMethodNameMap_mapsCodesToNames() {
        InstallationMethod lm = new InstallationMethod();
        lm.setCode("LM");
        lm.setName("螺钉安装");
        when(installationMethodRepository.findAll()).thenReturn(Arrays.asList(lm));

        Map<String, String> map = service().installationMethodNameMap();

        assertEquals("螺钉安装", map.get("LM"));
    }

    @Test
    @DisplayName("映射方法带 @Cacheable 且指向与字典列表相同的缓存")
    void nameMapMethods_areCacheable() throws Exception {
        Method material = DictLookupService.class.getMethod("materialNameMap");
        Cacheable materialCache = material.getAnnotation(Cacheable.class);
        assertNotNull(materialCache);
        assertEquals(CacheNames.MATERIALS, materialCache.value()[0]);

        Method installation = DictLookupService.class.getMethod("installationMethodNameMap");
        Cacheable installationCache = installation.getAnnotation(Cacheable.class);
        assertNotNull(installationCache);
        assertEquals(CacheNames.INSTALLATION_METHODS, installationCache.value()[0]);
    }
}
