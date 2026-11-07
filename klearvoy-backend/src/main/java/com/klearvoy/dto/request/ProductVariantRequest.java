package com.klearvoy.dto.request;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;

/**
 * 产品变体（SKU）条目：写接口里 {@code variants[]} 的元素。
 *
 * <p>维度边界与 {@code ProductVariant} 实体一致：**规格/尺寸 × 安装方式**。材质与表面处理
 * **不在**变体上——它们是 SPU 级多对多（{@code materialCodes} / {@code finishCodes}），
 * 源数据没有"哪些规格×颜色是有效组合"的信息，强行笛卡尔展开等于造数据。
 *
 * <p><b>整组替换语义</b>：{@code variants} 出现在请求里 = 用这份列表**替换**该产品的全部变体
 * （先删后插）；不出现（null）= 一个都不动。空数组是**非法**的——实体层不变量是"每个产品
 * 至少 1 个变体"，显式传 {@code []} 会在服务层被拒（loud），不会被当成"不动"而静默留空。
 *
 * <p>尺寸字段全部**可空且互相独立**：源数据有 {@code 2.4M} 这种纯文本规格（只有
 * {@code sizeText}），也有 {@code 199*52*13MM} 这种可解析三边的（{@code length/width/height}）。
 * 不强求填全，也不由后端猜测缺的那个维度。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class ProductVariantRequest {

    /** SKU 编码。源数据无编码规则（OQ6）→ 可空，由运营按需手填。 */
    @Size(max = 80, message = "变体编码长度不能超过80")
    private String variantCode;

    /** 规格原文（如 {@code 2.4M} / {@code 199*52*13MM}）。可空。 */
    @Size(max = 200, message = "规格原文长度不能超过200")
    private String sizeText;

    /**
     * 长度(mm)。可空。列是 {@code decimal(10,2)}，且不得为负。
     * 超范围在这里 400，而不是写库失败后被说成数据冲突。
     */
    @DecimalMin(value = "0", message = "长度不能小于0")
    @Digits(integer = 8, fraction = 2, message = "长度最多8位整数、2位小数")
    private BigDecimal lengthMm;

    /** 宽度(mm)。可空。边界同 {@link #lengthMm}。 */
    @DecimalMin(value = "0", message = "宽度不能小于0")
    @Digits(integer = 8, fraction = 2, message = "宽度最多8位整数、2位小数")
    private BigDecimal widthMm;

    /** 高度(mm)。可空。边界同 {@link #lengthMm}。 */
    @DecimalMin(value = "0", message = "高度不能小于0")
    @Digits(integer = 8, fraction = 2, message = "高度最多8位整数、2位小数")
    private BigDecimal heightMm;

    /** 厚度(mm)。可空。边界同 {@link #lengthMm}。 */
    @DecimalMin(value = "0", message = "厚度不能小于0")
    @Digits(integer = 8, fraction = 2, message = "厚度最多8位整数、2位小数")
    private BigDecimal thicknessMm;

    /** 安装方式代码（变体维度之一）。可空。 */
    @Size(max = 50, message = "安装方式代码长度不能超过50")
    private String installMethodCode;

    /**
     * 是否默认变体（前台详情页默认选中的那个）。
     *
     * <p>一份列表里最多一个为 true；**一个都没标**时服务层把第一条设为默认——
     * "没有默认变体"不是合法状态，与其存一个下游要各自兜底的值，不如在写入时定死。
     */
    private Boolean isDefault;

    /** 展示顺序。缺省按列表顺序填。KV-16：负数会排到最前，禁止写入。 */
    @Min(value = 0, message = "排序不能小于0")
    private Integer sortOrder;
}
