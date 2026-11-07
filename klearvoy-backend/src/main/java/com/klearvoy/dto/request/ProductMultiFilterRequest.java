package com.klearvoy.dto.request;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.util.List;

/**
 * 产品列表的**多维筛选**参数载体（{@code GET /api/products} / {@code GET /api/products/admin/list}）。
 *
 * <p>把 7 个筛选维度收进一个对象，避免 {@code ProductService} 出现 9 个以上位置参数。
 * 各维度**可同时生效（AND）**，任一为 {@code null}/空即忽略该维度：
 * <ul>
 *   <li>{@code search}：关键字（命中公司编码 / 尚宏堂型号 / 任一语言译文名）；</li>
 *   <li>{@code categoryId}/{@code styleId}/{@code seriesId}：按 id 筛选（类目 / 风格系列 / 结构系列）；</li>
 *   <li>{@code materialCodes}/{@code finishCodes}/{@code installCodes}：按 code 多值筛选
 *       （材质 M2M / 表面处理 M2M / 变体安装方式）；</li>
 *   <li>{@code sizeMin}/{@code sizeMax}：按变体长度(mm)区间筛选。</li>
 * </ul>
 *
 * <p><b>归一化在服务层做</b>：空白 {@code search}、空集合、{@code "all"} 都会被归一成 {@code null}
 * （= 该维度不生效），避免"当成一个字面量去匹配"。关键字长度、每个多值参数的个数和单个 code
 * 的长度有上限，超限 400（{@link com.klearvoy.common.ProductQueryLimits}）。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class ProductMultiFilterRequest {

    private String search;
    private Long categoryId;
    private Long styleId;
    private Long seriesId;
    private List<String> materialCodes;
    private List<String> finishCodes;
    private List<String> installCodes;
    private BigDecimal sizeMin;
    private BigDecimal sizeMax;
    /** KV-19：管理端状态筛选（正常 / 测试中 / 停产）；公开端恒为 null。 */
    private String status;
}
