package com.klearvoy.dto.response;

import com.klearvoy.entity.NewsEntity;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class NewsResponse {
    private Long id;
    private String title;
    private String titleEn;
    private String summary;
    private String summaryEn;
    private String content;
    private String contentEn;
    private String category;
    private String image;
    private String status;
    private Boolean featured;
    private Integer sortOrder;
    private LocalDateTime publishedAt;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    public static NewsResponse fromEntity(NewsEntity entity) {
        NewsResponse r = new NewsResponse();
        r.setId(entity.getId());
        r.setTitle(entity.getTitle());
        r.setTitleEn(entity.getTitleEn());
        r.setSummary(entity.getSummary());
        r.setSummaryEn(entity.getSummaryEn());
        r.setContent(entity.getContent());
        r.setContentEn(entity.getContentEn());
        r.setCategory(entity.getCategory());
        r.setImage(entity.getImage());
        r.setStatus(entity.getStatus());
        r.setFeatured(entity.getFeatured());
        r.setSortOrder(entity.getSortOrder());
        r.setPublishedAt(entity.getPublishedAt());
        r.setCreatedAt(entity.getCreatedAt());
        r.setUpdatedAt(entity.getUpdatedAt());
        return r;
    }
}
