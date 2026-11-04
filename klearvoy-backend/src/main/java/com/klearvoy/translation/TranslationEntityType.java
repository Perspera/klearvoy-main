package com.klearvoy.translation;

import com.klearvoy.exception.BusinessException;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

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
 * {@code case_translations.title} varchar(200)；描述类字段多数是 TEXT（无上限），
 * 例外是 {@code series_translations.description} 为 varchar(500)——它必须与必填字段
 * 一样被校验，否则超长译文会在落库时撞列上限。
 */
public enum TranslationEntityType {

    /** 产品：必填 {@code name}(≤200)，可选 {@code description}(TEXT，无上限)。 */
    PRODUCT("product", "name", optionalLimits("description", Integer.MAX_VALUE), 200),
    /** 系列：必填 {@code name}(≤100)，可选 {@code description}(varchar(500))。 */
    SERIES("series", "name", optionalLimits("description", 500), 100),
    /** 新闻：必填 {@code title}(≤200)，可选 {@code summary}/{@code content}(TEXT，无上限)。 */
    NEWS("news", "title", optionalLimits("summary", Integer.MAX_VALUE, "content", Integer.MAX_VALUE), 200),
    /** 案例：必填 {@code title}(≤200)，可选 {@code description}(TEXT，无上限)。 */
    CASE("case", "title", optionalLimits("description", Integer.MAX_VALUE), 200);

    /** 列是 TEXT（无长度上限）时的哨兵值。 */
    private static final int UNBOUNDED = Integer.MAX_VALUE;

    private final String code;
    private final String requiredField;
    private final Map<String, Integer> optionalFieldLimits;
    private final List<String> optionalFields;
    private final int requiredMaxLength;

    TranslationEntityType(String code, String requiredField,
                          Map<String, Integer> optionalFieldLimits, int requiredMaxLength) {
        this.code = code;
        this.requiredField = requiredField;
        this.optionalFieldLimits = optionalFieldLimits;
        this.optionalFields = List.copyOf(optionalFieldLimits.keySet());
        this.requiredMaxLength = requiredMaxLength;
    }

    /**
     * 按「字段名, 上限」成对构造可选字段表。用 {@link LinkedHashMap} 保持声明顺序，
     * 使 {@link #allFields()} 的输出顺序稳定（校验与落库按同一顺序处理）。
     */
    private static Map<String, Integer> optionalLimits(Object... pairs) {
        Map<String, Integer> map = new LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) {
            map.put((String) pairs[i], (Integer) pairs[i + 1]);
        }
        return Collections.unmodifiableMap(map);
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

    /** 某字段的长度上限：必填字段用 {@code requiredMaxLength}，可选字段按 DDL 取值；
         TEXT 列返回 {@link #UNBOUNDED}（不是 0，也不是"不校验"）。 */
    public int maxLength(String field) {
        if (requiredField.equals(field)) {
            return requiredMaxLength;
        }
        return optionalFieldLimits.getOrDefault(field, UNBOUNDED);
    }
}
