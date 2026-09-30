package com.klearvoy.dto.response;

import com.klearvoy.entity.SurfaceFinishTranslation;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 表面处理/颜色的单语言条目（{@code SurfaceFinishResponse.translations[lang]} 的值）。
 *
 * <p><b>可空性只看 DDL</b>：{@code surface_finish_translations.name} 与 {@code review_status}
 * 都是 NOT NULL，故均不标可空。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class SurfaceFinishTranslationResponse {

    /** 表面处理/颜色名称（该语言）。NOT NULL。 */
    private String name;

    /** 校对状态：{@code draft} / {@code reviewed}。NOT NULL。 */
    private String reviewStatus;

    /** 由实体映射；{@code reviewStatus} 取枚举的小写值，与 DDL / 前端口径一致。 */
    public static SurfaceFinishTranslationResponse fromEntity(SurfaceFinishTranslation translation) {
        return new SurfaceFinishTranslationResponse(
                translation.getName(),
                translation.getReviewStatus() == null ? null : translation.getReviewStatus().value());
    }
}
