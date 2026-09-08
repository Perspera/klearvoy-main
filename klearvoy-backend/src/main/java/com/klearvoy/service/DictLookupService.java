package com.klearvoy.service;

import com.klearvoy.config.CacheNames;
import com.klearvoy.entity.InstallationMethod;
import com.klearvoy.entity.Material;
import com.klearvoy.repository.InstallationMethodRepository;
import com.klearvoy.repository.MaterialRepository;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;

import java.util.Map;
import java.util.stream.Collectors;

/**
 * 产品列表/详情所需的字典名称映射（code -> name）。
 * 查询结果与字典列表共用同一缓存（materials / installationMethods），
 * 后台增删改字典时由控制器的 @CacheEvict(allEntries=true) 一并清空，无需额外失效点。
 */
@Service
public class DictLookupService {

    private final MaterialRepository materialRepository;
    private final InstallationMethodRepository installationMethodRepository;

    public DictLookupService(MaterialRepository materialRepository,
                             InstallationMethodRepository installationMethodRepository) {
        this.materialRepository = materialRepository;
        this.installationMethodRepository = installationMethodRepository;
    }

    @Cacheable(value = CacheNames.MATERIALS, key = "'nameMap'")
    public Map<String, String> materialNameMap() {
        return materialRepository.findAll().stream()
                .collect(Collectors.toMap(Material::getCode, Material::getName, (a, b) -> a));
    }

    @Cacheable(value = CacheNames.INSTALLATION_METHODS, key = "'nameMap'")
    public Map<String, String> installationMethodNameMap() {
        return installationMethodRepository.findAll().stream()
                .collect(Collectors.toMap(InstallationMethod::getCode, InstallationMethod::getName, (a, b) -> a));
    }
}
