package com.klearvoy.dto.response;

import com.klearvoy.entity.InstallationMethodTranslation;
import com.klearvoy.entity.MaterialTranslation;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 代码型字典（材质 / 安装方式）的单语言条目。
 *
 * <p>材质 {@code materials} 与安装方式 {@code installation_methods} 原表只有单列中文
 * {@code name}（V1 基线），多语言内容住在 {@code material_translations} /
 * {@code installation_method_translations}（V13 补建）。本类承载它们的
 * {@code name} + {@code review_status}——两个表的翻译行结构逐列相同，故共用一个值对象。
 *
 * <p><b>可空性只看 DDL</b>：{@code name} 与 {@code review_status} 在两表都是 NOT NULL，故均不标可空。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class DictTranslationResponse {

    /** 名称（该语言）。NOT NULL。 */
    private String name;

    /** 校对状态：{@code draft} / {@code reviewed}。NOT NULL。 */
    private String reviewStatus;

    /** 材质翻译行映射。 */
    public static DictTranslationResponse fromEntity(MaterialTranslation translation) {
        return new DictTranslationResponse(
                translation.getName(),
                translation.getReviewStatus() == null ? null : translation.getReviewStatus().value());
    }

    /** 安装方式翻译行映射。 */
    public static DictTranslationResponse fromEntity(InstallationMethodTranslation translation) {
        return new DictTranslationResponse(
                translation.getName(),
                translation.getReviewStatus() == null ? null : translation.getReviewStatus().value());
    }
}
