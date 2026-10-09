package com.klearvoy.translation;

import com.klearvoy.exception.TranslationProviderException;

/**
 * 可插拔机翻接口（设计文档 §7）。
 *
 * <p>一次调用翻译一个实体的**全部目标语言**（8 种），返回结构化结果，或在失败时抛
 * {@link TranslationProviderException}。
 *
 * <p><b>为什么是"一次调用翻全部语言"而不是"每语言一次"</b>：一次调用能共享源文本与上下文，
 * 省 token、省往返；且返回的 JSON 天然是一张 lang→fields 的表，与"按语言粒度落库/报告部分成功"
 * 的语义吻合。
 *
 * <p>实现须保证：4xx（鉴权/限流/参数）**不重试**、超时/5xx 才重试；`mock` 实现（仅显式选择时启用）
 * 产出的译文带不可混淆的 {@code [MOCK]} 标记，绝不能冒充真实翻译。
 */
public interface TranslationProvider {

    /** provider 标识（日志 / 用量 / {@code operation_logs} 用），如 {@code "openai-compatible"}、{@code "mock"}。 */
    String name();

    /**
     * 一次调用翻译一个实体的全部目标语言。
     *
     * @param request 源语言 + 源字段 + 目标语言 + 实体类型
     * @return 结构化译文（可能含目标之外的语言，交由校验器忽略）+ 用量
     * @throws TranslationProviderException 上游不可用（超时/5xx 重试后仍失败、4xx、或返回不可用输出）
     */
    TranslationResult translate(TranslationRequest request);
}
