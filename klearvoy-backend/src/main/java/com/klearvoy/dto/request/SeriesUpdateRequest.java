package com.klearvoy.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.Map;

/**
 * 更新系列的请求（部分更新语义）。
 *
 * <p>字段语义：
 * <ul>
 *   <li>{@code slug}：为 null 表示不动；非空则归一化后更新（必填不变量见下）。</li>
 *   <li>{@code translations}：见 {@link SeriesTranslationRequest}——键未出现=不动 /
 *       非空名=upsert / 空名=删行 / {@code zh}·{@code en} 不可删。</li>
 * </ul>
 *
 * <p>{@code version} 必填（{@code VersionGuard} 比对，缺失或不一致即 409）——可选的话"忘了传"
 * 就静默退化成"没有并发保护"。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class SeriesUpdateRequest {

    /**
     * URL 标识（可选）；null 表示不改。格式与长度同 {@link SeriesCreateRequest}，
     * 空串不是「不改」（那是 null），会被 {@link Pattern} 拒绝。
     */
    @Size(max = SlugFormat.MAX_LENGTH, message = "系列 URL 标识长度不能超过100")
    @Pattern(regexp = SlugFormat.REGEXP, message = SlugFormat.MESSAGE)
    private String slug;

    /**
     * 多语言名称 + 描述（部分更新语义，见 {@link SeriesTranslationRequest}）。
     * {@code @Valid} 级联后，名称/描述的长度上限才会在控制器 {@code @Valid} 下生效。
     */
    @Valid
    private Map<String, SeriesTranslationRequest> translations;

    /**
     * 乐观锁版本号（OP-49 遗留）：必填，值为读取该系列时响应里的 {@code version}。
     * 缺失或不一致都会被拒绝。
     */
    private Long version;
}
