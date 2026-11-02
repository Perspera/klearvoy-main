package com.klearvoy.dto.request;

import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 新闻的单语言条目（请求里 {@code translations[lang]} 的值）。
 *
 * <p><b>请求语义（部分更新 + 显式删除，与产品/系列完全一致，见设计文档 §3.6）</b>：
 * <ul>
 *   <li>键**未出现** → 该语言不动；</li>
 *   <li>键出现且 {@code title} **非空** → upsert；</li>
 *   <li>键出现且 {@code title} 为**空串/null** → 删除该语言行（{@code title} NOT NULL，
 *       "清空"只能是删行；{@code summary}/{@code content} 一并丢弃）；但 {@code zh} 不可删 →
 *       400（在服务层校验）。</li>
 * </ul>
 *
 * <p>{@code title} 上**不加** {@code @NotBlank}：空标题不是"校验失败"，而是"删除该行"的合法
 * 表达（§4.5 E.3）；zh 不可删这条不变量在 {@code NewsService} 里按语言判定——Jakarta 注解
 * 表达不了"某几个键必填、其余可空"。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class NewsTranslationRequest {

    /** 标题（该语言）。空串/null 表示删除该语言行（zh 除外）。 */
    @Size(max = 200, message = "标题长度不能超过200")
    private String title;

    /** 摘要（该语言）。可空；传 null/空串即清空摘要。 */
    @Size(max = 500, message = "摘要长度不能超过500")
    private String summary;

    /**
     * 正文（该语言）。可空。列是 TEXT，上限取 utf8mb4 能稳定放下的字符数，
     * 超长在这里 400，而不是写库时 500。
     */
    @Size(max = ContentLimits.TEXT, message = "正文长度不能超过" + ContentLimits.TEXT)
    private String content;
}
