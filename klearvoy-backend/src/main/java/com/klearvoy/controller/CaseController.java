package com.klearvoy.controller;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.dto.request.CaseRequest;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.CaseResponse;
import com.klearvoy.dto.response.CaseTranslationResponse;
import com.klearvoy.service.CaseService;
import jakarta.validation.Valid;
import org.springframework.data.domain.Page;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 案例接口。公开读 {@code /api/public/cases**} 在既有的 {@code status='PUBLISHED'} 之上**再加一层**
 * {@code review_status='reviewed'} 过滤；管理端 {@code /api/admin/cases**} 回全部译文。
 */
@RestController
public class CaseController {

    private final CaseService caseService;

    public CaseController(CaseService caseService) {
        this.caseService = caseService;
    }

    @GetMapping("/api/public/cases")
    public ResponseEntity<ApiResponse<List<CaseResponse>>> getPublicCases() {
        List<CaseResponse> data = caseService.getPublished();
        stripUnreviewedTranslations(data);
        return ResponseEntity.ok(ApiResponse.success("查询成功", data));
    }

    /**
     * 前台单条案例（OP-09）。
     *
     * <p><b>接线提醒</b>：这是 {@code /api/public/cases} 的**子路径**，而 {@code SecurityConfig}
     * 的公开读规则是精确路径、不覆盖子路径——详情路径必须同批加进 permitAll，否则匿名访客 401，
     * 而带 token 本地自测看不出问题。
     *
     * <p>草稿与不存在的 id 都由 service 统一抛 404。
     */
    @GetMapping("/api/public/cases/{id}")
    public ResponseEntity<ApiResponse<CaseResponse>> getPublicCaseItem(@PathVariable Long id) {
        CaseResponse data = caseService.getPublishedById(id);
        stripUnreviewedTranslations(data);
        return ResponseEntity.ok(ApiResponse.success("查询成功", data));
    }

    @GetMapping("/api/admin/cases")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Page<CaseResponse>>> getAllCases(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ResponseEntity.ok(ApiResponse.success("查询成功", caseService.getAll(page, size)));
    }

    @GetMapping("/api/admin/cases/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<CaseResponse>> getCase(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.success("查询成功", caseService.getById(id)));
    }

    @PostMapping("/api/admin/cases")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<CaseResponse>> createCase(@Valid @RequestBody CaseRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("创建成功", caseService.create(request)));
    }

    @PutMapping("/api/admin/cases/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<CaseResponse>> updateCase(
            @PathVariable Long id, @Valid @RequestBody CaseRequest request) {
        return ResponseEntity.ok(ApiResponse.success("更新成功", caseService.update(id, request)));
    }

    @DeleteMapping("/api/admin/cases/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Void>> deleteCase(@PathVariable Long id) {
        caseService.delete(id);
        return ResponseEntity.ok(ApiResponse.success("删除成功", null));
    }

    // ==================== 公开读过滤 ====================

    /**
     * 公开读接口：只保留 {@code review_status='reviewed'} 的译文行（口径同
     * {@code NewsController#stripUnreviewedTranslations}）。管理端不调用本方法。
     */
    private void stripUnreviewedTranslations(List<CaseResponse> list) {
        list.forEach(this::stripUnreviewedTranslations);
    }

    private void stripUnreviewedTranslations(CaseResponse response) {
        Map<String, CaseTranslationResponse> translations = response.getTranslations();
        if (translations == null || translations.isEmpty()) {
            return;
        }
        Map<String, CaseTranslationResponse> reviewed = new LinkedHashMap<>();
        for (Map.Entry<String, CaseTranslationResponse> entry : translations.entrySet()) {
            CaseTranslationResponse value = entry.getValue();
            if (value != null && ReviewStatus.REVIEWED.value().equals(value.getReviewStatus())) {
                reviewed.put(entry.getKey(), value);
            }
        }
        response.setTranslations(reviewed);
    }
}
