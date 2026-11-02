package com.klearvoy.service;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.dto.request.TaxonomyTranslationRequest;
import com.klearvoy.dto.response.ProductStyleResponse;
import com.klearvoy.dto.response.ProductStyleTranslationResponse;
import com.klearvoy.entity.ProductStyle;
import com.klearvoy.entity.ProductStyleTranslation;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.repository.ProductRepository;
import com.klearvoy.repository.ProductStyleRepository;
import com.klearvoy.repository.ProductStyleTranslationRepository;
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
 * 风格系列字典服务（8 个：现代简约/轻奢高端/…）。
 *
 * <p><b>与结构系列 {@link SeriesService} 是两张不同的表，勿混</b>：现有 {@code series} 是
 * <b>结构系列</b>（拉手结构分类：1条形/2条形/…），本服务管的是 <b>风格系列</b>（营销风格维度），
 * 二者语义正交（见 {@code ProductStyle}）。
 *
 * <p>译文除名称外还含 4 个营销属性（风格关键词 / 目标客户 / 价格定位 / 设计特征），
 * 住在 {@code product_styles_translations}。
 *
 * <p>CRUD 五方法与编码归一在 {@link AbstractTaxonomyDictService}；本类只实现译文钩子。
 */
@Service
public class ProductStyleService extends
        AbstractTaxonomyDictService<ProductStyle, ProductStyleTranslationResponse, ProductStyleResponse> {

    private static final DictMeta META = new DictMeta("风格系列", "风格系列", "PRODUCT_STYLE");

    private final ProductStyleTranslationRepository translationRepository;
    private final ProductRepository productRepository;

    public ProductStyleService(ProductStyleRepository repository,
                               ProductStyleTranslationRepository translationRepository,
                               OperationLogService logService,
                               ProductRepository productRepository) {
        super(repository, logService, ProductStyle::new, ProductStyleResponse::fromEntity);
        this.translationRepository = translationRepository;
        this.productRepository = productRepository;
    }

    @Override
    protected DictMeta meta() {
        return META;
    }

    // ==================== 译文装载 / 组装 ====================

    @Override
    protected Map<Long, Map<String, ProductStyleTranslationResponse>> loadTranslations(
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

    @Override
    protected Map<String, ProductStyleTranslationResponse> translationsOf(ProductStyle style) {
        return loadTranslations(List.of(style)).getOrDefault(style.getId(), Collections.emptyMap());
    }

    @Override
    protected String displayName(Map<String, ProductStyleTranslationResponse> translations) {
        for (String lang : List.of("zh", "en")) {
            ProductStyleTranslationResponse entry = translations.get(lang);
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
            throw new BusinessException("风格系列中文名称不能为空");
        }
    }

    @Override
    protected void validateForUpdate(Map<String, TaxonomyTranslationRequest> translations) {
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

    @Override
    protected void applyTranslations(ProductStyle style, Map<String, TaxonomyTranslationRequest> requested) {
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

    @Override
    protected void deleteTranslations(Long id) {
        translationRepository.deleteByStyleId(id);
    }

    @Override
    protected long countProductReferences(Long id) {
        return productRepository.countByStyleId(id);
    }
}
