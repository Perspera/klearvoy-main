package com.klearvoy.controller;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.config.CacheNames;
import com.klearvoy.dto.request.DictCreateRequest;
import com.klearvoy.dto.request.DictUpdateRequest;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.DictResponse;
import com.klearvoy.dto.response.DictTranslationResponse;
import com.klearvoy.service.InstallationMethodService;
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
 * 安装方式字典接口。公开读 {@code GET /api/installation-methods} 只返回
 * {@code review_status='reviewed'} 的译文；管理端 {@code /admin/list} 回全部。
 */
@RestController
@RequestMapping("/api/installation-methods")
public class InstallationMethodController {

    private final InstallationMethodService service;

    public InstallationMethodController(InstallationMethodService service) {
        this.service = service;
    }

    /**
     * 公开：安装方式列表（只回已校对译文，并抹掉乐观锁 {@code version}）。
     * 管理端 {@link #listAllAdmin()} 不走这里——字典页更新仍要回传 version。
     */
    @GetMapping
    @Cacheable(value = CacheNames.INSTALLATION_METHODS, key = "'all'")
    public ResponseEntity<ApiResponse<List<DictResponse>>> getAll() {
        List<DictResponse> data = service.getAll();
        data.forEach(item -> {
            stripUnreviewedTranslations(item);
            item.setVersion(null);
        });
        return ResponseEntity.ok(ApiResponse.success("查询成功", data));
    }

    /**
     * 管理端：安装方式列表（**含 draft 译文**，且保留 {@code version}）。不缓存。
     * 字典页必须走这里：公开读抹掉 version 之后，再靠公开列表更新会一律 409。
     */
    @GetMapping("/admin/list")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<List<DictResponse>>> listAllAdmin() {
        return ResponseEntity.ok(ApiResponse.success("查询成功", service.getAll()));
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    @CacheEvict(value = CacheNames.INSTALLATION_METHODS, allEntries = true)
    public ResponseEntity<ApiResponse<DictResponse>> create(@Valid @RequestBody DictCreateRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("创建成功", service.create(request)));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @CacheEvict(value = CacheNames.INSTALLATION_METHODS, allEntries = true)
    public ResponseEntity<ApiResponse<DictResponse>> update(@PathVariable Long id,
                                                            @Valid @RequestBody DictUpdateRequest request) {
        return ResponseEntity.ok(ApiResponse.success("更新成功", service.update(id, request)));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @CacheEvict(value = CacheNames.INSTALLATION_METHODS, allEntries = true)
    public ResponseEntity<ApiResponse<Void>> delete(@PathVariable Long id) {
        service.delete(id);
        return ResponseEntity.ok(ApiResponse.success("删除成功", null));
    }

    /** 公开读：只保留 {@code review_status='reviewed'} 的译文行。 */
    private static void stripUnreviewedTranslations(DictResponse response) {
        Map<String, DictTranslationResponse> translations = response.getTranslations();
        if (translations == null || translations.isEmpty()) {
            return;
        }
        Map<String, DictTranslationResponse> reviewed = new LinkedHashMap<>();
        for (Map.Entry<String, DictTranslationResponse> entry : translations.entrySet()) {
            DictTranslationResponse value = entry.getValue();
            if (value != null && ReviewStatus.REVIEWED.value().equals(value.getReviewStatus())) {
                reviewed.put(entry.getKey(), value);
            }
        }
        response.setTranslations(reviewed);
    }
}
