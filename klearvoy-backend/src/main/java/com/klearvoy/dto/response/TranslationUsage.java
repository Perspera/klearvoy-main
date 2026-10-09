package com.klearvoy.dto.response;

/**
 * 一次机翻调用的 token 用量（成本可见性）。
 *
 * <p><b>为什么住在 {@code dto.response}</b>：它原样回传前端、也是
 * {@link TranslationGenerationResponse} 的字段。原先放在 {@code translation} 包时，
 * {@code dto → translation} 就成了一条反向依赖（架构评审 A-16）；移到这里之后依赖方向
 * 恢复正常——{@code translation} 可以引用 {@code dto}（provider 产出用量记录），
 * 反过来则不成立。
 *
 * <p>原样回传前端并写入 {@code operation_logs}（含 provider/model/tokens），**不新建表**
 * （设计文档 §7）。{@code provider} 取 {@link com.klearvoy.translation.TranslationProvider#name()}——
 * 这里刻意写全限定名而不是 import：javadoc 链接在源码里就是一条 import 边，一旦写成短名，
 * {@code dto → translation} 这条已删除的反向依赖会悄悄复活（{@code LayeringGuardTest} 会拦下）。
 * 这让运营能一眼分辨"真数据"与"假数据"（{@code mock} 的产出带 {@code [MOCK]} 前缀且这里显示 {@code mock}）。
 *
 * <p>各 token 字段可空：{@code mock} provider 不消耗 token，返回 {@code null}；真实 provider
 * 若上游未回 usage 也为 {@code null}。因此本记录**不**对 token 做非空假设。
 */
public record TranslationUsage(
        Integer promptTokens,
        Integer completionTokens,
        Integer totalTokens,
        String model,
        String provider) {

    /** 未调用上游时的占位用量（如"无目标语言，全部已校对"或 mock）：token 为 null。 */
    public static TranslationUsage empty(String provider) {
        return new TranslationUsage(null, null, null, null, provider);
    }
}
