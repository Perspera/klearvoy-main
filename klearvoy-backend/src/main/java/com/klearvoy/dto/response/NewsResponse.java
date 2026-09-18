package com.klearvoy.dto.response;

import com.klearvoy.entity.NewsEntity;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

/**
 * 新闻条目（公开读接口的返回体）。
 *
 * <p>**哪些字段标 {@code @Schema(nullable = true)} 的唯一依据是数据库约束**——
 * {@code V1__baseline.sql} 的 {@code news_articles} 建表语句（{@code V6} 另加了 version 列）：
 * 列允许 NULL 就必须标，列 NOT NULL 就不标。这不是"防御性标注"：前端类型是从契约生成的，
 * 漏标等于给前端一个"这里不会是 null"的假保证；反过来多标也会让调用方去写永远走不到的空值
 * 分支。{@code lib/news.ts} 的镜像当年就是因为契约表达不了可空，才只能手写（OP-77 遗留）。
 *
 * <p>{@code title}/{@code category}/{@code status}/{@code featured}/{@code sortOrder}/
 * {@code createdAt} 在建表语句里都是 NOT NULL，所以**有意不标**。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class NewsResponse {
    private Long id;
    private String title;
    @Schema(nullable = true)
    private String titleEn;
    @Schema(nullable = true)
    private String summary;
    @Schema(nullable = true)
    private String summaryEn;
    @Schema(nullable = true)
    private String content;
    @Schema(nullable = true)
    private String contentEn;
    private String category;
    @Schema(nullable = true)
    private String image;
    private String status;
    private Boolean featured;
    private Integer sortOrder;
    @Schema(nullable = true)
    private LocalDateTime publishedAt;
    private LocalDateTime createdAt;
    @Schema(nullable = true)
    private LocalDateTime updatedAt;
    /** 乐观锁版本号（OP-49 遗留）：后台更新时必须原样回传，服务层比对不一致即 409。 */
    private Long version;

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
        r.setVersion(entity.getVersion());
        return r;
    }
}
