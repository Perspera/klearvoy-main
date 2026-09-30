package com.klearvoy.service;

import com.klearvoy.config.CacheNames;
import com.klearvoy.dto.response.DictTranslationResponse;
import com.klearvoy.entity.InstallationMethod;
import com.klearvoy.entity.InstallationMethodTranslation;
import com.klearvoy.entity.Material;
import com.klearvoy.entity.MaterialTranslation;
import com.klearvoy.entity.SurfaceFinish;
import com.klearvoy.entity.SurfaceFinishTranslation;
import com.klearvoy.repository.InstallationMethodRepository;
import com.klearvoy.repository.InstallationMethodTranslationRepository;
import com.klearvoy.repository.MaterialRepository;
import com.klearvoy.repository.MaterialTranslationRepository;
import com.klearvoy.repository.SurfaceFinishRepository;
import com.klearvoy.repository.SurfaceFinishTranslationRepository;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * 产品列表/详情所需的字典名称映射（code -> name）。
 *
 * <p>查询结果与字典列表共用同一缓存（materials / installationMethods / surfaceFinishes），
 * 后台增删改字典时由控制器的 {@code @CacheEvict(allEntries=true)} 一并清空，无需额外失效点。
 *
 * <p><b>多语言（V13/V15 起）</b>：材质/安装方式原表只有单列中文 {@code name}（兼容保留），
 * 多语言内容住在 {@code material_translations} / {@code installation_method_translations}；
 * 表面处理主表无名称列，名称全在 {@code surface_finish_translations}。
 * {@code *NameMap()} 仍回单列中文（产品列表的 {@code materialName}/{@code installationMethodName}
 * 走它，保持既有口径）；{@code *NameTranslationsMap()} 回 code→(lang→名称)，供产品聚合与字典端点
 * 输出多语言。
 */
@Service
public class DictLookupService {

    private final MaterialRepository materialRepository;
    private final InstallationMethodRepository installationMethodRepository;
    private final SurfaceFinishRepository surfaceFinishRepository;
    private final MaterialTranslationRepository materialTranslationRepository;
    private final InstallationMethodTranslationRepository installationMethodTranslationRepository;
    private final SurfaceFinishTranslationRepository surfaceFinishTranslationRepository;

    public DictLookupService(MaterialRepository materialRepository,
                             InstallationMethodRepository installationMethodRepository,
                             SurfaceFinishRepository surfaceFinishRepository,
                             MaterialTranslationRepository materialTranslationRepository,
                             InstallationMethodTranslationRepository installationMethodTranslationRepository,
                             SurfaceFinishTranslationRepository surfaceFinishTranslationRepository) {
        this.materialRepository = materialRepository;
        this.installationMethodRepository = installationMethodRepository;
        this.surfaceFinishRepository = surfaceFinishRepository;
        this.materialTranslationRepository = materialTranslationRepository;
        this.installationMethodTranslationRepository = installationMethodTranslationRepository;
        this.surfaceFinishTranslationRepository = surfaceFinishTranslationRepository;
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

    /**
     * 材质多语言映射：code → (lang → 名称)。
     *
     * <p>从 {@code material_translations} 装载（{@code material_id} 关联主表拿 code）。
     * 一次查询全量，避免逐条 N+1；与字典列表共用 {@code materials} 缓存、同失效。
     */
    @Cacheable(value = CacheNames.MATERIALS, key = "'nameTranslationsMap'")
    public Map<String, Map<String, String>> materialNameTranslationsMap() {
        Map<Long, String> codeById = materialRepository.findAll().stream()
                .collect(Collectors.toMap(Material::getId, Material::getCode, (a, b) -> a));
        Map<String, Map<String, String>> result = new LinkedHashMap<>();
        for (MaterialTranslation row : materialTranslationRepository.findAll()) {
            String code = codeById.get(row.getMaterial().getId());
            if (code == null) {
                continue;
            }
            result.computeIfAbsent(code, k -> new LinkedHashMap<>()).put(row.getLang(), row.getName());
        }
        return result;
    }

    /**
     * 安装方式多语言映射：code → (lang → 名称)。装载方式同 {@link #materialNameTranslationsMap()}。
     */
    @Cacheable(value = CacheNames.INSTALLATION_METHODS, key = "'nameTranslationsMap'")
    public Map<String, Map<String, String>> installationMethodNameTranslationsMap() {
        Map<Long, String> codeById = installationMethodRepository.findAll().stream()
                .collect(Collectors.toMap(InstallationMethod::getId, InstallationMethod::getCode, (a, b) -> a));
        Map<String, Map<String, String>> result = new LinkedHashMap<>();
        for (InstallationMethodTranslation row : installationMethodTranslationRepository.findAll()) {
            String code = codeById.get(row.getMethod().getId());
            if (code == null) {
                continue;
            }
            result.computeIfAbsent(code, k -> new LinkedHashMap<>()).put(row.getLang(), row.getName());
        }
        return result;
    }

    /**
     * 表面处理/颜色多语言映射：code → (lang → 名称)。
     *
     * <p>{@code surface_finishes} 主表无名称列，名称全在 {@code surface_finish_translations}。
     * 与字典列表共用 {@code surfaceFinishes} 缓存、同失效。
     */
    @Cacheable(value = CacheNames.SURFACE_FINISHES, key = "'nameTranslationsMap'")
    public Map<String, Map<String, String>> surfaceFinishNameTranslationsMap() {
        Map<Long, String> codeById = surfaceFinishRepository.findAll().stream()
                .collect(Collectors.toMap(SurfaceFinish::getId, SurfaceFinish::getCode, (a, b) -> a));
        Map<String, Map<String, String>> result = new LinkedHashMap<>();
        for (SurfaceFinishTranslation row : surfaceFinishTranslationRepository.findAll()) {
            String code = codeById.get(row.getFinish().getId());
            if (code == null) {
                continue;
            }
            result.computeIfAbsent(code, k -> new LinkedHashMap<>()).put(row.getLang(), row.getName());
        }
        return result;
    }
}
