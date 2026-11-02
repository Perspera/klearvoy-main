package com.klearvoy.dto.request;

/**
 * 系列 URL 标识的 Bean Validation 口径，与 {@code SeriesService.normalizeSlug} 对齐。
 *
 * <p>服务端只做「去首尾空白 + 转小写」，不再把非法字符折成连字符。因此注解要放行
 * 服务端会归一化的写法（{@code "  Knob-Handle  "}），并拒绝中文、下划线、空格夹在中间。
 * 空串不匹配（创建另有 {@code @NotBlank}；更新里 {@code null} 表示不改，空串不是 null）。
 *
 * <p>长度按<b>归一化前</b>的原文字符数计，上限与 {@code series.slug} 的 varchar(100) 相同。
 */
public final class SlugFormat {

    public static final int MAX_LENGTH = 100;

    /** 整串匹配：可选首尾空白，中间至少一个字母、数字或连字符。 */
    public static final String REGEXP = "\\s*[A-Za-z0-9-]+\\s*";

    public static final String MESSAGE =
            "URL 标识只能包含字母、数字和连字符（如 one-bar）；纯中文名称请另填英文标识";

    private SlugFormat() {
    }
}
