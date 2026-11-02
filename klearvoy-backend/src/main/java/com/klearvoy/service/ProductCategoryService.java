package com.klearvoy.service;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.dto.request.TaxonomyTranslationRequest;
import com.klearvoy.dto.response.ProductCategoryResponse;
import com.klearvoy.dto.response.ProductCategoryTranslationResponse;
import com.klearvoy.entity.ProductCategory;
import com.klearvoy.entity.ProductCategoryTranslation;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.repository.ProductCategoryRepository;
import com.klearvoy.repository.ProductCategoryTranslationRepository;
import com.klearvoy.repository.ProductRepository;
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
 * 产品类目字典服务（8 类：拉手/功能五金/衣柜收纳/…）。
 *
 * <p>字典一律「{@code code} 单列 + {@code product_category_translations} 多语言表」：
 * 主表只持 {@code code}（语言无关唯一键）+ {@code sort_order}，名称在翻译表。
 * 与 {@link SeriesService} 同一范式（批量装载译文避免 N+1、写时维护译文行、删时显式删译文）。
 *
 * <p>CRUD 五方法与编码归一在 {@link AbstractTaxonomyDictService}；本类只实现译文钩子。
 */
@Service
public class ProductCategoryService extends
        AbstractTaxonomyDictService<ProductCategory, ProductCategoryTranslationResponse, ProductCategoryResponse> {

    private static final DictMeta META = new DictMeta("产品类目", "类目", "PRODUCT_CATEGORY");

    private final ProductCategoryTranslationRepository translationRepository;
    private final ProductRepository productRepository;

    public ProductCategoryService(ProductCategoryRepository repository,
                                  ProductCategoryTranslationRepository translationRepository,
                                  OperationLogService logService,
                                  ProductRepository productRepository) {
        super(repository, logService, ProductCategory::new, ProductCategoryResponse::fromEntity);
        this.translationRepository = translationRepository;
        this.productRepository = productRepository;
    }

    @Override
    protected DictMeta meta() {
        return META;
    }

    // ==================== 译文装载 / 组装 ====================

    @Override
    protected Map<Long, Map<String, ProductCategoryTranslationResponse>> loadTranslations(
            Collection<ProductCategory> categories) {
        if (categories == null || categories.isEmpty()) {
            return Collections.emptyMap();
        }
        List<Long> ids = categories.stream().map(ProductCategory::getId).filter(Objects::nonNull).toList();
        if (ids.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<Long, Map<String, ProductCategoryTranslationResponse>> grouped = new HashMap<>();
        for (ProductCategoryTranslation row : translationRepository.findByCategoryIdIn(ids)) {
            grouped.computeIfAbsent(row.getCategory().getId(), k -> new LinkedHashMap<>())
                    .put(row.getLang(), ProductCategoryTranslationResponse.fromEntity(row));
        }
        return grouped;
    }

    @Override
    protected Map<String, ProductCategoryTranslationResponse> translationsOf(ProductCategory category) {
        return loadTranslations(List.of(category)).getOrDefault(category.getId(), Collections.emptyMap());
    }

    @Override
    protected String displayName(Map<String, ProductCategoryTranslationResponse> translations) {
        for (String lang : List.of("zh", "en")) {
            ProductCategoryTranslationResponse entry = translations.get(lang);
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
            throw new BusinessException("类目中文名称不能为空");
        }
    }

    @Override
    protected void validateForUpdate(Map<String, TaxonomyTranslationRequest> translations) {
        validateLangs(translations);
        if (translations == null) {
            return;
        }
        if (translations.containsKey("zh") && hasBlankName(translations, "zh")) {
            throw new BusinessException("类目中文名称不能为空（不可清空）");
        }
        if (translations.containsKey("en") && hasBlankName(translations, "en")) {
            throw new BusinessException("类目英文名称不能为空（不可清空）");
        }
    }

    @Override
    protected void applyTranslations(ProductCategory category, Map<String, TaxonomyTranslationRequest> requested) {
        if (requested == null || requested.isEmpty()) {
            return;
        }
        Map<String, ProductCategoryTranslation> existing = translationRepository.findByCategoryId(category.getId())
                .stream()
                .collect(Collectors.toMap(ProductCategoryTranslation::getLang, t -> t, (a, b) -> a, LinkedHashMap::new));

        for (Map.Entry<String, TaxonomyTranslationRequest> entry : requested.entrySet()) {
            String lang = entry.getKey();
            TaxonomyTranslationRequest req = entry.getValue();
            String name = (req == null || req.getName() == null) ? "" : req.getName().trim();
            ProductCategoryTranslation row = existing.get(lang);

            if (name.isEmpty()) {
                if (row != null) {
                    translationRepository.delete(row);
                }
                continue;
            }
            if (row == null) {
                row = new ProductCategoryTranslation();
                row.setCategory(category);
                row.setLang(lang);
                row.setReviewStatus(ReviewStatus.REVIEWED);
            }
            row.setName(name);
            translationRepository.save(row);
        }
    }

    @Override
    protected void deleteTranslations(Long id) {
        // 显式删除翻译行：DDL 有 ON DELETE CASCADE，但测试用的 ddl-auto 不生成 CASCADE。
        translationRepository.deleteByCategoryId(id);
    }

    @Override
    protected long countProductReferences(Long id) {
        return productRepository.countByCategoryId(id);
    }
}
