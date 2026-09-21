package com.klearvoy.translation;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * 选择 {@link TranslationProvider} 实现。
 *
 * <p><b>默认是真实实现</b>（{@code openai-compatible}）；{@link MockTranslationProvider} **只能**
 * 通过显式 {@code translation.provider=mock} 选择——绝不作为默认。这条是安全红线：
 * 假实现若被误当默认，运营会把带 {@code [MOCK]} 前缀的假译文标成"已校对"上线。
 *
 * <p>这里不做 key 校验——校验在 {@link TranslationProperties#validateOnStartup()}（{@code enabled=true}
 * 且非 mock 时缺 key → 启动失败）。分开的原因：本 bean 在 {@code enabled=false} 时也会被创建
 * （此时 provider 不被使用），不应因缺 key 而阻断整个应用启动。
 */
@Configuration
public class TranslationProviderConfig {

    @Bean
    public TranslationProvider translationProvider(TranslationProperties properties) {
        if (properties.isMockProvider()) {
            return new MockTranslationProvider();
        }
        return new OpenAiCompatibleTranslationProvider(properties);
    }
}
