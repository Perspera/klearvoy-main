package com.klearvoy.translation;

import jakarta.annotation.PostConstruct;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * 机翻配置（{@code translation.*}，见 {@code application.yml}）。
 *
 * <p><b>缺 key 的行为（loud 优于 silent）</b>：{@code enabled=true} 且 **非 mock** 时，
 * {@code api-key} 为空 → **启动即失败**（{@link #validateOnStartup()}），不给"上线后按钮静默 500"
 * 的机会。反之 {@code enabled=false} 时不校验——因为生成端点会返回 503
 * （{@code TRANSLATION_NOT_CONFIGURED}），已经是明确的 loud 失败。
 *
 * <p><b>mock 例外</b>：{@code provider=mock} 时**不**要求 key。mock 存在的意义正是"没有 key 时
 * 也能把接口与校对流程跑通"，若它也要求 key，则这个能力无从使用。mock 只能**显式**选择
 * （{@code translation.provider=mock}），**绝不作为默认**——默认是 {@code openai-compatible}。
 */
@Component
@ConfigurationProperties(prefix = "translation")
public class TranslationProperties {

    /** 是否启用机翻。默认 false：未配置的环境上，生成端点返回 503 而不是假装成功。 */
    private boolean enabled = false;

    /** provider 选择：{@code openai-compatible}（默认）或 {@code mock}（仅显式选择，假数据）。 */
    private String provider = "openai-compatible";

    /** OpenAI 兼容接口的 base URL（默认 DeepSeek）。 */
    private String baseUrl = "https://api.deepseek.com/v1";

    /** API key。**绝不写进代码/迁移**，只从环境变量 {@code TRANSLATION_API_KEY} 注入。 */
    private String apiKey = "";

    /** 模型名。 */
    private String model = "deepseek-chat";

    /** 单次 HTTP 调用的连接/读取超时（毫秒）。 */
    private long timeoutMs = 60_000L;

    /** 超时/5xx 的**最大重试次数**（4xx 不重试）。 */
    private int maxRetries = 2;

    /**
     * 启动期校验：{@code enabled=true} 且**非 mock** 时必须有 key。
     *
     * <p>抛 {@link IllegalStateException} 让应用**启动失败**（而不是延迟到用户点按钮）——
     * 这样部署方在发布阶段就发现漏配，而不是让运营在生产上撞到一个静默的 500。
     */
    @PostConstruct
    void validateOnStartup() {
        if (enabled && !isMockProvider() && (apiKey == null || apiKey.isBlank())) {
            throw new IllegalStateException(
                    "机翻已启用（translation.enabled=true）但未提供 API key：请注入环境变量 TRANSLATION_API_KEY"
                            + "（或配置 translation.api-key），或设 translation.enabled=false 关闭机翻。"
                            + "（translation.provider=mock 的假实现不需要 key，但它只用于联调，不能上线。）");
        }
    }

    /** 是否选择了 mock provider（仅显式 {@code translation.provider=mock}）。 */
    public boolean isMockProvider() {
        return "mock".equalsIgnoreCase(provider);
    }

    public boolean isEnabled() {
        return enabled;
    }

    public void setEnabled(boolean enabled) {
        this.enabled = enabled;
    }

    public String getProvider() {
        return provider;
    }

    public void setProvider(String provider) {
        this.provider = provider;
    }

    public String getBaseUrl() {
        return baseUrl;
    }

    public void setBaseUrl(String baseUrl) {
        this.baseUrl = baseUrl;
    }

    public String getApiKey() {
        return apiKey;
    }

    public void setApiKey(String apiKey) {
        this.apiKey = apiKey;
    }

    public String getModel() {
        return model;
    }

    public void setModel(String model) {
        this.model = model;
    }

    public long getTimeoutMs() {
        return timeoutMs;
    }

    public void setTimeoutMs(long timeoutMs) {
        this.timeoutMs = timeoutMs;
    }

    public int getMaxRetries() {
        return maxRetries;
    }

    public void setMaxRetries(int maxRetries) {
        this.maxRetries = maxRetries;
    }
}
