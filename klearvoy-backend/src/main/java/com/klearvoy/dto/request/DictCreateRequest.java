package com.klearvoy.dto.request;

import jakarta.validation.constraints.NotBlank;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class DictCreateRequest {

    @NotBlank(message = "NAME_REQUIRED")
    private String name;

    private String code;

    /** 英文名（可选，目前只有 series 使用）；slug 为空时会尝试由它生成。 */
    private String nameEn;

    /** URL 标识（可选）；不传则尝试由 nameEn 生成，生成不出则保持 null。 */
    private String slug;

    private String description;
}
