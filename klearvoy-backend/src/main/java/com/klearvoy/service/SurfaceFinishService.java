package com.klearvoy.service;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.dto.request.TaxonomyTranslationRequest;
import com.klearvoy.dto.response.SurfaceFinishResponse;
import com.klearvoy.dto.response.SurfaceFinishTranslationResponse;
import com.klearvoy.entity.SurfaceFinish;
import com.klearvoy.entity.SurfaceFinishTranslation;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.repository.SurfaceFinishRepository;
import com.klearvoy.repository.SurfaceFinishTranslationRepository;
import org.springframework.stereotype.Service;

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
 *
 * <p>CRUD 五方法与编码归一在 {@link AbstractTaxonomyDictService}；本类只实现译文钩子。
 */
@Service
public class SurfaceFinishService extends
        AbstractTaxonomyDictService<SurfaceFinish, SurfaceFinishTranslationResponse, SurfaceFinishResponse> {

    private static final DictMeta META = new DictMeta("表面处理", "表面处理", "SURFACE_FINISH");

    private final SurfaceFinishTranslationRepository translationRepository;

    public SurfaceFinishService(SurfaceFinishRepository repository,
                                SurfaceFinishTranslationRepository translationRepository,
                                OperationLogService logService) {
        super(repository, logService, SurfaceFinish::new, SurfaceFinishResponse::fromEntity);
        this.translationRepository = translationRepository;
    }

    @Override
    protected DictMeta meta() {
        return META;
    }

    // ==================== 译文装载 / 组装 ====================

    @Override
    protected Map<Long, Map<String, SurfaceFinishTranslationResponse>> loadTranslations(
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

    @Override
    protected Map<String, SurfaceFinishTranslationResponse> translationsOf(SurfaceFinish finish) {
        return loadTranslations(List.of(finish)).getOrDefault(finish.getId(), Collections.emptyMap());
    }

    @Override
    protected String displayName(Map<String, SurfaceFinishTranslationResponse> translations) {
        for (String lang : List.of("zh", "en")) {
            SurfaceFinishTranslationResponse entry = translations.get(lang);
            if (entry != null && entry.getName() != null && !entry.getName().isBlank()) {
                return entry.getName();
            }
        }
        return "(未命名)";
    }

    // ==================== 译文校验 / 写入 ====================

    @Override
    protected void validateForCreate(Map<String, TaxonomyTranslationRequest> translations) {
        validateLangs(translations);
        if (hasBlankName(translations, "zh")) {
            throw new BusinessException("表面处理中文名称不能为空");
        }
    }

    @Override
    protected void validateForUpdate(Map<String, TaxonomyTranslationRequest> translations) {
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

    @Override
    protected void applyTranslations(SurfaceFinish finish, Map<String, TaxonomyTranslationRequest> requested) {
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

    @Override
    protected void deleteTranslations(Long id) {
        translationRepository.deleteByFinishId(id);
    }
}
