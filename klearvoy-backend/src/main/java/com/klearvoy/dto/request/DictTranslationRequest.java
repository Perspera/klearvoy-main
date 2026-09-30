package com.klearvoy.dto.request;

import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 字典（材质 / 安装方式）的单语言条目：请求里 {@code translations[lang]} 的值。
 *
 * <p>与 {@link ProductTranslationRequest} 同一套语义，只是字典**只有名称**可翻译
 * （没有描述列）：
 * <ul>
 *   <li>键**未出现** → 该语言不动；</li>
 *   <li>{@code name} **非空** → upsert；</li>
 *   <li>{@code name} 为**空串/null** → 删除该语言行。</li>
 * </ul>
 *
 * <p>{@code name} 上不加 {@code @NotBlank}：空名不是校验失败，而是"删掉这一行"的合法表达。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class DictTranslationRequest {

    /** 字典名称（该语言）。空串/null 表示删除该语言行。 */
    @Size(max = 100, message = "字典名称长度不能超过100")
    private String name;
}
