package com.klearvoy.dto.request;

import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 案例的单语言条目（请求里 {@code translations[lang]} 的值）。
 *
 * <p><b>请求语义（部分更新 + 显式删除，与产品/系列/新闻完全一致）</b>：
 * 键未出现=不动 / {@code title} 非空=upsert / {@code title} 为空=删行 / {@code zh} 不可删 → 400。
 *
 * <p>{@code title} 上不加 {@code @NotBlank}：空标题是"删除该行"的合法表达，zh 不可删在
 * {@code CaseService} 里按语言判定。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class CaseTranslationRequest {

    /** 标题（该语言）。空串/null 表示删除该语言行（zh 除外）。 */
    @Size(max = 200, message = "标题长度不能超过200")
    private String title;

    /** 描述（该语言）。可空；传 null/空串即清空描述。 */
    @Size(max = 2000, message = "描述长度不能超过2000")
    private String description;
}
