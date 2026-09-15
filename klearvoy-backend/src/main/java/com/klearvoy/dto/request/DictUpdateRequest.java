package com.klearvoy.dto.request;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class DictUpdateRequest {

    private String name;

    private String code;

    /** 英文名（可选，目前只有 series 使用）。 */
    private String nameEn;

    /** URL 标识（可选）；传空串表示"不改"，由 normalizeSlug 决定是否清空。 */
    private String slug;

    private String description;

    /**
     * 乐观锁版本号（OP-49 遗留）：更新时必填，值为读取该字典项时响应里的 {@code version}。
     * 创建时留空。缺失或不一致都会被拒绝——可选的话，"忘了传"就静默退化成"没有并发保护"。
     */
    private Long version;
}
