package com.klearvoy.service;

import com.klearvoy.config.CacheNames;
import com.klearvoy.dto.response.DictTranslationResponse;
import com.klearvoy.entity.InstallationMethod;
import com.klearvoy.entity.Material;
import com.klearvoy.entity.MaterialTranslation;
import com.klearvoy.repository.InstallationMethodRepository;
import com.klearvoy.repository.MaterialRepository;
import com.klearvoy.repository.MaterialTranslationRepository;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * 产品列表/详情所需的字典映射。
 *
 * <p>两个用途：
 * <ul>
 *   <li>{@code *NameMap()} 回 code→单列中文名（产品列表的 {@code materialName} /
 *       {@code installationMethodName} 走它，保持既有口径）；</li>
 *   <li>{@code materialTranslations()} 回 {@code materialId → (lang → 条目)}，供产品聚合的
 *       {@code ProductResponse.materials[].translations} 输出多语言。</li>
 * </ul>
 *
 * <p>查询结果与字典列表共用同一缓存（materials / installationMethods），后台增删改字典时由控制器的
 * {@code @CacheEvict(allEntries=true)} 一并清空，无需额外失效点。
 */
@Service
public class DictLookupService {

    private final MaterialRepository materialRepository;
    private final InstallationMethodRepository installationMethodRepository;
    private final MaterialTranslationRepository materialTranslationRepository;

    public DictLookupService(MaterialRepository materialRepository,
                             InstallationMethodRepository installationMethodRepository,
                             MaterialTranslationRepository materialTranslationRepository) {
        this.materialRepository = materialRepository;
        this.installationMethodRepository = installationMethodRepository;
        this.materialTranslationRepository = materialTranslationRepository;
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

    /**
     * 材质多语言条目映射：{@code materialId → (lang → 条目)}（含 {@code review_status}）。
     *
     * <p>供产品列表/详情聚合 {@code ProductResponse.materials[].translations} 使用：一次查询全量
     * {@code material_translations} 按 {@code material_id} 分组，避免逐条 N+1；与字典列表共用
     * {@code materials} 缓存、同失效（后台改材质译文时 {@code @CacheEvict(allEntries=true)} 一并清空）。
     */
    @Cacheable(value = CacheNames.MATERIALS, key = "'translations'")
    public Map<Long, Map<String, DictTranslationResponse>> materialTranslations() {
        Map<Long, Map<String, DictTranslationResponse>> result = new LinkedHashMap<>();
        for (MaterialTranslation row : materialTranslationRepository.findAll()) {
            Long materialId = row.getMaterial() == null ? null : row.getMaterial().getId();
            if (materialId == null) {
                continue;
            }
            result.computeIfAbsent(materialId, k -> new LinkedHashMap<>())
                    .put(row.getLang(), DictTranslationResponse.fromEntity(row));
        }
        return result;
    }
}
