package com.klearvoy.translation;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * {@link TranslationProperties} 的启动期校验（"缺 key 的行为：loud 优于 silent"，设计文档 §7）。
 *
 * <p>这些用例直接调 {@code validateOnStartup()}（包级可见），等价于 {@code @PostConstruct} 在真实
 * 启动时抛不抛——把"上线后按钮静默 500"这种最难排查的形态，前移到部署阶段直接失败。
 */
class TranslationPropertiesTest {

    private static TranslationProperties props(boolean enabled, String provider, String apiKey) {
        TranslationProperties p = new TranslationProperties();
        p.setEnabled(enabled);
        p.setProvider(provider);
        p.setApiKey(apiKey);
        return p;
    }

    @Test
    @DisplayName("enabled=true + 真实 provider + 空 key → 启动即失败（明确点名 TRANSLATION_API_KEY）")
    void enabledWithRealProviderAndNoKeyFailsFast() {
        TranslationProperties p = props(true, "openai-compatible", "");

        IllegalStateException ex = assertThrows(IllegalStateException.class, p::validateOnStartup);
        assertTrue(ex.getMessage().contains("TRANSLATION_API_KEY"),
                "错误信息要点名缺的环境变量，便于运维定位：" + ex.getMessage());
    }

    @Test
    @DisplayName("enabled=true + mock provider + 空 key → **不**失败（mock 的意义就是无 key 也能联调）")
    void mockProviderDoesNotRequireKey() {
        assertDoesNotThrow(() -> props(true, "mock", "").validateOnStartup());
    }

    @Test
    @DisplayName("enabled=false + 空 key → 不失败（生成端点会返回 503，已是明确的 loud 失败）")
    void disabledDoesNotRequireKey() {
        assertDoesNotThrow(() -> props(false, "openai-compatible", "").validateOnStartup());
    }

    @Test
    @DisplayName("enabled=true + 真实 provider + 有 key → 通过")
    void enabledWithKeyPasses() {
        assertDoesNotThrow(() -> props(true, "openai-compatible", "sk-xxx").validateOnStartup());
    }
}
