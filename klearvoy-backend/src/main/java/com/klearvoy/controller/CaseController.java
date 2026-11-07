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
 * {@code review_status='reviewed'} 过滤，并抹掉响应里的 {@code status}/{@code version}；
 * 管理端 {@code /api/admin/cases**} 回全部译文和这两个字段（乐观锁仍 409）。
 */
@RestController
public class CaseController {

    private final CaseService caseService;

    public CaseController(CaseService caseService) {
        this.caseService = caseService;
    }

    /**
     * 前台案例列表（B13：服务端分页 + 行业筛选下推）。
     *
     * <p><b>为什么从 {@code List} 改成 {@code Page}</b>：与 {@code /api/products} 对齐 ——
     * 公开列表不该一次性返回全表，筛选也不该留给客户端做（"筛选只作用于当前页"是**静默错误**，
     * 比现在的全量拉取更糟）。响应形态变更由契约快照与前端类型同步。
     *
     * @param sector 行业代码；不传 / 空 = 不筛
     */
    @GetMapping("/api/public/cases")
    public ResponseEntity<ApiResponse<Page<CaseResponse>>> getPublicCases(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) String sector) {
        Page<CaseResponse> data = caseService.getPublished(page, size, sector);
        stripUnreviewedTranslations(data.getContent());
        stripInternal(data.getContent());
        return ResponseEntity.ok(ApiResponse.success("查询成功", data));
    }

    /**
     * 前台案例筛选条用的**行业清单**（去重代码）。
     *
     * <p><b>为什么单独一个端点</b>：公开列表改成服务端分页后，前端只拿得到**当前页**的数据，
     * 而筛选条需要"已发布案例里出现过的全部行业"。从当前页派生会让筛选项随翻页变化，
     * 更糟的是后台新增的行业会**静默消失**。与 {@code /products} 用字典端点取选项同范式。
     *
     * <p><b>接线提醒</b>：这是 {@code /api/public/cases} 的**子路径**；SecurityConfig 的公开读
     * 规则写的是 {@code "/api/public/cases", "/api/public/cases/*"}（含通配），已覆盖。
     */
    @GetMapping("/api/public/cases/sectors")
    public ResponseEntity<ApiResponse<List<String>>> getPublicCaseSectors() {
        return ResponseEntity.ok(ApiResponse.success("查询成功", caseService.getPublishedSectors()));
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
        stripInternal(data);
        return ResponseEntity.ok(ApiResponse.success("查询成功", data));
    }

    @GetMapping("/api/admin/cases")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Page<CaseResponse>>> getAllCases(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) String search) {
        return ResponseEntity.ok(ApiResponse.success("查询成功", caseService.getAll(page, size, search)));
    }

    /**
     * 管理端「已删除」列表。与 {@code /api/admin/cases} 分开：主列表排除已删行，
     * 这里是唯一列出它们的地方。{@code getById} 仍能按 id 打开单条，供恢复前核对。
     */
    @GetMapping("/api/admin/cases/deleted")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Page<CaseResponse>>> getDeletedCases(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) String search) {
        return ResponseEntity.ok(ApiResponse.success("查询成功", caseService.getDeleted(page, size, search)));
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

    /** 管理端：从「已删除」恢复。只把 {@code deletedAt} 置空，不改发布状态。 */
    @PostMapping("/api/admin/cases/{id}/restore")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Void>> restoreCase(@PathVariable Long id) {
        caseService.restore(id);
        return ResponseEntity.ok(ApiResponse.success("案例已恢复", null));
    }

    // ==================== 公开读过滤 ====================

    /**
     * 公开读接口：只保留 {@code review_status='reviewed'} 的译文行（口径同
     * {@code NewsController#stripUnreviewedTranslations}）。管理端不调用本方法。
     */
    private void stripUnreviewedTranslations(List<CaseResponse> list) {
        list.forEach(this::stripUnreviewedTranslations);
    }

    /**
     * 公开读：隐藏发布状态和乐观锁版本（置 null，配合 {@code NON_NULL} 后不出现在 JSON）。
     * 管理端不调用本方法——详情仍要带回这两项，旧 version 更新仍 409。
     */
    private void stripInternal(List<CaseResponse> list) {
        list.forEach(this::stripInternal);
    }

    private void stripInternal(CaseResponse response) {
        response.setStatus(null);
        response.setVersion(null);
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
