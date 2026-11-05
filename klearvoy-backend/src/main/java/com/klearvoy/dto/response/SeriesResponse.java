package com.klearvoy.dto.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.klearvoy.entity.Series;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.Collections;
import java.util.Map;

/**
 * 系列字典专用响应（{@code GET /api/series}）。
 *
 * <p><b>为什么把 series 从共用的 {@link DictResponse} 里拆出来</b>：{@code DictResponse} 原被
 * 系列 / 材质 / 安装方式三个字典共用。series 的 {@code name} 迁到翻译表后，"系列响应"与
 * "材质 / 安装方式响应"的字段集不再相同（系列有 slug + 多语言译文，另两者只有 code + 单值名），
 * 硬塞进同一个响应会让每个字段都变成"这个字典有、那个字典没有"的可空字段——正是要消灭的
 * 双源/空壳形态。故拆出本类，{@code DictResponse} 只服务材质 / 安装方式（见设计文档 §3.4.1 S3）。
 *
 * <p>字段可空性只看 DDL：{@code id}/{@code slug}/{@code version} 在 {@code series} 表都是
 * NOT NULL，故均不标可空；{@code translations} 恒为对象（无译文时是 {@code {}}，不是 null），
 * 其**值** {@link SeriesTranslationResponse} 的可空性各自标注。
 *
 * <p>{@code version} 另加字段级 {@code NON_NULL}：公开 {@code GET /api/series} 由控制器置 null
 * 后键不出现；管理端 {@code /admin/list} 有值时仍序列化。这是“键可能不存在”，不是列可空。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class SeriesResponse {

    private Long id;

    /** 语言无关的唯一键（V9 起 slug 是 series 的唯一键，NOT NULL）。 */
    private String slug;

    /**
     * 乐观锁版本号（OP-49 遗留）：后台更新时必须原样回传。库内 NOT NULL，故不标可空。
     * 公开读置 null 后因 {@code NON_NULL} 不出现在 JSON。
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    private Long version;

    /**
     * 多语言名称 + 描述：键为语言码（{@code SupportedLangs} 的 10 个），值为该语言的条目。
     * 恒为对象；只包含**真实存在**的语言行（未翻译的语言不出现键 → 前端走回退链）。
     */
    private Map<String, SeriesTranslationResponse> translations;

    /** 由实体 + 已装载的译文组装。 */
    public static SeriesResponse fromEntity(Series series, Map<String, SeriesTranslationResponse> translations) {
        return new SeriesResponse(
                series.getId(),
                series.getSlug(),
                series.getVersion(),
                translations == null ? Collections.emptyMap() : translations);
    }
}
