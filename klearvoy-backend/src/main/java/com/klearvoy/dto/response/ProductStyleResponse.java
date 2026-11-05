package com.klearvoy.dto.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.klearvoy.entity.ProductStyle;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.Collections;
import java.util.Map;

/**
 * 风格系列字典响应（{@code GET /api/product-styles}）。
 *
 * <p><b>与结构系列 {@code SeriesResponse} 是两份不同的字典，勿混</b>：现有 {@code series} 是
 * <b>结构系列</b>（拉手结构分类：1条形/2条形/…），本类是 <b>风格系列</b>（现代简约/轻奢高端/…），
 * 二者语义正交（见 {@code ProductStyle} 类注释）。产品响应里也复用本类承载
 * {@code Product.style}（{@code ProductResponse.style}）。
 *
 * <p><b>可空性只看 DDL</b>：{@code id}/{@code code}/{@code sortOrder}/{@code version} 都是 NOT NULL；
 * {@code translations} 恒为对象。
 * {@code version} 另加 {@code NON_NULL}：公开 {@code GET /api/product-styles} 置 null 后键消失；
 * 管理端 {@code /admin/list} 有值时仍序列化。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class ProductStyleResponse {

    private Long id;

    /** 风格代码（MODERN_MINIMAL/LIGHT_LUXURY/…），语言无关的唯一业务键。NOT NULL。 */
    private String code;

    /** 展示顺序。NOT NULL。 */
    private Integer sortOrder;

    /**
     * 乐观锁版本号：后台更新时必须原样回传。库内 NOT NULL，故不标可空。
     * 公开字典读置 null 后因 {@code NON_NULL} 不出现在 JSON。
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    private Long version;

    /** 多语言名称 + 4 个营销属性：键为语言码，值为该语言的条目。恒为对象。 */
    private Map<String, ProductStyleTranslationResponse> translations;

    /** 由实体 + 已装载的译文组装。 */
    public static ProductStyleResponse fromEntity(ProductStyle style,
                                                  Map<String, ProductStyleTranslationResponse> translations) {
        return new ProductStyleResponse(
                style.getId(),
                style.getCode(),
                style.getSortOrder(),
                style.getVersion(),
                translations == null ? Collections.emptyMap() : translations);
    }
}
