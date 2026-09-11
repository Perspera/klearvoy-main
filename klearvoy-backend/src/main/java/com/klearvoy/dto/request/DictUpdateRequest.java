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
}
