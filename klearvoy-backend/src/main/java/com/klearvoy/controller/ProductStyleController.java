package com.klearvoy.controller;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.config.CacheNames;
import com.klearvoy.dto.request.TaxonomyDictRequest;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.ProductStyleResponse;
import com.klearvoy.dto.response.ProductStyleTranslationResponse;
import com.klearvoy.service.ProductStyleService;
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
 * 风格系列字典接口（8 个）。公开读 {@code GET /api/product-styles} 只返回
 * {@code review_status='reviewed'} 的译文；管理端 {@code /admin/list} 回全部。
 *
 * <p><b>注意与结构系列 {@code /api/series} 区分</b>：这里是<b>风格系列</b>（现代简约/轻奢高端/…），
 * 与结构系列（拉手结构分类：1条形/2条形/…）语义正交，两份独立字典。
 */
@RestController
@RequestMapping("/api/product-styles")
public class ProductStyleController {

    private final ProductStyleService service;

    public ProductStyleController(ProductStyleService service) {
        this.service = service;
    }

    /**
     * 公开：风格系列列表（只回已校对译文，并抹掉乐观锁 {@code version}）。
     * 管理端 {@link #listAllAdmin()} 不走这里。
     */
    @GetMapping
    @Cacheable(value = CacheNames.PRODUCT_STYLES, key = "'all'")
    public ResponseEntity<ApiResponse<List<ProductStyleResponse>>> getAll() {
        List<ProductStyleResponse> data = service.getAll();
        data.forEach(item -> {
            stripUnreviewedTranslations(item);
            item.setVersion(null);
        });
        return ResponseEntity.ok(ApiResponse.success("查询成功", data));
    }

    /** 管理端：风格系列列表（**含 draft 译文**，且保留 {@code version}）。不缓存。 */
    @GetMapping("/admin/list")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<List<ProductStyleResponse>>> listAllAdmin() {
        return ResponseEntity.ok(ApiResponse.success("查询成功", service.getAll()));
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    @CacheEvict(value = CacheNames.PRODUCT_STYLES, allEntries = true)
    public ResponseEntity<ApiResponse<ProductStyleResponse>> create(@Valid @RequestBody TaxonomyDictRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("创建成功", service.create(request)));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @CacheEvict(value = CacheNames.PRODUCT_STYLES, allEntries = true)
    public ResponseEntity<ApiResponse<ProductStyleResponse>> update(@PathVariable Long id,
                                                                    @Valid @RequestBody TaxonomyDictRequest request) {
        return ResponseEntity.ok(ApiResponse.success("更新成功", service.update(id, request)));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @CacheEvict(value = CacheNames.PRODUCT_STYLES, allEntries = true)
    public ResponseEntity<ApiResponse<Void>> delete(@PathVariable Long id) {
        service.delete(id);
        return ResponseEntity.ok(ApiResponse.success("删除成功", null));
    }

    /** 公开读：只保留 {@code review_status='reviewed'} 的译文行。 */
    private static void stripUnreviewedTranslations(ProductStyleResponse response) {
        Map<String, ProductStyleTranslationResponse> translations = response.getTranslations();
        if (translations == null || translations.isEmpty()) {
            return;
        }
        Map<String, ProductStyleTranslationResponse> reviewed = new LinkedHashMap<>();
        for (Map.Entry<String, ProductStyleTranslationResponse> entry : translations.entrySet()) {
            ProductStyleTranslationResponse value = entry.getValue();
            if (value != null && ReviewStatus.REVIEWED.value().equals(value.getReviewStatus())) {
                reviewed.put(entry.getKey(), value);
            }
        }
        response.setTranslations(reviewed);
    }
}
