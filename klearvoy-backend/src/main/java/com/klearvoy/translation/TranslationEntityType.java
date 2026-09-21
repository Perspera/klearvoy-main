package com.klearvoy.translation;

import com.klearvoy.exception.BusinessException;

import java.util.ArrayList;
import java.util.List;

/**
 * 可机翻的实体类型——把"字段集 + 必填字段 + 长度上限"集中到一处（设计文档 §7）。
 *
 * <p><b>为什么引入它</b>：{@code entityType}（{@code product|series|news|case}）在机翻链路上
 * 被三处共用——生成服务（取源字段 / 落库）、校验器（按字段集校验）、控制器（决定回哪个响应）。
 * 若各处各写一份 {@code switch}/{@code if}，加一个实体就要改三处、且容易漂移。集中成枚举后，
 * 字段集与长度上限是**唯一来源**，校验器"按实体字段集套用长度上限"这条要求也随之可测。
 *
 * <p><b>长度上限只看 DDL</b>：{@code product_translations.name} varchar(200)、
 * {@code series_translations.name} varchar(100)、{@code news_translations.title} /
 * {@code case_translations.title} varchar(200)。描述类字段是 TEXT，无上限。
 */
public enum TranslationEntityType {

    /** 产品：必填 {@code name}(≤200)，可选 {@code description}(TEXT)。 */
    PRODUCT("product", "name", List.of("description"), 200),
    /** 系列：必填 {@code name}(≤100)，可选 {@code description}(varchar(500))。 */
    SERIES("series", "name", List.of("description"), 100),
    /** 新闻：必填 {@code title}(≤200)，可选 {@code summary}/{@code content}(TEXT)。 */
    NEWS("news", "title", List.of("summary", "content"), 200),
    /** 案例：必填 {@code title}(≤200)，可选 {@code description}(TEXT)。 */
    CASE("case", "title", List.of("description"), 200);

    private final String code;
    private final String requiredField;
    private final List<String> optionalFields;
    private final int requiredMaxLength;

    TranslationEntityType(String code, String requiredField, List<String> optionalFields, int requiredMaxLength) {
        this.code = code;
        this.requiredField = requiredField;
        this.optionalFields = List.copyOf(optionalFields);
        this.requiredMaxLength = requiredMaxLength;
    }

    /**
     * 解析实体类型码；未知码 → {@link BusinessException}（→ 400）。
     *
     * <p>用 400 而非 500：这是调用方把路径变量写错了，不是服务器故障。
     */
    public static TranslationEntityType fromCode(String code) {
        for (TranslationEntityType type : values()) {
            if (type.code.equals(code)) {
                return type;
            }
        }
        throw new BusinessException("未知的实体类型：" + code);
    }

    /** 对外/路径用的实体类型码（{@code product|series|news|case}）。 */
    public String code() {
        return code;
    }

    /** 必填字段名（product/series = name；news/case = title）。 */
    public String requiredField() {
        return requiredField;
    }

    /** 可选字段名（描述/摘要/正文）。 */
    public List<String> optionalFields() {
        return optionalFields;
    }

    /** 该实体的全部可译字段（必填在前）。 */
    public List<String> allFields() {
        List<String> all = new ArrayList<>();
        all.add(requiredField);
        all.addAll(optionalFields);
        return all;
    }

    /** 某字段的长度上限；描述类字段无上限（TEXT）。 */
    public int maxLength(String field) {
        return requiredField.equals(field) ? requiredMaxLength : Integer.MAX_VALUE;
    }
}
