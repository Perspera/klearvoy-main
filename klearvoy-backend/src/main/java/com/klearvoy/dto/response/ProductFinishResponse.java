package com.klearvoy.dto.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.klearvoy.entity.ProductFinish;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.Collections;
import java.util.Map;

/**
 * 产品 ↔ 表面处理/颜色条目（{@code ProductResponse.finishes[]}）。
 *
 * <p>多值表面处理（{@code 青铜色/白色/铁灰}）按 {@code / ； 、 换行} 拆分后每一条一个条目；
 * {@code sourceToken} 记源数据原词。名称多语言取自 {@code surface_finish_translations}。
 *
 * <p><b>可空性只看 DDL</b>：{@code finishId}/{@code code}/{@code sortOrder} 不标可空；
 * {@code sourceToken} 是 {@code DEFAULT NULL}（标注可空）；{@code translations} 恒为对象。
 * {@code sourceToken} 另加 {@code NON_NULL}：公开读 {@code stripInternal} 置 null 后键消失，
 * 管理端非空值仍序列化。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class ProductFinishResponse {

    /** 表面处理 id（{@code surface_finishes.id}）。NOT NULL。 */
    private Long finishId;

    /** 表面处理代码（{@code surface_finishes.code}）。NOT NULL。 */
    private String code;

    /** 扁平回退名（zh 优先，其次 en，再次 code）。NOT NULL。 */
    private String name;

    /** 展示顺序（源数据出现次序）。NOT NULL。 */
    private Integer sortOrder;

    /**
     * 源数据原始词（如 {@code 罗马灰}）。列可空。
     * 公开读由 {@code stripInternal} 置 null，本注解让键不出现；管理端有值时仍返回。
     */
    @Schema(nullable = true)
    @JsonInclude(JsonInclude.Include.NON_NULL)
    private String sourceToken;

    /** 多语言名称：键为语言码，值为该语言的条目。恒为对象。 */
    private Map<String, SurfaceFinishTranslationResponse> translations;

    /** 由关联实体 + 已装载的表面处理译文组装。 */
    public static ProductFinishResponse fromEntity(ProductFinish relation,
                                                   Map<String, SurfaceFinishTranslationResponse> translations) {
        Map<String, SurfaceFinishTranslationResponse> tr =
                translations == null ? Collections.emptyMap() : translations;
        String code = relation.getFinish() == null ? null : relation.getFinish().getCode();
        return new ProductFinishResponse(
                relation.getFinish() == null ? null : relation.getFinish().getId(),
                code,
                preferName(tr, code),
                relation.getSortOrder(),
                relation.getSourceToken(),
                tr);
    }

    /** 名称回退链：zh → en → code。 */
    static String preferName(Map<String, SurfaceFinishTranslationResponse> translations, String fallback) {
        for (String lang : new String[] {"zh", "en"}) {
            SurfaceFinishTranslationResponse entry = translations.get(lang);
            if (entry != null && entry.getName() != null && !entry.getName().isBlank()) {
                return entry.getName();
            }
        }
        return fallback;
    }
}
