package com.klearvoy.dto.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.klearvoy.entity.SurfaceFinish;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.Collections;
import java.util.Map;

/**
 * 表面处理/颜色字典响应（{@code GET /api/surface-finishes}）。
 *
 * <p>与 {@link ProductCategoryResponse} 同范式：主表只持 {@code code} + {@code sort_order} +
 * {@code version}，名称在 {@code surface_finish_translations}。产品响应里也复用本类承载
 * 每个产品的表面处理（{@code ProductResponse.finishes}）。
 *
 * <p><b>可空性只看 DDL</b>：{@code id}/{@code code}/{@code sortOrder}/{@code version} 都是 NOT NULL；
 * {@code translations} 恒为对象。
 * {@code version} 另加 {@code NON_NULL}：公开 {@code GET /api/surface-finishes} 置 null 后键消失；
 * 管理端 {@code /admin/list} 有值时仍序列化。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class SurfaceFinishResponse {

    private Long id;

    /** 表面处理/颜色代码（MATTE_BLACK/GOLD/…），语言无关的唯一业务键。NOT NULL。 */
    private String code;

    /** 展示顺序。NOT NULL。 */
    private Integer sortOrder;

    /**
     * 乐观锁版本号：后台更新时必须原样回传。库内 NOT NULL，故不标可空。
     * 公开字典读置 null 后因 {@code NON_NULL} 不出现在 JSON。
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    private Long version;

    /** 多语言名称：键为语言码，值为该语言的条目。恒为对象。 */
    private Map<String, SurfaceFinishTranslationResponse> translations;

    /** 由实体 + 已装载的译文组装。 */
    public static SurfaceFinishResponse fromEntity(SurfaceFinish finish,
                                                   Map<String, SurfaceFinishTranslationResponse> translations) {
        return new SurfaceFinishResponse(
                finish.getId(),
                finish.getCode(),
                finish.getSortOrder(),
                finish.getVersion(),
                translations == null ? Collections.emptyMap() : translations);
    }
}
