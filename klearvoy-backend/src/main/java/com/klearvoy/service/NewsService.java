package com.klearvoy.service;

import com.klearvoy.common.QueryGuard;
import com.klearvoy.common.VersionGuard;
import com.klearvoy.dto.request.NewsRequest;
import com.klearvoy.dto.response.NewsResponse;
import com.klearvoy.entity.NewsEntity;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.NewsRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.stream.Collectors;

@Service
public class NewsService {

    private final NewsRepository repository;
    private final OperationLogService logService;

    public NewsService(NewsRepository repository, OperationLogService logService) {
        this.repository = repository;
        this.logService = logService;
    }

    public List<NewsResponse> getPublished() {
        // OP-14：排序口径与页面显示字段（publishedAt）对齐，而不是 createdAt
        return repository.findByStatusOrderBySortOrderAscPublishedAtDescCreatedAtDesc("PUBLISHED")
                .stream().map(NewsResponse::fromEntity).collect(Collectors.toList());
    }

    /**
     * 前台单条读取（OP-09）：只认已发布。
     *
     * <p>草稿与不存在的 id 都抛 {@link ResourceNotFoundException}（→ 404），**故意不区分**。
     * 回 403 会告诉对方"这条稿子存在，只是还没发布"，等于把未发布清单透出去；
     * 回 200 带空壳更糟——前端会渲染一个空页面，爬虫还会把它当可索引页。
     */
    public NewsResponse getPublishedById(Long id) {
        return repository.findByIdAndStatus(id, "PUBLISHED")
                .map(NewsResponse::fromEntity)
                .orElseThrow(() -> new ResourceNotFoundException("新闻", "id", id));
    }

    public Page<NewsResponse> getAll(int page, int size) {
        Pageable pageable = PageRequest.of(QueryGuard.page(page), QueryGuard.size(size), Sort.by("createdAt").descending()) /* OP-44 */;
        return repository.findAll(pageable).map(NewsResponse::fromEntity);
    }

    public NewsResponse getById(Long id) {
        NewsEntity entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("新闻", "id", id));
        return NewsResponse.fromEntity(entity);
    }

    @Transactional
    public NewsResponse create(NewsRequest request) {
        NewsEntity entity = new NewsEntity();
        entity.setTitle(request.getTitle());
        entity.setTitleEn(request.getTitleEn());
        entity.setSummary(request.getSummary());
        entity.setSummaryEn(request.getSummaryEn());
        entity.setContent(request.getContent());
        entity.setContentEn(request.getContentEn());
        entity.setCategory(request.getCategory());
        entity.setImage(request.getImage());
        entity.setStatus(request.getStatus() != null ? request.getStatus() : "PUBLISHED");
        entity.setFeatured(request.getFeatured() != null ? request.getFeatured() : false);
        entity.setSortOrder(request.getSortOrder() != null ? request.getSortOrder() : 0);
        if ("PUBLISHED".equals(entity.getStatus()) && entity.getPublishedAt() == null) {
            entity.setPublishedAt(LocalDateTime.now());
        }
        NewsEntity saved = repository.save(entity);
        logService.log("CREATE", "NEWS", saved.getId(), saved.getTitle(), "创建新闻：" + saved.getTitle());
        return NewsResponse.fromEntity(saved);
    }

    @Transactional
    public NewsResponse update(Long id, NewsRequest request) {
        NewsEntity entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("新闻", "id", id));
        // OP-49 遗留：先比对版本再改字段，否则后提交者会静默覆盖前者的全部改动。
        VersionGuard.requireMatch(request.getVersion(), entity.getVersion());
        if (request.getTitle() != null) entity.setTitle(request.getTitle());
        if (request.getTitleEn() != null) entity.setTitleEn(request.getTitleEn());
        if (request.getSummary() != null) entity.setSummary(request.getSummary());
        if (request.getSummaryEn() != null) entity.setSummaryEn(request.getSummaryEn());
        if (request.getContent() != null) entity.setContent(request.getContent());
        if (request.getContentEn() != null) entity.setContentEn(request.getContentEn());
        if (request.getCategory() != null) entity.setCategory(request.getCategory());
        if (request.getImage() != null) entity.setImage(request.getImage());
        if (request.getStatus() != null) {
            entity.setStatus(request.getStatus());
            if ("PUBLISHED".equals(request.getStatus()) && entity.getPublishedAt() == null) {
                entity.setPublishedAt(LocalDateTime.now());
            }
        }
        if (request.getFeatured() != null) entity.setFeatured(request.getFeatured());
        if (request.getSortOrder() != null) entity.setSortOrder(request.getSortOrder());
        NewsEntity saved = repository.save(entity);
        logService.log("UPDATE", "NEWS", saved.getId(), saved.getTitle(), "更新新闻：" + saved.getTitle());
        return NewsResponse.fromEntity(saved);
    }

    @Transactional
    public void delete(Long id) {
        if (!repository.existsById(id)) {
            throw new ResourceNotFoundException("新闻", "id", id);
        }
        repository.deleteById(id);
        logService.log("DELETE", "NEWS", id, null, "删除新闻 (ID: " + id + ")");
    }
}
