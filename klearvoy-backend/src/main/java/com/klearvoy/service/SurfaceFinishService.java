package com.klearvoy.service;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.common.SupportedLangs;
import com.klearvoy.common.VersionGuard;
import com.klearvoy.dto.request.TaxonomyDictRequest;
import com.klearvoy.dto.request.TaxonomyTranslationRequest;
import com.klearvoy.dto.response.SurfaceFinishResponse;
import com.klearvoy.dto.response.SurfaceFinishTranslationResponse;
import com.klearvoy.entity.SurfaceFinish;
import com.klearvoy.entity.SurfaceFinishTranslation;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.SurfaceFinishRepository;
import com.klearvoy.repository.SurfaceFinishTranslationRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

/**
 * 表面处理 / 颜色字典服务（与颜色合并为同一维度，PRD R5）。
 *
 * <p>与 {@link ProductCategoryService} 同一范式：主表只持 {@code code} + {@code sort_order}，
 * 名称在 {@code surface_finish_translations}。产品侧通过 {@code product_finishes} 多对多引用。
 */
@Service
public class SurfaceFinishService {

    private final SurfaceFinishRepository repository;
    private final SurfaceFinishTranslationRepository translationRepository;
    private final OperationLogService logService;

    public SurfaceFinishService(SurfaceFinishRepository repository,
                                SurfaceFinishTranslationRepository translationRepository,
                                OperationLogService logService) {
        this.repository = repository;
        this.translationRepository = translationRepository;
        this.logService = logService;
    }

    // ==================== 读 ====================

    public List<SurfaceFinishResponse> getAll() {
        List<SurfaceFinish> all = repository.findAllByOrderBySortOrderAscIdAsc();
        Map<Long, Map<String, SurfaceFinishTranslationResponse>> translations = loadTranslations(all);
        return all.stream()
                .map(f -> SurfaceFinishResponse.fromEntity(f,
                        translations.getOrDefault(f.getId(), Collections.emptyMap())))
                .collect(Collectors.toList());
    }

