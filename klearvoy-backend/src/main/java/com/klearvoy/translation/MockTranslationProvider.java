package com.klearvoy.translation;

import com.klearvoy.dto.response.TranslationUsage;
import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 假机翻实现——**仅供联调**（用户尚未拿到 API key 时，让"接口 + 校对流程"能端到端跑通）。
 *
 * <p><b>安全红线</b>：它的产出**必须**带不可混淆的标记（{@code [MOCK]} 前缀），且**只能**
 * 通过显式 {@code translation.provider=mock} 选择，**绝不作为默认**。理由：若假译文看起来像
 * 真翻译，运营会把它标成 {@code reviewed} 上线——那是**静默的内容伪造**。标记 + 启动 WARN
 * + {@code operation_logs} 里记录 {@code provider=mock} 三处共同保证"假数据一眼可辨"。
 *
 * <p>实现：对每个目标语言、每个源字段，产出 {@code [MOCK][<lang>] <源文本>}。不消耗 token，
 * {@link TranslationUsage} 的 token 字段为 null、provider 为 {@code mock}。
 */
@Slf4j
public class MockTranslationProvider implements TranslationProvider {

    /** provider 标识：会写入 {@code operation_logs}，让运营在审计里也能分辨假数据。 */
    public static final String NAME = "mock";

    /** 假译文前缀：不可混淆的标记（测试与守卫都依赖它）。 */
    public static final String MARKER = "[MOCK]";

    @PostConstruct
    void warnOnStartup() {
        log.warn("⚠️ 机翻使用 MockTranslationProvider（假实现）：产出译文带 {} 前缀，"
                + "**切勿当作真实翻译校对上线**。仅限联调；上线请设 translation.provider=openai-compatible 并注入 key。",
                MARKER);
    }

    @Override
    public String name() {
        return NAME;
    }

    @Override
    public TranslationResult translate(TranslationRequest request) {
        Map<String, Map<String, Object>> translations = new LinkedHashMap<>();
        List<String> targetLangs = request.targetLangs() == null ? List.of() : request.targetLangs();
        Map<String, String> sourceFields = request.fields() == null ? Map.of() : request.fields();
        for (String lang : targetLangs) {
            Map<String, Object> fields = new LinkedHashMap<>();
            for (Map.Entry<String, String> entry : sourceFields.entrySet()) {
                String sourceValue = entry.getValue() == null ? "" : entry.getValue();
                fields.put(entry.getKey(), MARKER + "[" + lang + "] " + sourceValue);
            }
            translations.put(lang, fields);
        }
        return new TranslationResult(translations, TranslationUsage.empty(NAME));
    }
}
