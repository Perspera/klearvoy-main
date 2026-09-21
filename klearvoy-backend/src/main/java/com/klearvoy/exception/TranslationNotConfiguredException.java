package com.klearvoy.exception;

/**
 * 机翻功能未启用 / 未配置（{@code translation.enabled=false}）。
 *
 * <p>映射成 **503**（{@code TRANSLATION_NOT_CONFIGURED}），而不是 200 假成功、也不是 500：
 * "没配机翻"是一个明确的、可由运维解决的**前置条件缺失**，调用方（后台按钮）应据此提示
 * "机翻未启用"，而不是把它当成服务器故障去重试。
 *
 * <p>与 {@link BusinessException}（400）分开的原因：这是**环境配置**问题，不是请求参数问题；
 * 两者前端的处置完全不同（一个提示"去配置"，一个提示"改输入"）。
 */
public class TranslationNotConfiguredException extends RuntimeException {

    public TranslationNotConfiguredException(String message) {
        super(message);
    }
}
