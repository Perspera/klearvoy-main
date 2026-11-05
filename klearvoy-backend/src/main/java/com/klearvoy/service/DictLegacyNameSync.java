package com.klearvoy.service;

import com.klearvoy.dto.request.DictTranslationRequest;

import java.util.HashMap;
import java.util.Map;
import java.util.Objects;

/**
 * 材质 / 安装方式的遗留列 {@code name} 与 zh 译文对齐。
 *
 * <p>管理端字典页更新只提交 {@code { name, code? }}，不带 {@code translations}。
 * 公开读（字典列表、产品聚合的 {@code materials[].name}）优先用已校对的 zh 译文，
 * 所以只改遗留列会让访客继续看到旧中文名。这里在「name 变了、且请求没带
 * {@code translations.zh}」时补一条 zh，交给既有的 {@code applyTranslations}
 * upsert 并标 reviewed。请求里已经有 {@code translations.zh} 则原样返回——
 * 那条路径仍以译文覆盖遗留列。
 */
final class DictLegacyNameSync {

    private DictLegacyNameSync() {
    }

    static Map<String, DictTranslationRequest> withZhFromLegacyName(
            String previousName,
            String currentName,
            Map<String, DictTranslationRequest> translations) {
        if (translations != null && translations.containsKey("zh")) {
            return translations;
        }
        if (currentName == null || Objects.equals(previousName, currentName)) {
            return translations;
        }
        String next = currentName.trim();
        if (next.isEmpty()) {
            return translations;
        }
        Map<String, DictTranslationRequest> merged = new HashMap<>();
        if (translations != null) {
            merged.putAll(translations);
        }
        merged.put("zh", new DictTranslationRequest(next));
        return merged;
    }
}
