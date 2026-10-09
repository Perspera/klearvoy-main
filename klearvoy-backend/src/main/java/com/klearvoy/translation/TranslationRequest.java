package com.klearvoy.translation;

import java.util.List;
import java.util.Map;

/**
 * 一次机翻请求的值对象：源语言 + 源字段 + 目标语言 + 实体类型。
 *
 * <p>{@code entityType}（{@code product | series | news | case}）决定**字段集**：
 * product/series = {@code name,description}；news = {@code title,summary,content}；
 * case = {@code title,description}（设计文档 §7）。它既用于提示模型，也用于让
 * {@link TranslationResponseValidator} 按对应字段集校验返回。
 *
 * <p>{@code fields} 只包含**有值**的源字段（如描述为 null 时不出现该键）——避免把
 * "无描述"当成"空描述"塞给模型。不可变拷贝由调用方保证（{@link com.klearvoy.service.TranslationGenerationService}
 * 构造时即用新 map）。
 */
public record TranslationRequest(
        String sourceLang,
        Map<String, String> fields,
        List<String> targetLangs,
        String entityType) {
}
