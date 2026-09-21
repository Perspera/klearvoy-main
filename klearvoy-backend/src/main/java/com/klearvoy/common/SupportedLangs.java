package com.klearvoy.common;

import java.util.List;
import java.util.Set;

/**
 * 支持的语言代码白名单——镜像前端的 {@code lib/lang.ts#SUPPORTED_LANGS}。
 *
 * <p><b>为什么需要它</b>：翻译表的 {@code lang} 是 varchar(10)，DB 层挡不住任意串。
 * 若不校验，写入 {@code "xx"} 会落成一行"永远读不到"的静默死数据（回退链只认这 10 个码）。
 * 因此凡写入翻译行的语言都必须先过这里，非白名单 → 400。
 *
 * <p><b>只认 10 个 2 字母码</b>（用户拍板，不做区域码如 {@code zh-TW}）。
 * 与前端 {@code SUPPORTED_LANGS} 必须逐字一致；两者漂移的症状是"后台能存、前台读不到"。
 */
public final class SupportedLangs {

    /** 10 种支持的语言，顺序与前端 {@code lib/lang.ts} 一致（后台语言 tab 按此顺序）。 */
    public static final List<String> ORDERED =
            List.of("en", "zh", "ru", "es", "pt", "ar", "he", "pl", "sr", "uk");

    /** 供 O(1) 白名单判断。 */
    public static final Set<String> ALL = Set.copyOf(ORDERED);

    private SupportedLangs() {
    }

    /** 是否受支持；null 与未知码都返回 false。 */
    public static boolean isSupported(String lang) {
        return lang != null && ALL.contains(lang);
    }
}
