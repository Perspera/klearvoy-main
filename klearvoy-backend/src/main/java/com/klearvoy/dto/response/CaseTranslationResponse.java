package com.klearvoy.dto.response;

import com.klearvoy.entity.CaseTranslation;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 案例的单语言条目（{@code CaseResponse.translations[lang]} 的值）。
 *
 * <p><b>可空性只看数据库 DDL</b>（与 {@link CaseResponse} 同一判据）：
 * <ul>
 *   <li>{@code title} **不标**——{@code case_translations.title} 是 NOT NULL（varchar(200)）；</li>
 *   <li>{@code description} **标** {@code @Schema(nullable = true)}——该列 {@code text DEFAULT NULL}；</li>
 *   <li>{@code reviewStatus} **不标**——{@code review_status} 是 NOT NULL。</li>
 * </ul>
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class CaseTranslationResponse {

    /** 标题（该语言）。NOT NULL，恒为字符串。 */
    private String title;

    /** 描述（该语言）。可空。 */
    @Schema(nullable = true)
    private String description;

    /** 校对状态：{@code draft} / {@code reviewed}。NOT NULL。 */
    private String reviewStatus;

    /** 由实体映射；{@code reviewStatus} 取枚举的小写值。 */
    public static CaseTranslationResponse fromEntity(CaseTranslation translation) {
        return new CaseTranslationResponse(
                translation.getTitle(),
                translation.getDescription(),
                translation.getReviewStatus() == null ? null : translation.getReviewStatus().value());
    }
}
