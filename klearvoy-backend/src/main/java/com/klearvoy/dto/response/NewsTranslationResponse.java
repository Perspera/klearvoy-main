package com.klearvoy.dto.response;

import com.klearvoy.entity.NewsTranslation;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 新闻的单语言条目（{@code NewsResponse.translations[lang]} 的值）。
 *
 * <p><b>可空性只看数据库 DDL</b>（与 {@link NewsResponse} 同一判据）：
 * <ul>
 *   <li>{@code title} **不标**——{@code news_translations.title} 是 NOT NULL（varchar(200)）；</li>
 *   <li>{@code summary} / {@code content} **标** {@code @Schema(nullable = true)}——两列都是
 *       {@code text DEFAULT NULL}，空摘要是合法状态；</li>
 *   <li>{@code reviewStatus} **不标**——{@code review_status} 是 NOT NULL（varchar(20)）。</li>
 * </ul>
 * 不加 {@code @JsonInclude(NON_NULL)}：本类无类级 NON_NULL，"键一定在、值为 null"与"键消失"
 * 是两回事，前端据此判断字段是否存在。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class NewsTranslationResponse {

    /** 标题（该语言）。NOT NULL，恒为字符串。 */
    private String title;

    /** 摘要（该语言）。可空——为空表示"没有摘要"，前端不渲染摘要段。 */
    @Schema(nullable = true)
    private String summary;

    /** 正文（该语言）。可空。 */
    @Schema(nullable = true)
    private String content;

    /** 校对状态：{@code draft} / {@code reviewed}。NOT NULL。 */
    private String reviewStatus;

    /** 由实体映射；{@code reviewStatus} 取枚举的小写值，与 DDL / 前端口径一致。 */
    public static NewsTranslationResponse fromEntity(NewsTranslation translation) {
        return new NewsTranslationResponse(
                translation.getTitle(),
                translation.getSummary(),
                translation.getContent(),
                translation.getReviewStatus() == null ? null : translation.getReviewStatus().value());
    }
}
