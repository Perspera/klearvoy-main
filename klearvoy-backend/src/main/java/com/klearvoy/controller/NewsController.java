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