    public SurfaceFinishResponse getById(Long id) {
        SurfaceFinish entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("表面处理", "id", id));
        return SurfaceFinishResponse.fromEntity(entity, translationsOf(entity));
    }

    // ==================== 写 ====================

    @Transactional
    public SurfaceFinishResponse create(TaxonomyDictRequest request) {
        String code = normalizeCode(request.getCode());
        if (code == null) {
            throw new BusinessException("表面处理编码不能为空");
        }
        if (repository.existsByCode(code)) {
            throw new BusinessException("表面处理编码已存在：" + code);
        }
        validateForCreate(request.getTranslations());

        SurfaceFinish entity = new SurfaceFinish();
        entity.setCode(code);
        entity.setSortOrder(request.getSortOrder() == null ? 0 : request.getSortOrder());
        SurfaceFinish saved = repository.save(entity);
        applyTranslations(saved, request.getTranslations());

        Map<String, SurfaceFinishTranslationResponse> translations = translationsOf(saved);
        String name = displayName(translations);
        logService.log("CREATE", "SURFACE_FINISH", saved.getId(), name, "创建表面处理：" + name);
        return SurfaceFinishResponse.fromEntity(saved, translations);
    }

    @Transactional
    public SurfaceFinishResponse update(Long id, TaxonomyDictRequest request) {
        SurfaceFinish entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("表面处理", "id", id));
        VersionGuard.requireMatch(request.getVersion(), entity.getVersion());
        validateForUpdate(request.getTranslations());

        if (request.getCode() != null) {
            String code = normalizeCode(request.getCode());
            if (code == null) {
                throw new BusinessException("表面处理编码不能为空");
            }
            if (!code.equals(entity.getCode()) && repository.existsByCode(code)) {
                throw new BusinessException("表面处理编码已存在：" + code);
            }
            entity.setCode(code);
        }
        if (request.getSortOrder() != null) {
            entity.setSortOrder(request.getSortOrder());
        }

        SurfaceFinish saved = repository.save(entity);
        applyTranslations(saved, request.getTranslations());

        Map<String, SurfaceFinishTranslationResponse> translations = translationsOf(saved);
        String name = displayName(translations);
        logService.log("UPDATE", "SURFACE_FINISH", saved.getId(), name, "更新表面处理：" + name);
        return SurfaceFinishResponse.fromEntity(saved, translations);
    }

    @Transactional
    public void delete(Long id) {
        if (!repository.existsById(id)) {
            throw new ResourceNotFoundException("表面处理", "id", id);
        }
        translationRepository.deleteByFinishId(id);
        repository.deleteById(id);
        logService.log("DELETE", "SURFACE_FINISH", id, null, "删除表面处理 (ID: " + id + ")");
    }

    // ==================== 译文装载 / 组装 ====================

    private Map<Long, Map<String, SurfaceFinishTranslationResponse>> loadTranslations(
            Collection<SurfaceFinish> finishes) {
        if (finishes == null || finishes.isEmpty()) {
            return Collections.emptyMap();
        }
        List<Long> ids = finishes.stream().map(SurfaceFinish::getId).filter(Objects::nonNull).toList();
        if (ids.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<Long, Map<String, SurfaceFinishTranslationResponse>> grouped = new HashMap<>();
        for (SurfaceFinishTranslation row : translationRepository.findByFinishIdIn(ids)) {
            grouped.computeIfAbsent(row.getFinish().getId(), k -> new LinkedHashMap<>())
                    .put(row.getLang(), SurfaceFinishTranslationResponse.fromEntity(row));
        }
        return grouped;
    }

    private Map<String, SurfaceFinishTranslationResponse> translationsOf(SurfaceFinish finish) {
        return loadTranslations(List.of(finish)).getOrDefault(finish.getId(), Collections.emptyMap());
    }

    private String displayName(Map<String, SurfaceFinishTranslationResponse> translations) {
        for (String lang : List.of("zh", "en")) {
            SurfaceFinishTranslationResponse entry = translations.get(lang);
            if (entry != null && entry.getName() != null && !entry.getName().isBlank()) {
                return entry.getName();
            }
        }
        return "(未命名)";
    }

    // ==================== 译文写入（upsert / 删除）====================

    private void validateLangs(Map<String, TaxonomyTranslationRequest> translations) {
        if (translations == null) {
            return;
        }
        for (String lang : translations.keySet()) {
            if (!SupportedLangs.isSupported(lang)) {
                throw new BusinessException("不支持的语言代码：" + lang);
            }
        }
    }

    private boolean hasBlankName(Map<String, TaxonomyTranslationRequest> translations, String lang) {
        if (translations == null) {
            return true;
        }
        TaxonomyTranslationRequest entry = translations.get(lang);
        return entry == null || entry.getName() == null || entry.getName().isBlank();
    }

    private void validateForCreate(Map<String, TaxonomyTranslationRequest> translations) {
        validateLangs(translations);
        if (hasBlankName(translations, "zh")) {
            throw new BusinessException("表面处理中文名称不能为空");
        }
    }

    private void validateForUpdate(Map<String, TaxonomyTranslationRequest> translations) {
        validateLangs(translations);
        if (translations == null) {
            return;
        }
        if (translations.containsKey("zh") && hasBlankName(translations, "zh")) {
            throw new BusinessException("表面处理中文名称不能为空（不可清空）");
        }
        if (translations.containsKey("en") && hasBlankName(translations, "en")) {
            throw new BusinessException("表面处理英文名称不能为空（不可清空）");
        }
    }

    private void applyTranslations(SurfaceFinish finish, Map<String, TaxonomyTranslationRequest> requested) {
        if (requested == null || requested.isEmpty()) {
            return;
        }
        Map<String, SurfaceFinishTranslation> existing = translationRepository.findByFinishId(finish.getId())
                .stream()
                .collect(Collectors.toMap(SurfaceFinishTranslation::getLang, t -> t, (a, b) -> a, LinkedHashMap::new));

        for (Map.Entry<String, TaxonomyTranslationRequest> entry : requested.entrySet()) {
            String lang = entry.getKey();
            TaxonomyTranslationRequest req = entry.getValue();
            String name = (req == null || req.getName() == null) ? "" : req.getName().trim();
            SurfaceFinishTranslation row = existing.get(lang);

            if (name.isEmpty()) {
                if (row != null) {
                    translationRepository.delete(row);
                }
                continue;
            }
            if (row == null) {
                row = new SurfaceFinishTranslation();
                row.setFinish(finish);
                row.setLang(lang);
                row.setReviewStatus(ReviewStatus.REVIEWED);
            }
            row.setName(name);
            translationRepository.save(row);
        }
    }

    private static String normalizeCode(String raw) {
        if (raw == null) {
            return null;
        }
        String code = raw.trim();
        return code.isEmpty() ? null : code;
    }
}
