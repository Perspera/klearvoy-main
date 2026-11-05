package com.klearvoy.controller;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.config.CacheNames;
import com.klearvoy.dto.request.SeriesCreateRequest;
import com.klearvoy.dto.request.SeriesUpdateRequest;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.SeriesResponse;
import com.klearvoy.dto.response.SeriesTranslationResponse;
import com.klearvoy.service.SeriesService;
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
 * 系列接口。公开读 {@code GET /api/series} 只返回 {@code review_status='reviewed'} 的译文
 * （draft 机翻对前台视为"不存在" → 前端走回退链），与产品的公开读同一口径。
 *
 * <p>响应体由 {@code DictResponse} 拆出的 {@link SeriesResponse}（{@code {id, slug, version, translations}}），
 * 见设计文档 §3.4.1 S3。
 */
@RestController
@RequestMapping("/api/series")
public class SeriesController {

    private final SeriesService service;

    public SeriesController(SeriesService service) {
        this.service = service;
    }

    /**
     * 公开：系列列表（只回已校对译文，并抹掉乐观锁 {@code version}）。
     * 管理端 {@link #listAllAdmin()} 不走这里，草稿译文和 version 都还在。
     */
    @GetMapping
    @Cacheable(value = CacheNames.SERIES, key = "'all'")
    public ResponseEntity<ApiResponse<List<SeriesResponse>>> getAll() {
        List<SeriesResponse> data = service.getAll();
        stripUnreviewedTranslations(data);
        stripVersion(data);
        return ResponseEntity.ok(ApiResponse.success("查询成功", data));
    }

    /**
     * 管理端：系列列表（**含 draft 译文**，供翻译管理页校对）。
     *
     * <p><b>为什么必须单独有这么一个端点（G1）</b>：{@link #getAll()} 是公开读，恒过滤掉
     * {@code draft}（对前台视为"不存在"）。机翻生成 draft 后，运营若只能走公开读，
     * **根本读不到草稿内容**，也就无法校对——"机翻 + 校对"闭环对 series 是断的。
     * products/news/cases 都已有管理端读（{@code /api/products/admin/list}、{@code /api/admin/news}、
     * {@code /api/admin/cases}），唯独 series 只有公开读。
     *
     * <p>刻意**不加 {@code @Cacheable}**：管理端要实时反映校对状态；公开读那份缓存
     * （{@link #getAll()}，key={@code 'all'}）也**不能**与本端点共用——否则管理端会读到
     * 被过滤过、且 {@code version} 已被抹掉的公开结果。故这里直读 {@code service.getAll()}
     * （不过滤、不缓存，乐观锁版本号原样返回）。
     *
     * <p>安全：{@code SecurityConfig} 已把 {@code /api/series/admin/**} 登记为 ADMIN
     * （精确路径匹配，{@code /api/series} 那条 permitAll **不覆盖**子路径）；这里再叠
     * {@code @PreAuthorize} 作为纵深防御。
     */
    @GetMapping("/admin/list")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<List<SeriesResponse>>> listAllAdmin() {
        return ResponseEntity.ok(ApiResponse.success("查询成功", service.getAll()));
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    @CacheEvict(value = CacheNames.SERIES, allEntries = true)
    public ResponseEntity<ApiResponse<SeriesResponse>> create(@Valid @RequestBody SeriesCreateRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("创建成功", service.create(request)));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @CacheEvict(value = CacheNames.SERIES, allEntries = true)
    public ResponseEntity<ApiResponse<SeriesResponse>> update(@PathVariable Long id,
                                                              @Valid @RequestBody SeriesUpdateRequest request) {
        return ResponseEntity.ok(ApiResponse.success("更新成功", service.update(id, request)));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @CacheEvict(value = CacheNames.SERIES, allEntries = true)
    public ResponseEntity<ApiResponse<Void>> delete(@PathVariable Long id) {
        service.delete(id);
        return ResponseEntity.ok(ApiResponse.success("删除成功", null));
    }

    /**
     * 公开读：只保留 {@code review_status='reviewed'} 的译文行。
     *
     * <p>在 {@code @Cacheable} 方法体内调用——缓存的是**过滤后**的返回值，故缓存里不会存 draft。
     */
    private void stripUnreviewedTranslations(List<SeriesResponse> list) {
        list.forEach(this::stripUnreviewedTranslations);
    }

    /**
     * 公开读：隐藏乐观锁版本（置 null，配合字段级 {@code NON_NULL} 后不出现在 JSON）。
     * 管理端不调用——字典页更新仍要回传旧 version，不一致则 409。
     */
    private void stripVersion(List<SeriesResponse> list) {
        list.forEach(item -> item.setVersion(null));
    }

    private void stripUnreviewedTranslations(SeriesResponse response) {
        Map<String, SeriesTranslationResponse> translations = response.getTranslations();
        if (translations == null || translations.isEmpty()) {
            return;
        }
        Map<String, SeriesTranslationResponse> reviewed = new LinkedHashMap<>();
        for (Map.Entry<String, SeriesTranslationResponse> entry : translations.entrySet()) {
            SeriesTranslationResponse value = entry.getValue();
            if (value != null && ReviewStatus.REVIEWED.value().equals(value.getReviewStatus())) {
                reviewed.put(entry.getKey(), value);
            }
        }
        response.setTranslations(reviewed);
    }
}
