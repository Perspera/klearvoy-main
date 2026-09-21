package com.klearvoy.dto.response;

import com.klearvoy.entity.SeriesTranslation;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 系列的单语言条目（{@code SeriesResponse.translations[lang]} 的值）。
 *
 * <p><b>可空性只看数据库 DDL</b>（与 {@link ProductTranslationResponse} 同一判据）：
 * <ul>
 *   <li>{@code name} **不标**——{@code series_translations.name} 是 NOT NULL；</li>
 *   <li>{@code description} **标** {@code @Schema(nullable = true)}——该列 {@code varchar(500) DEFAULT NULL}，
 *       空描述是合法状态；</li>
 *   <li>{@code reviewStatus} **不标**——{@code review_status} 是 NOT NULL（varchar(20)）。</li>
 * </ul>
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class SeriesTranslationResponse {

    /** 系列名称（该语言）。NOT NULL，恒为字符串。 */
    private String name;

    /** 系列描述（该语言）。可空——为空表示"没有描述"，前端不渲染描述段落。 */
    @Schema(nullable = true)
    private String description;

    /** 校对状态：{@code draft} / {@code reviewed}。NOT NULL。 */
    private String reviewStatus;

    /** 由实体映射；{@code reviewStatus} 取枚举的小写值，与 DDL / 前端口径一致。 */
    public static SeriesTranslationResponse fromEntity(SeriesTranslation translation) {
        return new SeriesTranslationResponse(
                translation.getName(),
                translation.getDescription(),
                translation.getReviewStatus() == null ? null : translation.getReviewStatus().value());
    }
}
