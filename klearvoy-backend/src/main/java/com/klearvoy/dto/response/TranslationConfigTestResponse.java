package com.klearvoy.dto.response;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 「测试连通性」的结果（{@code POST /api/admin/translations/config/test}）。
 *
 * <p><b>为什么失败也返回 HTTP 200</b>：这是一次**诊断**，不是业务失败。运维点了"测试"，
 * 期望看到的是"失败原因是什么"（401 key 错 / 402 余额不足 / 000 网络不通），
 * 而不是一个 500 加一段堆栈。真正的业务失败（没权限、没启用）才走 4xx/5xx。
 *
 * <p>{@code message} 里放的是**上游原文**（{@code OpenAiCompatibleTranslationProvider}
 * 会把 {@code error.message} 原样透出），运维据此就能判断是 key 错了还是欠费了。
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class TranslationConfigTestResponse {

    /** 是否调用成功。 */
    private boolean ok;

    /** 成功时的简述 / 失败时的上游错误原文。 */
    private String message;

    /** 本次调用耗时（毫秒）。上游正常时通常 1–5 秒。 */
    private long latencyMs;
}
