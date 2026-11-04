package com.klearvoy.translation;

import com.klearvoy.exception.TranslationProviderException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 校验模型返回的译文 JSON（设计文档 §7 的校验表）。
 *
 * <p>逐语言判定，产出两份清单：
 * <ul>
 *   <li>{@code valid}：通过校验的语言 → {@code field → 译文}（供落库）；</li>
 *   <li>{@code failed}：未通过的语言 → 失败原因（供逐语言报告，运营据此重试）。</li>
 * </ul>
 *
 * <p>校验规则（对应文档 §7 表）：
 * <table>
 *   <tr><th>情形</th><th>处理</th></tr>
 *   <tr><td>语言缺失（目标里有、JSON 里没有）</td><td>failed = "模型未返回该语言"</td></tr>
 *   <tr><td>语言多余（JSON 里有、目标里没有，含源语言/未知码）</td><td>忽略并记 warning（不落库）</td></tr>
 *   <tr><td>字段类型不对（非字符串）</td><td>failed = "字段类型非法"</td></tr>
 *   <tr><td>必填字段空/空白（name/title）</td><td>failed = "译文为空"</td></tr>
 *   <tr><td>超长（product/news/case name|title&gt;200、series name&gt;100）</td><td>failed = "超出长度上限"</td></tr>
 *   <tr><td>可选字段超长（series.description&gt;500；其余实体可选字段是 TEXT，无上限）</td>
 *       <td>failed = "&lt;语言&gt; 的字段 &lt;字段&gt; 超出长度上限（上限 N 字符）"</td></tr>
 *   <tr><td>描述类字段为空</td><td><b>合法</b>（允许空描述）</td></tr>
 *   <tr><td>整次调用失败 / 0 个有效语言</td><td>抛 {@link TranslationProviderException} → 502，不落库</td></tr>
 * </table>
 *
 * <p>"按实体字段集套用长度上限"由 {@link TranslationEntityType} 提供，故四实体共用同一套逻辑、
 * 上限各不相同（product 200 / series 100 / news·case 200）。
 */
@Slf4j
@Component
public class TranslationResponseValidator {

    /** 校验结果：通过的语言（可落库）与失败的语言（含原因）。 */
    public record Validated(Map<String, Map<String, String>> valid, Map<String, String> failed) {
    }

    /**
     * @param type        实体类型（决定字段集与长度上限）
     * @param targetLangs 本次请求的目标语言（用于判"缺失/多余"）
     * @param raw         模型返回的原始译文（lang → field → Object；值可能是非字符串）
     * @throws TranslationProviderException 有效语言数为 0（整次调用不可用 → 502，不落库）
     */
    public Validated validate(TranslationEntityType type, List<String> targetLangs,
                              Map<String, Map<String, Object>> raw) {
        Map<String, Map<String, Object>> source = raw == null ? Map.of() : raw;
        List<String> targets = targetLangs == null ? List.of() : targetLangs;

        Map<String, Map<String, String>> valid = new LinkedHashMap<>();
        Map<String, String> failed = new LinkedHashMap<>();

        for (String lang : targets) {
            Map<String, Object> fields = source.get(lang);
            if (fields == null) {
                failed.put(lang, "模型未返回该语言");
                continue;
            }
            String reason = validateLanguage(type, fields, lang, valid);
            if (reason != null) {
                failed.put(lang, reason);
            }
        }

        // 多余语言：JSON 里有、目标里没有（含源语言/未知码）→ 忽略并记 warning，不落库、不算失败。
        for (String lang : source.keySet()) {
            if (!targets.contains(lang)) {
                log.warn("模型返回了目标之外的语言 '{}'，已忽略（不落库）", lang);
            }
        }

        if (valid.isEmpty()) {
            // 整次调用不可用：0 个有效语言 → 502，不落库（部分成功落库仅发生在"至少 1 个有效"时）。
            throw new TranslationProviderException("模型未返回任何可用译文（有效语言 0 个）");
        }
        return new Validated(valid, failed);
    }

    /** 校验单个语言；通过则写入 {@code valid} 并返回 null，否则返回失败原因（不写入 valid）。 */
    private String validateLanguage(TranslationEntityType type, Map<String, Object> fields, String lang,
                                    Map<String, Map<String, String>> valid) {
        // ① 类型校验：本实体字段集里"出现且非 null"的字段必须是字符串，否则该语言整体判非法。
        for (String field : type.allFields()) {
            Object value = fields.get(field);
            if (value != null && !(value instanceof String)) {
                return "字段类型非法";
            }
        }

        Map<String, String> out = new LinkedHashMap<>();

        // ② 必填字段：缺失 / null / 空白 → "译文为空"；超长 → "超出长度上限"。
        String required = type.requiredField();
        Object requiredValue = fields.get(required);
        if (!(requiredValue instanceof String requiredText) || requiredText.isBlank()) {
            return "译文为空";
        }
        if (requiredText.length() > type.maxLength(required)) {
            return "超出长度上限";
        }
        out.put(required, requiredText);

        // ③ 可选字段：为空是**合法**状态（允许空描述），缺失即置 null；
        //    但非空时必须过长度上限——列是 varchar 的字段（series.description 500）会在这里被拦下，
        //    否则超长值要到落库时才撞列约束，表现为半写入 + 泛化的 400。
        for (String optional : type.optionalFields()) {
            Object value = fields.get(optional);
            if (value == null) {
                out.put(optional, null);
                continue;
            }
            String text = (String) value;
            int max = type.maxLength(optional);
            if (text.length() > max) {
                // 失败原因带语言、字段与上限：运营据此就能定位是哪一门语言的哪个字段要缩短。
                return lang + " 的字段 " + optional + " 超出长度上限（上限 " + max + " 字符）";
            }
            out.put(optional, text);
        }

        valid.put(lang, out);
        return null;
    }
}
