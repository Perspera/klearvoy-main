package com.klearvoy.controller;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.config.CacheNames;
import com.klearvoy.dto.request.TaxonomyDictRequest;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.ProductCategoryResponse;
import com.klearvoy.dto.response.ProductCategoryTranslationResponse;
import com.klearvoy.service.ProductCategoryService;
import jakarta.validation.Valid;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 产品类目字典接口（8 类）。公开读 {@code GET /api/product-categories} 只返回
 * {@code review_status='reviewed'} 的译文；管理端 {@code /admin/list} 回全部（供翻译管理页校对）。
 */
@RestController
@RequestMapping("/api/product-categories")
public class ProductCategoryController {

    private final ProductCategoryService service;

    public ProductCategoryController(ProductCategoryService service) {
        this.service = service;
    }

    /**
     * 公开：类目列表（只回已校对译文，并抹掉乐观锁 {@code version}）。
     * 管理端 {@link #listAllAdmin()} 不走这里。
     */
    @GetMapping
    @Cacheable(value = CacheNames.PRODUCT_CATEGORIES, key = "'all'")
    public ResponseEntity<ApiResponse<List<ProductCategoryResponse>>> getAll() {
        List<ProductCategoryResponse> data = service.getAll();
        data.forEach(item -> {
            stripUnreviewedTranslations(item);
            item.setVersion(null);
        });
        return ResponseEntity.ok(ApiResponse.success("查询成功", data));
    }

    /** 管理端：类目列表（**含 draft 译文**，且保留 {@code version}）。不缓存。 */
    @GetMapping("/admin/list")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<List<ProductCategoryResponse>>> listAllAdmin() {
        return ResponseEntity.ok(ApiResponse.success("查询成功", service.getAll()));
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    @CacheEvict(value = CacheNames.PRODUCT_CATEGORIES, allEntries = true)
    public ResponseEntity<ApiResponse<ProductCategoryResponse>> create(@Valid @RequestBody TaxonomyDictRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("创建成功", service.create(request)));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @CacheEvict(value = CacheNames.PRODUCT_CATEGORIES, allEntries = true)
    public ResponseEntity<ApiResponse<ProductCategoryResponse>> update(@PathVariable Long id,
                                                                       @Valid @RequestBody TaxonomyDictRequest request) {
        return ResponseEntity.ok(ApiResponse.success("更新成功", service.update(id, request)));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @CacheEvict(value = CacheNames.PRODUCT_CATEGORIES, allEntries = true)
    public ResponseEntity<ApiResponse<Void>> delete(@PathVariable Long id) {
        service.delete(id);
        return ResponseEntity.ok(ApiResponse.success("删除成功", null));
    }

    /** 公开读：只保留 {@code review_status='reviewed'} 的译文行。 */
    private static void stripUnreviewedTranslations(ProductCategoryResponse response) {
        Map<String, ProductCategoryTranslationResponse> translations = response.getTranslations();
        if (translations == null || translations.isEmpty()) {
            return;
        }
        Map<String, ProductCategoryTranslationResponse> reviewed = new LinkedHashMap<>();
        for (Map.Entry<String, ProductCategoryTranslationResponse> entry : translations.entrySet()) {
            ProductCategoryTranslationResponse value = entry.getValue();
            if (value != null && ReviewStatus.REVIEWED.value().equals(value.getReviewStatus())) {
                reviewed.put(entry.getKey(), value);
            }
        }
        response.setTranslations(reviewed);
    }
}
