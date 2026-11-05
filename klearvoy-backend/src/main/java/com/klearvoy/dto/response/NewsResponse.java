package com.klearvoy.dto.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.klearvoy.entity.NewsEntity;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.util.Collections;
import java.util.Map;

/**
 * 新闻条目（公开读接口 + 管理端共用）。
 *
 * <p>**哪些字段标 {@code @Schema(nullable = true)} 的唯一依据是数据库约束**——
 * {@code V1__baseline.sql} 的 {@code news_articles} 建表语句（{@code V6} 另加了 version 列）：
 * 列允许 NULL 就必须标，列 NOT NULL 就不标。这不是"防御性标注"：前端类型是从契约生成的，
 * 漏标等于给前端一个"这里不会是 null"的假保证；反过来多标也会让调用方去写永远走不到的空值
 * 分支。
 *
 * <p>可译内容（标题/摘要/正文）**不再**是本类的扁平字段：它们已迁到 {@code news_translations}
 * （一行一语言），由服务层批量装载后注入 {@code translations}。公开读接口只保留
 * {@code review_status='reviewed'} 的行（{@code NewsController.stripUnreviewedTranslations}），
 * 管理端保留全部（草稿要能编辑/校对）。
 *
 * <p>{@code status}/{@code version} 库内 NOT NULL，故不标可空。公开读由控制器置 null，
 * 配合字段级 {@code NON_NULL} 让键不出现；管理端有值时仍序列化。{@code version} 仍是
 * 管理端乐观锁令牌（回传不一致 → 409）。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class NewsResponse {
    private Long id;
    /**
     * 多语言标题 + 摘要 + 正文：键为语言码（{@code SupportedLangs} 的 10 个），值为该语言的条目。
     * 恒为对象；只包含**真实存在**的语言行（未翻译的语言不出现键 → 前端走回退链）。
     */
    private Map<String, NewsTranslationResponse> translations;
    private String category;
    @Schema(nullable = true)
    private String image;
    /**
     * 发布状态。库内 NOT NULL，故不标可空。公开查询已限定 {@code PUBLISHED}，
     * 公开读置 null 后因 {@code NON_NULL} 不出现；管理端有值时仍返回。
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    private String status;
    private Boolean featured;
    private Integer sortOrder;
    @Schema(nullable = true)
    private LocalDateTime publishedAt;
    private LocalDateTime createdAt;
    @Schema(nullable = true)
    private LocalDateTime updatedAt;
    /**
     * 乐观锁版本号（OP-49 遗留）：后台更新时必须原样回传，服务层比对不一致即 409。
     * 库内 NOT NULL，故不标可空。公开读置 null 后因 {@code NON_NULL} 不出现在 JSON。
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    private Long version;

    /** 由实体 + 已装载的译文组装（无译文时 translations 为 {}）。 */
    public static NewsResponse fromEntity(NewsEntity entity, Map<String, NewsTranslationResponse> translations) {
        NewsResponse r = new NewsResponse();
        r.setId(entity.getId());
        r.setTranslations(translations == null ? Collections.emptyMap() : translations);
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
