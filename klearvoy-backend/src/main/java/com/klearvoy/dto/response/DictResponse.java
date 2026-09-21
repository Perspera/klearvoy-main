package com.klearvoy.dto.response;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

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
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class DictResponse {

    private Long id;

    /** 编码（材质 / 安装方式的 code 列，NOT NULL）。 */
    private String code;

    /** 名称。NOT NULL。 */
    private String name;

    /**
     * 乐观锁版本号（OP-49 遗留）：后台更新时必须原样回传，服务层比对不一致即 409。
     */
    private Long version;
}
