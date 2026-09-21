package com.klearvoy.dto.response;

import com.klearvoy.entity.ProductTranslation;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 产品的单语言条目（响应里 {@code translations[lang]} 的值）。
 *
 * <p><b>可空性只看数据库 DDL</b>（与 {@link ProductResponse} 同一判据）：
 * <ul>
 *   <li>{@code name} **不标**——{@code product_translations.name} 是 NOT NULL；</li>
 *   <li>{@code description} **标** {@code @Schema(nullable = true)}——该列 {@code text DEFAULT NULL}，
 *       空描述是合法状态；</li>
 *   <li>{@code reviewStatus} **不标**——{@code review_status} 是 NOT NULL（varchar(20)）。</li>
 * </ul>
 * 不加 {@code @JsonInclude(NON_NULL)}：本类无类级 NON_NULL，"键一定在、值为 null"
 * 与"键消失"是两回事，前端据此判断描述字段是否存在。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class ProductTranslationResponse {

    /** 产品名称（该语言）。NOT NULL，恒为字符串。 */
    private String name;

    /** 产品描述（该语言）。可空——为空表示"没有描述"，前端不渲染描述段落。 */
    @Schema(nullable = true)
    private String description;

    /** 校对状态：{@code draft} / {@code reviewed}。NOT NULL。 */
    private String reviewStatus;

    /** 由实体映射；{@code reviewStatus} 取枚举的小写值，与 DDL / 前端口径一致。 */
    public static ProductTranslationResponse fromEntity(ProductTranslation translation) {
        return new ProductTranslationResponse(
                translation.getName(),
                translation.getDescription(),
                translation.getReviewStatus() == null ? null : translation.getReviewStatus().value());
    }
}
