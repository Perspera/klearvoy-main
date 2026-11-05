package com.klearvoy.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.Map;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class DictCreateRequest {

    /** varchar(100)。超长在校验层拒绝，避免写库失败被报成冲突。 */
    @NotBlank(message = "NAME_REQUIRED")
    @Size(max = 100, message = "名称长度不能超过100")
    private String name;

    /** varchar(20)。不要用类目编码的 50。 */
    @Size(max = 20, message = "编码长度不能超过20")
    private String code;

    /** 英文名（可选，目前只有 series 使用）；slug 为空时会尝试由它生成。 */
    private String nameEn;

    /** URL 标识（可选）；不传则尝试由 nameEn 生成，生成不出则保持 null。 */
    private String slug;

    private String description;

    /**
     * 多语言名称（键 = 语言码，值 = 该语言的名称），T05 起可由管理端维护。
     *
     * <p>{@code name}（中文名）仍必填：它是 {@code materials.name} / {@code installation_methods.name}
     * 这一**遗留列**的落点，公开读的 {@code materialNameMap()} 至今从它取值。两者由服务层保持
     * 一致（写了 {@code translations.zh} 就同步覆盖 {@code name}），否则会出现"后台改了名、
     * 产品页还显示旧名"的静默漂移。
     *
     * <p>不传 = 只建中文名那一行也**不建**（与旧行为一致）；要 10 语言，前端必须显式提交。
     *
     * <p>{@code @Valid} 级联到 map 的值，让 {@link DictTranslationRequest} 的名称长度上限生效。
     */
    @Valid
    private Map<String, DictTranslationRequest> translations;
}
