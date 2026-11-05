package com.klearvoy.dto.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.klearvoy.entity.ProductMaterial;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.Collections;
import java.util.Map;

/**
 * 产品 ↔ 材质条目（{@code ProductResponse.materials[]}）。
 *
 * <p>复合材质（{@code 铝合金+钢}）按 {@code +} 拆分后每一条一个条目；{@code sourceToken} 记源数据
 * 原词供人工复核。名称多语言取自 {@code material_translations}（{@code translations}），
 * {@code name} 是扁平回退名（zh 优先，其次 en，再次实体遗留列）。
 *
 * <p><b>可空性只看 DDL</b>：{@code materialId}/{@code code}/{@code name}/{@code sortOrder} 不标可空；
 * {@code sourceToken} 是 {@code DEFAULT NULL}（标注可空）；{@code translations} 恒为对象。
 * {@code sourceToken} 另加 {@code NON_NULL}：公开读 {@code stripInternal} 置 null 后键消失，
 * 管理端非空值仍序列化。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class ProductMaterialResponse {

    /** 材质 id（{@code materials.id}）。NOT NULL。 */
    private Long materialId;

    /** 材质代码（{@code materials.code}）。NOT NULL。 */
    private String code;

    /** 扁平回退名（zh 优先，其次 en，再次 {@code materials.name} 遗留列）。NOT NULL。 */
    private String name;

    /** 展示顺序（源数据出现次序）。NOT NULL。 */
    private Integer sortOrder;

    /**
     * 源数据原始词（如 {@code 压铸实心铝合金}）。列可空。
     * 公开读由 {@code stripInternal} 置 null，本注解让键不出现；管理端有值时仍返回。
     */
    @Schema(nullable = true)
    @JsonInclude(JsonInclude.Include.NON_NULL)
    private String sourceToken;

    /** 多语言名称：键为语言码，值为该语言的条目。恒为对象。 */
    private Map<String, DictTranslationResponse> translations;

    /** 由关联实体 + 已装载的材质译文组装。 */
    public static ProductMaterialResponse fromEntity(ProductMaterial relation,
                                                     Map<String, DictTranslationResponse> translations) {
        Map<String, DictTranslationResponse> tr = translations == null ? Collections.emptyMap() : translations;
        String fallback = relation.getMaterial() == null ? null : relation.getMaterial().getName();
        return new ProductMaterialResponse(
                relation.getMaterial() == null ? null : relation.getMaterial().getId(),
                relation.getMaterial() == null ? null : relation.getMaterial().getCode(),
                preferName(tr, fallback),
                relation.getSortOrder(),
                relation.getSourceToken(),
                tr);
    }

    /** 名称回退链：zh → en → 遗留列。 */
    static String preferName(Map<String, DictTranslationResponse> translations, String fallback) {
        for (String lang : new String[] {"zh", "en"}) {
            DictTranslationResponse entry = translations.get(lang);
            if (entry != null && entry.getName() != null && !entry.getName().isBlank()) {
                return entry.getName();
            }
        }
        return fallback;
    }
}
