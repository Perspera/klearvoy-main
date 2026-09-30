package com.klearvoy.service;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.common.SupportedLangs;
import com.klearvoy.common.VersionGuard;
import com.klearvoy.dto.request.TaxonomyDictRequest;
import com.klearvoy.dto.request.TaxonomyTranslationRequest;
import com.klearvoy.dto.response.ProductCategoryResponse;
import com.klearvoy.dto.response.ProductCategoryTranslationResponse;
import com.klearvoy.entity.ProductCategory;
import com.klearvoy.entity.ProductCategoryTranslation;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.ProductCategoryRepository;
import com.klearvoy.repository.ProductCategoryTranslationRepository;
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
 * 产品类目字典服务（8 类：拉手/功能五金/衣柜收纳/…）。
 *
 * <p>字典一律「{@code code} 单列 + {@code product_category_translations} 多语言表」：
 * 主表只持 {@code code}（语言无关唯一键）+ {@code sort_order}，名称在翻译表。
 * 与 {@link SeriesService} 同一范式（批量装载译文避免 N+1、写时维护译文行、删时显式删译文）。
 */
@Service
public class ProductCategoryService {

    private final ProductCategoryRepository repository;
    private final ProductCategoryTranslationRepository translationRepository;
    private final OperationLogService logService;

    public ProductCategoryService(ProductCategoryRepository repository,
                                  ProductCategoryTranslationRepository translationRepository,
                                  OperationLogService logService) {
        this.repository = repository;
        this.translationRepository = translationRepository;
        this.logService = logService;
    }

    // ==================== 读 ====================

    public List<ProductCategoryResponse> getAll() {
        List<ProductCategory> all = repository.findAllByOrderBySortOrderAscIdAsc();
        Map<Long, Map<String, ProductCategoryTranslationResponse>> translations = loadTranslations(all);
        return all.stream()
                .map(c -> ProductCategoryResponse.fromEntity(c,
                        translations.getOrDefault(c.getId(), Collections.emptyMap())))
                .collect(Collectors.toList());
    }

    public ProductCategoryResponse getById(Long id) {
        ProductCategory entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("产品类目", "id", id));
        return ProductCategoryResponse.fromEntity(entity, translationsOf(entity));
    }

    // ==================== 写 ====================

    @Transactional
    public ProductCategoryResponse create(TaxonomyDictRequest request) {
        String code = normalizeCode(request.getCode());
        if (code == null) {
            throw new BusinessException("类目编码不能为空");
        }
        if (repository.existsByCode(code)) {
            throw new BusinessException("类目编码已存在：" + code);
        }
        validateForCreate(request.getTranslations());

        ProductCategory entity = new ProductCategory();
        entity.setCode(code);
        entity.setSortOrder(request.getSortOrder() == null ? 0 : request.getSortOrder());
        ProductCategory saved = repository.save(entity);
        applyTranslations(saved, request.getTranslations());

        Map<String, ProductCategoryTranslationResponse> translations = translationsOf(saved);
        String name = displayName(translations);
        logService.log("CREATE", "PRODUCT_CATEGORY", saved.getId(), name, "创建产品类目：" + name);
        return ProductCategoryResponse.fromEntity(saved, translations);
    }

    @Transactional
    public ProductCategoryResponse update(Long id, TaxonomyDictRequest request) {
        ProductCategory entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("产品类目", "id", id));
        VersionGuard.requireMatch(request.getVersion(), entity.getVersion());
        validateForUpdate(request.getTranslations());

        if (request.getCode() != null) {
            String code = normalizeCode(request.getCode());
            if (code == null) {
                throw new BusinessException("类目编码不能为空");
            }
            if (!code.equals(entity.getCode()) && repository.existsByCode(code)) {
                throw new BusinessException("类目编码已存在：" + code);
            }
            entity.setCode(code);
        }
        if (request.getSortOrder() != null) {
            entity.setSortOrder(request.getSortOrder());
        }

        ProductCategory saved = repository.save(entity);
        applyTranslations(saved, request.getTranslations());

        Map<String, ProductCategoryTranslationResponse> translations = translationsOf(saved);
        String name = displayName(translations);
        logService.log("UPDATE", "PRODUCT_CATEGORY", saved.getId(), name, "更新产品类目：" + name);
        return ProductCategoryResponse.fromEntity(saved, translations);
    }

    @Transactional
    public void delete(Long id) {
        if (!repository.existsById(id)) {
            throw new ResourceNotFoundException("产品类目", "id", id);
        }
        // 显式删除翻译行：DDL 有 ON DELETE CASCADE，但测试用的 ddl-auto 不生成 CASCADE。
        translationRepository.deleteByCategoryId(id);
        repository.deleteById(id);
        logService.log("DELETE", "PRODUCT_CATEGORY", id, null, "删除产品类目 (ID: " + id + ")");
    }

    // ==================== 译文装载 / 组装 ====================

    private Map<Long, Map<String, ProductCategoryTranslationResponse>> loadTranslations(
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

    private Map<String, ProductCategoryTranslationResponse> translationsOf(ProductCategory category) {
        return loadTranslations(List.of(category)).getOrDefault(category.getId(), Collections.emptyMap());
    }

    private String displayName(Map<String, ProductCategoryTranslationResponse> translations) {
        for (String lang : List.of("zh", "en")) {
            ProductCategoryTranslationResponse entry = translations.get(lang);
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
            throw new BusinessException("类目中文名称不能为空");
        }
    }

    private void validateForUpdate(Map<String, TaxonomyTranslationRequest> translations) {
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

    private void applyTranslations(ProductCategory category, Map<String, TaxonomyTranslationRequest> requested) {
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

    /** 归一化编码：去空白；空串返回 null（调用方转 400）。 */
    private static String normalizeCode(String raw) {
        if (raw == null) {
            return null;
        }
        String code = raw.trim();
        return code.isEmpty() ? null : code;
    }
}
