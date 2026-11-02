package com.klearvoy.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.Map;

/**
 * 创建系列的请求。
 *
 * <p><b>为什么给 series 单独一个请求体、不复用 {@link DictCreateRequest}</b>：{@code DictCreateRequest}
 * 被材质 / 安装方式 / 系列三个字典共用，其中 {@code name} 带 {@code @NotBlank}。而 series 的名称
 * 已收敛进 {@code translations}（见设计文档 §3.4.1），若继续复用，客户端要么被迫发一个已被忽略的
 * {@code name}、要么就得放宽那个 {@code @NotBlank} 而波及另外两个字典——前者是"双源"，后者是
 * "为 A 改 B 的校验"。故 series 用独立请求体：只含它真正需要的字段（slug + translations）。
 *
 * <p>{@code slug} 由"可选"改为**必填**（{@link NotBlank}）：V9 起 slug 是 series 的唯一键，
 * 且语言无关；纯中文名生成不出 slug，故要求运营手填英文 slug（服务端仍会 {@code normalizeSlug} 归一化）。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class SeriesCreateRequest {

    /**
     * URL 标识（必填）。服务端再做 trim + 小写；格式与长度在这里挡，
     * 超长或含中文/下划线的值返回 400，而不是写进 varchar(100)。
     */
    @NotBlank(message = "系列 URL 标识不能为空")
    @Size(max = SlugFormat.MAX_LENGTH, message = "系列 URL 标识长度不能超过100")
    @Pattern(regexp = SlugFormat.REGEXP, message = SlugFormat.MESSAGE)
    private String slug;

    /**
     * 多语言名称 + 描述（键 = 语言码，值 = 该语言的 name/description）。
     *
     * <p>创建时要求 {@code translations.zh.name} **非空**（延续旧 {@code name} 的 {@code @NotBlank}
     * 不变量，在服务层校验）；英文可选——旧 {@code name_en} 本就是可选，英文缺失时前台回退 zh。
     *
     * <p>{@code @Valid} 级联到 map 的值，让 {@link SeriesTranslationRequest} 的长度上限
     * 在控制器 {@code @Valid} 下生效（否则超长名称会写进 varchar(100)）。
     */
    @Valid
    private Map<String, SeriesTranslationRequest> translations;
}
