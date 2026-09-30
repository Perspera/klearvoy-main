package com.klearvoy.dto.request;

import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 类目 / 风格系列 / 表面处理字典的**单语言**条目（写入用）。
 *
 * <p>三个字典共用：类目 / 表面处理只用 {@code name}（其余忽略）；风格系列额外用
 * {@code description} 与 4 个营销属性（风格关键词 / 目标客户 / 价格定位 / 设计特征）。
 *
 * <p>语义（部分更新，与产品译文一致）：键未出现 = 该语言不动；{@code name} 非空 = upsert
 * （新增行标 {@code reviewed}）；{@code name} 为空 = 删除该语言行；{@code zh}/{@code en} 不可清空。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class TaxonomyTranslationRequest {

    /** 名称（该语言）。创建时 zh 必填（服务层校验）。 */
    @Size(max = 100, message = "名称长度不能超过100")
    private String name;

    /** 描述（该语言）。可空（仅风格系列使用）。 */
    @Size(max = 500, message = "描述长度不能超过500")
    private String description;

    /** 风格关键词（该语言）。可空（仅风格系列使用）。 */
    @Size(max = 255, message = "风格关键词长度不能超过255")
    private String styleKeywords;

    /** 目标客户（该语言）。可空（仅风格系列使用）。 */
    @Size(max = 255, message = "目标客户长度不能超过255")
    private String targetCustomers;

    /** 价格定位（该语言）。可空（仅风格系列使用）。 */
    @Size(max = 100, message = "价格定位长度不能超过100")
    private String pricePositioning;

    /** 设计特征（该语言）。可空（仅风格系列使用）。 */
    @Size(max = 500, message = "设计特征长度不能超过500")
    private String designFeatures;
}
