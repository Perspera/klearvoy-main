package com.klearvoy.common;

import jakarta.persistence.AttributeConverter;
import jakarta.persistence.Converter;

/**
 * 翻译行的校对状态（机翻草稿 vs 已校对）。
 *
 * <p><b>为什么字段名叫 {@code review_status} 而不是 {@code status}</b>：
 * {@code news_articles.status} / {@code case_projects.status} 已经是"发布状态"
 * （varchar(20) NOT NULL），两者语义不同，命名必须区分——把"校对状态"也叫 status
 * 会让同一张实体上出现两个含义不同的 status，且没有任何编译期保护。
 *
 * <p><b>取值与落库</b>：只有 {@code draft}（机翻草稿，待校对）与 {@code reviewed}
 * （已校对，可对外展示）。数据库列是 varchar(20)，存的是小写字符串
 * （DDL 默认 {@code 'draft'}，迁移写入 {@code 'reviewed'}），因此用
 * {@link JpaConverter} 在枚举与字符串之间转换——**不能**用 {@code @Enumerated(STRING)}，
 * 那会把枚举名 {@code DRAFT}/{@code REVIEWED} 大写写库，与 DDL 默认值/迁移数据不符。
 *
 * <p><b>可见性规则</b>：只有 {@code reviewed} 的翻译行能对外展示；{@code draft}
 * 视同不存在（公开接口过滤 + 前端回退链跳过），见设计文档 §3.3 / §4.1。
 */
public enum ReviewStatus {

    /** 机翻草稿，待人工校对；前台与公开接口都不可见。 */
    DRAFT("draft"),

    /** 已人工校对，可对外展示。 */
    REVIEWED("reviewed");

    private final String value;

    ReviewStatus(String value) {
        this.value = value;
    }

    /** 落库/对外序列化用的字符串值（小写）。 */
    public String value() {
        return value;
    }

    /** 严格解析：非白名单值抛异常（宁可 loud 失败，也不静默当成 draft）。 */
    public static ReviewStatus fromValue(String value) {
        for (ReviewStatus status : values()) {
            if (status.value.equals(value)) {
                return status;
            }
        }
        throw new IllegalArgumentException("未知的校对状态：" + value);
    }

    /** 白名单校验：null 与未知值都返回 false。 */
    public static boolean isValid(String value) {
        if (value == null) {
            return false;
        }
        for (ReviewStatus status : values()) {
            if (status.value.equals(value)) {
                return true;
            }
        }
        return false;
    }

    /**
     * JPA 转换器：枚举 ↔ 小写字符串。
     *
     * <p>显式挂在实体字段上（{@code @Convert(converter = ReviewStatus.JpaConverter.class)}），
     * 不用 {@code autoApply}——autoApply 会隐式作用于所有 ReviewStatus 字段，读代码时
     * 看不出"这里做了转换"，而落库值与 DDL 默认值不一致的 bug 正是要避免的。
     */
    @Converter
    public static class JpaConverter implements AttributeConverter<ReviewStatus, String> {

        @Override
        public String convertToDatabaseColumn(ReviewStatus attribute) {
            return attribute == null ? null : attribute.value;
        }

        @Override
        public ReviewStatus convertToEntityAttribute(String dbData) {
            return dbData == null ? null : ReviewStatus.fromValue(dbData);
        }
    }
}
