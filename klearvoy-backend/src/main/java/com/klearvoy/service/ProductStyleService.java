package com.klearvoy.service;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.common.SupportedLangs;
import com.klearvoy.common.VersionGuard;
import com.klearvoy.dto.request.TaxonomyDictRequest;
import com.klearvoy.dto.request.TaxonomyTranslationRequest;
import com.klearvoy.dto.response.ProductStyleResponse;
import com.klearvoy.dto.response.ProductStyleTranslationResponse;
import com.klearvoy.entity.ProductStyle;
import com.klearvoy.entity.ProductStyleTranslation;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.ProductStyleRepository;
import com.klearvoy.repository.ProductStyleTranslationRepository;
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
 * 风格系列字典服务（8 个：现代简约/轻奢高端/…）。
 *
 * <p><b>与结构系列 {@link SeriesService} 是两张不同的表，勿混</b>：现有 {@code series} 是
 * <b>结构系列</b>（拉手结构分类：1条形/2条形/…），本服务管的是 <b>风格系列</b>（营销风格维度），
 * 二者语义正交（见 {@code ProductStyle}）。
 *
 * <p>译文除名称外还含 4 个营销属性（风格关键词 / 目标客户 / 价格定位 / 设计特征），
 * 住在 {@code product_styles_translations}。
 */
@Service
public class ProductStyleService {

    private final ProductStyleRepository repository;
    private final ProductStyleTranslationRepository translationRepository;
    private final OperationLogService logService;

    public ProductStyleService(ProductStyleRepository repository,
                               ProductStyleTranslationRepository translationRepository,
                               OperationLogService logService) {
        this.repository = repository;
        this.translationRepository = translationRepository;
        this.logService = logService;
    }

    // ==================== 读 ====================

    public List<ProductStyleResponse> getAll() {
        List<ProductStyle> all = repository.findAllByOrderBySortOrderAscIdAsc();
        Map<Long, Map<String, ProductStyleTranslationResponse>> translations = loadTranslations(all);
        return all.stream()
                .map(s -> ProductStyleResponse.fromEntity(s,
                        translations.getOrDefault(s.getId(), Collections.emptyMap())))
                .collect(Collectors.toList());
    }

