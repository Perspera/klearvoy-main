package com.klearvoy.dto.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.klearvoy.entity.ProductVariant;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;

/**
 * 产品变体/SKU 条目（{@code ProductResponse.variants[]}）。
 *
 * <p>维度 = 规格/尺寸 × 安装方式；材质/表面处理不下沉到变体（留 SPU 级多对多，见设计文档 §1.2 ②）。
 * 每个产品至少 1 个变体：无规格分化时 = 1 个 {@code isDefault=true} 的默认变体。
 *
 * <p><b>可空性只看 DDL</b>（{@code product_variants}）：{@code variantCode}/{@code sizeText}/
 * {@code lengthMm}/{@code widthMm}/{@code heightMm}/{@code thicknessMm}/{@code installMethodCode}
 * 都是 {@code DEFAULT NULL}（标注可空）；{@code id}/{@code isDefault}/{@code needsReview}/
 * {@code sortOrder}/{@code version} 是 NOT NULL（不标可空）。
 * {@code needsReview}/{@code version} 另加 {@code NON_NULL}：公开读 {@code stripInternal}
 * 把它们置 null 后键消失，管理端非空值仍序列化。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class ProductVariantResponse {

    private Long id;

    /** SKU 编码。源数据无 → 可空，待业务确认生成规则。 */
    @Schema(nullable = true)
    private String variantCode;

    /** 规格原文（如 {@code 2.4M} / {@code 199*52*13MM}）。可空。 */
    @Schema(nullable = true)
    private String sizeText;

    /** 长度(mm，解析值)。可空。 */
    @Schema(nullable = true)
    private BigDecimal lengthMm;

    /** 宽度(mm，解析值)。可空。 */
    @Schema(nullable = true)
    private BigDecimal widthMm;

    /** 高度(mm，解析值)。可空。 */
    @Schema(nullable = true)
    private BigDecimal heightMm;

    /** 厚度(mm，解析值)。可空。 */
    @Schema(nullable = true)
    private BigDecimal thicknessMm;

    /** 安装方式代码（变体维度之一）。可空。 */
    @Schema(nullable = true)
    private String installMethodCode;

    /** 是否默认变体。NOT NULL。 */
    private Boolean isDefault;

    /** 规格解析不确定/需人工复核。库内 NOT NULL；公开读会被抹掉。 */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    private Boolean needsReview;

    /** 展示顺序。NOT NULL。 */
    private Integer sortOrder;

    /** 乐观锁版本号。库内 NOT NULL；公开读会被抹掉。 */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    private Long version;

    /** 由实体映射。 */
    public static ProductVariantResponse fromEntity(ProductVariant variant) {
        return new ProductVariantResponse(
                variant.getId(),
                variant.getVariantCode(),
                variant.getSizeText(),
                variant.getLengthMm(),
                variant.getWidthMm(),
                variant.getHeightMm(),
                variant.getThicknessMm(),
                variant.getInstallMethodCode(),
                variant.getIsDefault(),
                variant.getNeedsReview(),
                variant.getSortOrder(),
                variant.getVersion());
    }
}
