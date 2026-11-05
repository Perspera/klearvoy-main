package com.klearvoy.dto.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.klearvoy.entity.ProductCategory;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.Collections;
import java.util.Map;

/**
 * 产品类目字典响应（{@code GET /api/product-categories}）。
 *
 * <p>与 {@link SurfaceFinishResponse} / {@link ProductStyleResponse} 同范式：主表只持
 * {@code code}（语言无关业务键）+ {@code sort_order} + {@code version}，名称在
 * {@code product_category_translations}（一行一语言）。产品响应里也复用本类承载
 * {@code Product.category}（{@code ProductResponse.category}）。
 *
 * <p><b>可空性只看 DDL</b>：{@code id}/{@code code}/{@code sortOrder}/{@code version} 都是 NOT NULL；
 * {@code translations} 恒为对象（无译文时 {@code {}}，不是 null）。
 * {@code version} 另加 {@code NON_NULL}：公开 {@code GET /api/product-categories} 置 null 后键消失；
 * 管理端 {@code /admin/list} 有值时仍序列化。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class ProductCategoryResponse {

    private Long id;

    /** 类目代码（HANDLE/FUNCTIONAL/…），语言无关的唯一业务键。NOT NULL。 */
    private String code;

    /** 展示顺序。NOT NULL。 */
    private Integer sortOrder;

    /**
     * 乐观锁版本号：后台更新时必须原样回传。库内 NOT NULL，故不标可空。
     * 公开字典读置 null 后因 {@code NON_NULL} 不出现在 JSON。
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    private Long version;

    /** 多语言名称：键为语言码，值为该语言的条目。恒为对象。 */
    private Map<String, ProductCategoryTranslationResponse> translations;

    /** 由实体 + 已装载的译文组装。 */
    public static ProductCategoryResponse fromEntity(ProductCategory category,
                                                     Map<String, ProductCategoryTranslationResponse> translations) {
        return new ProductCategoryResponse(
                category.getId(),
                category.getCode(),
                category.getSortOrder(),
                category.getVersion(),
                translations == null ? Collections.emptyMap() : translations);
    }
}