    public ProductStyleResponse getById(Long id) {
        ProductStyle entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("风格系列", "id", id));
        return ProductStyleResponse.fromEntity(entity, translationsOf(entity));
    }

    // ==================== 写 ====================

    @Transactional
    public ProductStyleResponse create(TaxonomyDictRequest request) {
        String code = normalizeCode(request.getCode());
        if (code == null) {
            throw new BusinessException("风格系列编码不能为空");
        }
        if (repository.existsByCode(code)) {
            throw new BusinessException("风格系列编码已存在：" + code);
        }
        validateForCreate(request.getTranslations());

        ProductStyle entity = new ProductStyle();
        entity.setCode(code);
        entity.setSortOrder(request.getSortOrder() == null ? 0 : request.getSortOrder());
        ProductStyle saved = repository.save(entity);
        applyTranslations(saved, request.getTranslations());

        Map<String, ProductStyleTranslationResponse> translations = translationsOf(saved);
        String name = displayName(translations);
        logService.log("CREATE", "PRODUCT_STYLE", saved.getId(), name, "创建风格系列：" + name);
        return ProductStyleResponse.fromEntity(saved, translations);
    }

    @Transactional
    public ProductStyleResponse update(Long id, TaxonomyDictRequest request) {
        ProductStyle entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("风格系列", "id", id));
        VersionGuard.requireMatch(request.getVersion(), entity.getVersion());
        validateForUpdate(request.getTranslations());

        if (request.getCode() != null) {
            String code = normalizeCode(request.getCode());
            if (code == null) {
                throw new BusinessException("风格系列编码不能为空");
            }
            if (!code.equals(entity.getCode()) && repository.existsByCode(code)) {
                throw new BusinessException("风格系列编码已存在：" + code);
            }
            entity.setCode(code);
        }
        if (request.getSortOrder() != null) {
            entity.setSortOrder(request.getSortOrder());
        }

        ProductStyle saved = repository.save(entity);
        applyTranslations(saved, request.getTranslations());

        Map<String, ProductStyleTranslationResponse> translations = translationsOf(saved);
        String name = displayName(translations);
        logService.log("UPDATE", "PRODUCT_STYLE", saved.getId(), name, "更新风格系列：" + name);
        return ProductStyleResponse.fromEntity(saved, translations);
    }

    @Transactional
    public void delete(Long id) {
        if (!repository.existsById(id)) {
            throw new ResourceNotFoundException("风格系列", "id", id);
        }
        translationRepository.deleteByStyleId(id);
        repository.deleteById(id);
        logService.log("DELETE", "PRODUCT_STYLE", id, null, "删除风格系列 (ID: " + id + ")");
    }

    // ==================== 译文装载 / 组装 ====================

    private Map<Long, Map<String, ProductStyleTranslationResponse>> loadTranslations(
            Collection<ProductStyle> styles) {
        if (styles == null || styles.isEmpty()) {
            return Collections.emptyMap();
        }
        List<Long> ids = styles.stream().map(ProductStyle::getId).filter(Objects::nonNull).toList();
        if (ids.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<Long, Map<String, ProductStyleTranslationResponse>> grouped = new HashMap<>();
        for (ProductStyleTranslation row : translationRepository.findByStyleIdIn(ids)) {
            grouped.computeIfAbsent(row.getStyle().getId(), k -> new LinkedHashMap<>())
                    .put(row.getLang(), ProductStyleTranslationResponse.fromEntity(row));
        }
        return grouped;
    }

    private Map<String, ProductStyleTranslationResponse> translationsOf(ProductStyle style) {
        return loadTranslations(List.of(style)).getOrDefault(style.getId(), Collections.emptyMap());
    }

    private String displayName(Map<String, ProductStyleTranslationResponse> translations) {
        for (String lang : List.of("zh", "en")) {
            ProductStyleTranslationResponse entry = translations.get(lang);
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
            throw new BusinessException("风格系列中文名称不能为空");
        }
    }

    private void validateForUpdate(Map<String, TaxonomyTranslationRequest> translations) {
        validateLangs(translations);
        if (translations == null) {
            return;
        }
        if (translations.containsKey("zh") && hasBlankName(translations, "zh")) {
            throw new BusinessException("风格系列中文名称不能为空（不可清空）");
        }
        if (translations.containsKey("en") && hasBlankName(translations, "en")) {
            throw new BusinessException("风格系列英文名称不能为空（不可清空）");
        }
    }

    private void applyTranslations(ProductStyle style, Map<String, TaxonomyTranslationRequest> requested) {
        if (requested == null || requested.isEmpty()) {
            return;
        }
        Map<String, ProductStyleTranslation> existing = translationRepository.findByStyleId(style.getId())
                .stream()
                .collect(Collectors.toMap(ProductStyleTranslation::getLang, t -> t, (a, b) -> a, LinkedHashMap::new));

        for (Map.Entry<String, TaxonomyTranslationRequest> entry : requested.entrySet()) {
            String lang = entry.getKey();
            TaxonomyTranslationRequest req = entry.getValue();
            String name = (req == null || req.getName() == null) ? "" : req.getName().trim();
            ProductStyleTranslation row = existing.get(lang);

            if (name.isEmpty()) {
                if (row != null) {
                    translationRepository.delete(row);
                }
                continue;
            }
            if (row == null) {
                row = new ProductStyleTranslation();
                row.setStyle(style);
                row.setLang(lang);
                row.setReviewStatus(ReviewStatus.REVIEWED);
            }
            row.setName(name);
            if (req != null) {
                row.setDescription(req.getDescription());
                row.setStyleKeywords(req.getStyleKeywords());
                row.setTargetCustomers(req.getTargetCustomers());
                row.setPricePositioning(req.getPricePositioning());
                row.setDesignFeatures(req.getDesignFeatures());
            }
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
