package com.klearvoy.dto.response;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 字典项（系列 / 材质 / 安装方式三个接口共用同一个返回体）。
 *
 * <p>标注依据与 {@link NewsResponse} 一样是**数据库约束**，但这里多一层：三个字典表的列集
 * **并不相同**，所以"本表没有的那一列"在响应里恒为 null。
 * <ul>
 *   <li>{@code series}：有 {@code name_en}/{@code slug}/{@code description}，**没有 {@code code}**；</li>
 *   <li>{@code materials} / {@code installation_methods}：有 {@code code}，**没有那三个**。</li>
 * </ul>
 * 所以 {@code code}/{@code nameEn}/{@code slug}/{@code description} 四个都标 nullable，
 * {@code name} 三个表都是 NOT NULL、有意不标。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class DictResponse {

    private Long id;
    /** 材质 / 安装方式有；系列表没有这一列，故系列接口恒返回 null。 */
    @Schema(nullable = true)
    private String code;
    private String name;
    /**
     * 英文名与 URL 标识：**目前只有 series 有**（材质 / 安装方式是代码型字典，无翻译需求），
     * 其余两个字典的这两个字段恒为 null，前台按"有则用、无则回退 name"处理。
     */
    @Schema(nullable = true)
    private String nameEn;
    @Schema(nullable = true)
    private String slug;
    /** 只有 series 有这一列，且列本身允许 NULL。 */
    @Schema(nullable = true)
    private String description;
    /**
     * 乐观锁版本号（OP-49 遗留）：后台更新时必须原样回传，服务层比对不一致即 409。
     * 放在最后，避免打乱既有全参构造调用的参数顺序（新增字段一律追加）。
     */
    private Long version;
}
