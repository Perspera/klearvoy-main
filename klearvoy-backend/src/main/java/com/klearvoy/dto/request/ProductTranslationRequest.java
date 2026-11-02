package com.klearvoy.dto.request;

import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 产品的单语言条目（请求里 {@code translations[lang]} 的值）。
 *
 * <p><b>请求语义（部分更新 + 显式删除，见设计文档 §3.6）</b>：
 * <ul>
 *   <li>键**未出现** → 该语言不动；</li>
 *   <li>键出现且 {@code name} **非空** → upsert；</li>
 *   <li>键出现且 {@code name} 为**空串/null** → 删除该语言行（{@code name} NOT NULL，
 *       "清空"只能是删行）；但 {@code zh}/{@code en} 不可删/清空 → 400（在服务层校验）。</li>
 * </ul>
 *
 * <p>{@code name} 上**不加** {@code @NotBlank}：空名不是"校验失败"，而是"删除该行"的
 * 合法表达（§4.5 E.3）；zh/en 不可删这条不变量在 {@code ProductService} 里按语言判定，
 * 用 Jakarta 注解表达不了"某几个键必填、其余可空"。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class ProductTranslationRequest {

    /** 产品名称（该语言）。空串/null 表示删除该语言行（zh/en 除外）。 */
    @Size(max = 200, message = "产品名称长度不能超过200")
    private String name;

    /**
     * 产品描述（该语言）。可空；传 null/空串即清空描述。
     * 列是 TEXT，上限取 utf8mb4 能稳定放下的字符数，超长在这里 400，而不是写库时 500。
     */
    @Size(max = ContentLimits.TEXT, message = "产品描述长度不能超过" + ContentLimits.TEXT)
    private String description;
}
