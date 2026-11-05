package com.klearvoy.dto.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.Collections;
import java.util.Map;

/**
 * 字典项（**材质 / 安装方式**共用；系列已拆到 {@link SeriesResponse}，见设计文档 §3.4.1 S3）。
 *
 * <p>瘦身前的 {@code DictResponse} 被系列 / 材质 / 安装方式三个字典共用，于是
 * {@code nameEn}/{@code slug}/{@code description} 这些"只有 series 有"的字段在另外两个字典里
 * 恒为 null，只能标成可空。series 拆出后，本类只剩两个字典真正共有的列：
 * <ul>
 *   <li>{@code code}：材质 / 安装方式都有 code（{@code V1__baseline.sql} 里是 NOT NULL），
 *       故由可空改**必需**、不再标注；</li>
 *   <li>{@code name}：两个表都是 NOT NULL，不标可空。</li>
 * </ul>
 *
 * <p><b>多语言（V13）</b>：材质 / 安装方式原表只有单列中文 {@code name}，多语言内容住在
 * {@code material_translations} / {@code installation_method_translations}，以 {@code translations}
 * 暴露（键为语言码）。{@code name} 保留为**扁平回退名**（zh 优先，其次 en，再次遗留列），
 * 兼容旧前端；公开读接口只回 {@code reviewed} 译文。
 *
 * <p><b>为什么保留 4 参构造器</b>：{@code MaterialControllerTest} / {@code InstallationMethodControllerTest}
 * 用 {@code new DictResponse(id, code, name, version)} 构造测试数据；保留该重载避免为加字段而改测试。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class DictResponse {

    private Long id;

    /** 编码（材质 / 安装方式的 code 列，NOT NULL）。 */
    private String code;

    /** 名称（扁平回退名）。NOT NULL。 */
    private String name;

    /**
     * 乐观锁版本号（OP-49 遗留）：后台更新时必须原样回传，服务层比对不一致即 409。
     * 库内 NOT NULL，故不标可空。公开 {@code GET /api/materials} 与
     * {@code GET /api/installation-methods} 置 null 后因 {@code NON_NULL} 不出现在 JSON；
     * 管理端 {@code /admin/list} 有值时仍序列化。
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    private Long version;

    /** 多语言名称：键为语言码，值为该语言的条目。恒为对象（无译文时 {@code {}}）。 */
    private Map<String, DictTranslationResponse> translations;

    /** 兼容旧调用点的 4 参构造器（translations 置空对象）。 */
    public DictResponse(Long id, String code, String name, Long version) {
        this(id, code, name, version, Collections.emptyMap());
    }
}
