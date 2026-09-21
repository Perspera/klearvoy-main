package com.klearvoy.translation;

/**
 * 一次机翻调用的 token 用量（成本可见性）。
 *
 * <p>原样回传前端并写入 {@code operation_logs}（含 provider/model/tokens），**不新建表**
 * （设计文档 §7）。{@code provider} 取 {@link TranslationProvider#name()}——这让运营能一眼
 * 分辨"真数据"与"假数据"（{@code mock} 的产出带 {@code [MOCK]} 前缀且这里显示 {@code mock}）。
 *
 * <p>各 token 字段可空：{@code mock} provider 不消耗 token，返回 {@code null}；真实 provider
 * 若上游未回 usage 也为 {@code null}。因此本记录**不**对 token 做非空假设。
 */
public record Usage(
        Integer promptTokens,
        Integer completionTokens,
        Integer totalTokens,
        String model,
        String provider) {

    /** 未调用上游时的占位用量（如"无目标语言，全部已校对"或 mock）：token 为 null。 */
    public static Usage empty(String provider) {
        return new Usage(null, null, null, null, provider);
    }
}
