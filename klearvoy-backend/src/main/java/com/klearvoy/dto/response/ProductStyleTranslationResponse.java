package com.klearvoy.dto.response;

import com.klearvoy.entity.ProductStyleTranslation;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 风格系列的单语言条目（{@code ProductStyleResponse.translations[lang]} 的值），
 * 除名称外还含 4 个营销属性（风格关键词 / 目标客户 / 价格定位 / 设计特征）。
 *
 * <p><b>可空性只看 DDL</b>：{@code name} 与 {@code review_status} 是 NOT NULL（不标）；
 * {@code description}/{@code style_keywords}/{@code target_customers}/{@code price_positioning}/
 * {@code design_features} 都是 {@code DEFAULT NULL}（标注可空）——源数据只提供中文，英文留空待运营补。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class ProductStyleTranslationResponse {

    /** 风格系列名称（该语言）。NOT NULL。 */
    private String name;

    /** 风格描述（该语言）。可空。 */
    @Schema(nullable = true)
    private String description;

    /** 风格关键词（该语言）。可空。 */
    @Schema(nullable = true)
    private String styleKeywords;

    /** 目标客户（该语言）。可空。 */
    @Schema(nullable = true)
    private String targetCustomers;

    /** 价格定位（该语言）。可空。 */
    @Schema(nullable = true)
    private String pricePositioning;

    /** 设计特征（该语言）。可空。 */
    @Schema(nullable = true)
    private String designFeatures;

    /** 校对状态：{@code draft} / {@code reviewed}。NOT NULL。 */
    private String reviewStatus;

    /** 由实体映射；{@code reviewStatus} 取枚举的小写值，与 DDL / 前端口径一致。 */
    public static ProductStyleTranslationResponse fromEntity(ProductStyleTranslation translation) {
        return new ProductStyleTranslationResponse(
                translation.getName(),
                translation.getDescription(),
                translation.getStyleKeywords(),
                translation.getTargetCustomers(),
                translation.getPricePositioning(),
                translation.getDesignFeatures(),
                translation.getReviewStatus() == null ? null : translation.getReviewStatus().value());
    }
}
