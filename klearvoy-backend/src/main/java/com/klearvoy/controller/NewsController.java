package com.klearvoy.controller;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.dto.request.NewsRequest;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.NewsResponse;
import com.klearvoy.dto.response.NewsTranslationResponse;
import com.klearvoy.service.NewsService;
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
 * 新闻接口。公开读 {@code /api/public/news**} 在既有的 {@code status='PUBLISHED'} 之上**再加一层**
 * {@code review_status='reviewed'} 过滤（draft 机翻对前台视为"不存在" → 前端走回退链），
 * 并抹掉响应里的 {@code status}/{@code version}；
 * 管理端 {@code /api/admin/news**} 回全部译文和这两个字段（草稿要能编辑/校对，乐观锁仍 409）。
 */
@RestController
public class NewsController {

    private final NewsService newsService;

    public NewsController(NewsService newsService) {
        this.newsService = newsService;
    }

    /**
     * 前台新闻列表（B13：服务端分页 + 分类筛选下推）。
     *
     * <p><b>为什么从 {@code List} 改成 {@code Page}</b>：与 {@code /api/products} 对齐 ——
     * 公开列表不该一次性返回全表，筛选也不该留给客户端做（"筛选只作用于当前页"是**静默错误**）。
     *
     * @param category 分类代码；不传 / 空 = 不筛
     */
    @GetMapping("/api/public/news")
    public ResponseEntity<ApiResponse<Page<NewsResponse>>> getPublicNews(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) String category) {
        Page<NewsResponse> data = newsService.getPublished(page, size, category);
        stripUnreviewedTranslations(data.getContent());
        stripInternal(data.getContent());
        return ResponseEntity.ok(ApiResponse.success("查询成功", data));
    }

    /**
     * 前台新闻筛选条用的**分类清单**（去重代码）。
     *
     * <p>理由同 {@code CaseController#getPublicCaseSectors}：服务端分页后筛选项必须由服务端给，
     * 否则后台新增分类会从筛选条里静默消失。
     *
     * <p><b>接线提醒</b>：子路径；SecurityConfig 的 {@code "/api/public/news/*"} 通配已覆盖。
     */
    @GetMapping("/api/public/news/categories")
    public ResponseEntity<ApiResponse<List<String>>> getPublicNewsCategories() {
        return ResponseEntity.ok(ApiResponse.success("查询成功", newsService.getPublishedCategories()));
    }

    /**
     * 前台单条新闻（OP-09）。
     *
     * <p><b>接线提醒</b>：这个端点的路径是 {@code /api/public/news} 的**子路径**，而
     * {@code SecurityConfig} 里的公开读规则写的是精确路径（{@code "/api/public/news"}），
     * **不覆盖**子路径。加这个端点时必须同批把详情路径也加进 permitAll，否则匿名访客会拿到
     * 401——而本地开发带着 token 测的时候一切正常，只在线上/无痕窗口才暴露。
     *
     * <p>草稿与不存在的 id 都由 service 统一抛 404，这里不做二次判断（别在控制器里补 403）。
     */
    @GetMapping("/api/public/news/{id}")
    public ResponseEntity<ApiResponse<NewsResponse>> getPublicNewsItem(@PathVariable Long id) {
        NewsResponse data = newsService.getPublishedById(id);
        stripUnreviewedTranslations(data);
        stripInternal(data);
        return ResponseEntity.ok(ApiResponse.success("查询成功", data));
    }

    @GetMapping("/api/admin/news")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Page<NewsResponse>>> getAllNews(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) String search) {
        return ResponseEntity.ok(ApiResponse.success("查询成功", newsService.getAll(page, size, search)));
    }

    /**
     * 管理端「已删除」列表。与 {@code /api/admin/news} 分开：主列表排除已删行，
     * 这里是唯一列出它们的地方。{@code getById} 仍能按 id 打开单条，供恢复前核对。
     */
    @GetMapping("/api/admin/news/deleted")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Page<NewsResponse>>> getDeletedNews(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) String search) {
        return ResponseEntity.ok(ApiResponse.success("查询成功", newsService.getDeleted(page, size, search)));
    }

    @GetMapping("/api/admin/news/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<NewsResponse>> getNews(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.success("查询成功", newsService.getById(id)));
    }

    @PostMapping("/api/admin/news")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<NewsResponse>> createNews(@Valid @RequestBody NewsRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("创建成功", newsService.create(request)));
    }

    @PutMapping("/api/admin/news/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<NewsResponse>> updateNews(
            @PathVariable Long id, @Valid @RequestBody NewsRequest request) {
        return ResponseEntity.ok(ApiResponse.success("更新成功", newsService.update(id, request)));
    }

    @DeleteMapping("/api/admin/news/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Void>> deleteNews(@PathVariable Long id) {
        newsService.delete(id);
        return ResponseEntity.ok(ApiResponse.success("删除成功", null));
    }

    /** 管理端：从「已删除」恢复。只把 {@code deletedAt} 置空，不改发布状态。 */
    @PostMapping("/api/admin/news/{id}/restore")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Void>> restoreNews(@PathVariable Long id) {
        newsService.restore(id);
        return ResponseEntity.ok(ApiResponse.success("新闻已恢复", null));
    }

    // ==================== 公开读过滤 ====================

    /**
     * 公开读接口：只保留 {@code review_status='reviewed'} 的译文行。
     *
     * <p>与 {@code ProductController#stripUnreviewedTranslations} 同一口径：机翻产出的 {@code draft}
     * 行对前台视为"不存在"，过滤掉后前端走回退链，而不是把未校对内容直接展示给访客。
     * 管理端不调用本方法（草稿仍要能被看到、编辑、校对）。
     */
    private void stripUnreviewedTranslations(List<NewsResponse> list) {
        list.forEach(this::stripUnreviewedTranslations);
    }

    /**
     * 公开读：隐藏发布状态和乐观锁版本（置 null，配合 {@code NON_NULL} 后不出现在 JSON）。
     * 管理端不调用本方法——详情仍要带回这两项，旧 version 更新仍 409。
     */
    private void stripInternal(List<NewsResponse> list) {
        list.forEach(this::stripInternal);
    }

    private void stripInternal(NewsResponse response) {
        response.setStatus(null);
        response.setVersion(null);
    }

    private void stripUnreviewedTranslations(NewsResponse response) {
        Map<String, NewsTranslationResponse> translations = response.getTranslations();
        if (translations == null || translations.isEmpty()) {
            return;
        }
        Map<String, NewsTranslationResponse> reviewed = new LinkedHashMap<>();
        for (Map.Entry<String, NewsTranslationResponse> entry : translations.entrySet()) {
            NewsTranslationResponse value = entry.getValue();
            if (value != null && ReviewStatus.REVIEWED.value().equals(value.getReviewStatus())) {
                reviewed.put(entry.getKey(), value);
            }
        }
        response.setTranslations(reviewed);
    }
}
