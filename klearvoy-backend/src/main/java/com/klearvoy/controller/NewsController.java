package com.klearvoy.controller;

import com.klearvoy.dto.request.NewsRequest;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.NewsResponse;
import com.klearvoy.service.NewsService;
import jakarta.validation.Valid;
import org.springframework.data.domain.Page;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
public class NewsController {

    private final NewsService newsService;

    public NewsController(NewsService newsService) {
        this.newsService = newsService;
    }

    @GetMapping("/api/public/news")
    public ResponseEntity<ApiResponse<List<NewsResponse>>> getPublicNews() {
        return ResponseEntity.ok(ApiResponse.success("查询成功", newsService.getPublished()));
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
        return ResponseEntity.ok(ApiResponse.success("查询成功", newsService.getPublishedById(id)));
    }

    @GetMapping("/api/admin/news")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Page<NewsResponse>>> getAllNews(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ResponseEntity.ok(ApiResponse.success("查询成功", newsService.getAll(page, size)));
    }

    @GetMapping("/api/admin/news/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<NewsResponse>> getNews(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.success("查询成功", newsService.getById(id)));
    }

    @PostMapping("/api/admin/news")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<NewsResponse>> createNews(@RequestBody NewsRequest request) {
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
}
