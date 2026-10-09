package com.klearvoy.exception;

import com.klearvoy.translation.OpenAiCompatibleTranslationProvider;
import com.klearvoy.translation.TranslationResponseValidator;

/**
 * 翻译提供方（上游 LLM）调用失败——本子系统的**显式**异常类型（不吞成通用 500）。
 *
 * <p><b>为什么住在 {@code exception} 包</b>：{@code GlobalExceptionHandler} 要按类型映射
 * HTTP 状态码，异常类型必须与处理器同侧，否则 {@code exception → translation} 就是又一条
 * 反向依赖（架构评审 A-16）。搬到这里之后，{@code translation/} 只剩"机翻本身"的东西
 * （provider、请求/响应、配置、校验器），不再被 {@code dto}/{@code exception} 反向引用。
 *
 * <p>触发场景：
 * <ul>
 *   <li>上游返回 5xx / 连接或读取超时，且**重试 {@code translation.max-retries} 次后仍失败**；</li>
 *   <li>上游返回 4xx（401 鉴权失败 / 429 限流 / 参数错误）——**不重试**，立即以明确错误返回；</li>
 *   <li>模型返回不可用输出（整次调用失败 / 0 个有效语言）——由
 *       {@link TranslationResponseValidator} 抛本异常。</li>
 * </ul>
 *
 * <p>映射成 **502**（{@code TRANSLATION_UNAVAILABLE}）。{@link #getMessage()} 里保留可读原因，
 * 且 **401/429 的上游 message 原样透出**（见 {@link OpenAiCompatibleTranslationProvider}），
 * 便于运营/运维一眼看出"是 key 不对"还是"被限流"。
 *
 * <p>{@link #getUpstreamStatus()} 记录上游 HTTP 状态码（0 表示非 HTTP 失败，如超时/IO）——
 * 仅供日志与排查，不直接回给客户端（客户端拿到的是 502 + 文案）。
 */
public class TranslationProviderException extends RuntimeException {

    /** 上游 HTTP 状态码；0 表示"非 HTTP 失败"（超时、连接失败、解析失败等）。 */
    private final int upstreamStatus;

    public TranslationProviderException(String message) {
        this(message, 0);
    }

    public TranslationProviderException(String message, int upstreamStatus) {
        super(message);
        this.upstreamStatus = upstreamStatus;
    }

    public TranslationProviderException(String message, Throwable cause) {
        super(message, cause);
        this.upstreamStatus = 0;
    }

    public int getUpstreamStatus() {
        return upstreamStatus;
    }
}
