package com.klearvoy.dto.request;

import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 系列的单语言条目（请求里 {@code translations[lang]} 的值）。
 *
 * <p><b>请求语义（部分更新 + 显式删除，与产品的 {@link ProductTranslationRequest} 完全一致）</b>：
 * <ul>
 *   <li>键**未出现** → 该语言不动；</li>
 *   <li>键出现且 {@code name} **非空** → upsert；</li>
 *   <li>键出现且 {@code name} 为**空串/null** → 删除该语言行（{@code name} NOT NULL，
 *       "清空"只能是删行）；但 {@code zh}/{@code en} 不可删/清空 → 400（在服务层校验）。</li>
 * </ul>
 *
 * <p>{@code name} 上**不加** {@code @NotBlank}：空名不是"校验失败"，而是"删除该行"的合法表达；
 * zh/en 不可删这条不变量在 {@code SeriesService} 里按语言判定。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class SeriesTranslationRequest {

    /** 系列名称（该语言）。空串/null 表示删除该语言行（zh/en 除外）。 */
    @Size(max = 100, message = "系列名称长度不能超过100")
    private String name;

    /** 系列描述（该语言）。可空；传 null/空串即清空描述。 */
    @Size(max = 500, message = "系列描述长度不能超过500")
    private String description;
}
