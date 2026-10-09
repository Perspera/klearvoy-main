package com.klearvoy.translation;

import com.klearvoy.dto.response.TranslationUsage;

import java.util.Map;

/**
 * 一次机翻调用的结果：{@code lang → field → 译文} + token 用量。
 *
 * <p><b>⚠️ 与设计文档 §7 的一处有意偏离</b>：文档把 {@code translations} 写成
 * {@code Map<String, Map<String, String>>}，但 §7 的校验表又要求
 * {@code TranslationResponseValidator} 处理"字段**类型不对**（非字符串）→ 记 failed"。
 * 若这里收窄成 {@code String} 值，非字符串（数字/对象/数组）在反序列化阶段就会被强转或直接抛错，
 * 校验器**根本看不到**"类型非法"这种情形，那条规则永远测不到。
 * 因此这里放宽为 {@code Object} 值，把"类型判断"留给校验器——这正是"校验器负责校验"的职责划分。
 * {@code MockTranslationProvider} 与真实 provider 的字符串字段都会落成 {@code String}。
 *
 * <p>{@code translations} 的键是模型返回的**全部**语言（可能含目标之外的语言）——多余语言由
 * 校验器忽略并记 warning；这里不做过滤，保持"provider 只负责取原始结果、校验器负责判定"的分工。
 */
public record TranslationResult(
        Map<String, Map<String, Object>> translations,
        TranslationUsage usage) {
}
