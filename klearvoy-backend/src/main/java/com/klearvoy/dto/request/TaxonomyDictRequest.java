package com.klearvoy.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.Map;

/**
 * 类目 / 风格系列 / 表面处理字典的写入请求（创建 + 更新共用）。
 *
 * <p>字典一律「{@code code} 单列 + {@code *_translations} 多语言表」（设计文档 §8.3）：
 * {@code code} 是语言无关的唯一业务键，名称在 {@code translations} 里按语言给出。
 *
 * <p>字段语义：
 * <ul>
 *   <li>创建：{@code code} 必填且唯一，{@code translations.zh.name} 必填；{@code version} 忽略。</li>
 *   <li>更新：{@code code}/{@code sortOrder} 为 null 表示不动；{@code translations} 见
 *       {@link TaxonomyTranslationRequest}；{@code version} 必填（乐观锁比对，缺失或不一致即 409）。</li>
 * </ul>
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class TaxonomyDictRequest {

    /** 编码（语言无关唯一键）。创建必填；更新时为 null 表示不改。 */
    @Size(max = 50, message = "编码长度不能超过50")
    private String code;

    /** 展示顺序；为 null 表示不改（创建时默认 0）。KV-16：负数会排到最前，禁止写入。 */
    @Min(value = 0, message = "排序不能小于0")
    private Integer sortOrder;

    /**
     * 多语言名称（+ 风格系列的营销属性）。
     * {@code @Valid} 级联到值对象，否则 {@link TaxonomyTranslationRequest} 的长度上限不执行。
     */
    @Valid
    private Map<String, TaxonomyTranslationRequest> translations;

    /** 乐观锁版本号：更新时必填；创建时留空。 */
    private Long version;
}
