package com.klearvoy.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.Map;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class DictUpdateRequest {

    /** varchar(100)。null 表示不改。 */
    @Size(max = 100, message = "名称长度不能超过100")
    private String name;

    /** varchar(20)。不要用类目编码的 50。null 表示不改。 */
    @Size(max = 20, message = "编码长度不能超过20")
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

    /**
     * 多语言名称（键 = 语言码，值 = 该语言的名称）。
     *
     * <p>**部分更新语义**：不出现（null）= 一行都不动；出现则"非空 upsert、空名删行"，
     * 与产品译文同一口径。写了 {@code translations.zh} 会同步覆盖遗留列 {@code name}。
     * 反过来，只改 {@code name}、请求里没有 {@code translations.zh} 时，服务层把 zh 译文
     * upsert 成同一个名字并标 reviewed——管理端字典页只提交 {@code name}，公开读又优先用译文。
     *
     * <p>{@code @Valid} 级联到 map 的值。更新方法本身也必须标 {@code @Valid}，否则这里不会跑。
     */
    @Valid
    private Map<String, DictTranslationRequest> translations;
}
