package com.klearvoy.dto.request;

import com.klearvoy.validation.PublicProductImage;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.Map;

/**
 * 新闻创建/更新请求。
 *
 * <p>可译内容（标题/摘要/正文）不再走扁平字段，改为 {@code translations} map（键=语言码）。
 * 校验口径随之迁移：**zh 标题必填**这条不变量（原 OP-15 的 {@code @NotBlank} 中文标题）改在
 * {@code NewsService} 里按语言判定——Jakarta 注解表达不了"某几个键必填、其余可空"。
 * 分类/图片仍在 DTO 上做长度校验；状态改为取值白名单。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class NewsRequest {

    /**
     * 多语言标题 + 摘要 + 正文（键 = 语言码，值 = 该语言的 title/summary/content）。
     *
     * <p>创建时要求 {@code translations.zh.title} **非空**（延续旧 {@code title} 的
     * {@code @NotBlank} 不变量）；英文可选——旧 {@code title_en} 本就是可空，英文缺失时前台回退 zh。
     *
     * <p>{@code @Valid} 级联到 map 的**值**：让 {@link NewsTranslationRequest} 上的长度上限
     * 在控制器 {@code @Valid} 下真正生效（否则超长标题会一路到 DB 触发 varchar(200) 截断 → 500，
     * 而旧扁平字段下是 400）。
     */
    @Valid
    private Map<String, NewsTranslationRequest> translations;

    @Size(max = 50, message = "分类不能超过 50 字")
    private String category;

    @Size(max = 500, message = "图片地址不能超过 500 字")
    @PublicProductImage
    private String image;

    /** 不传（null）= 创建时由服务层取 PUBLISHED，更新时不动。传了只允许 PUBLISHED / DRAFT。 */
    @Pattern(regexp = ContentLimits.PUBLISH_STATUS, message = ContentLimits.PUBLISH_STATUS_MESSAGE)
    private String status;

    private Boolean featured;

    /** KV-16：公开列表按 sortOrder 升序，负数会排到最前；后台表单已限制 min=0。 */
    @Min(value = 0, message = "排序不能小于0")
    private Integer sortOrder;

    /**
     * 乐观锁版本号（OP-49 遗留）：更新时必填，值为读取该条新闻时响应里的 {@code version}。
     * 创建时留空。缺失或不一致都会被拒绝——可选的话，"忘了传"就静默退化成"没有并发保护"。
     */
    private Long version;
}
