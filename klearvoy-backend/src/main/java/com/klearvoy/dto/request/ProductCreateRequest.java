package com.klearvoy.dto.request;

import com.klearvoy.validation.PublicProductImage;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;
import java.util.Map;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class ProductCreateRequest {

    @NotBlank(message = "公司编码不能为空")
    @Size(max = 50, message = "公司编码长度不能超过50")
    private String companyCode;

    /**
     * 多语言名称 + 描述（键 = 语言码，值 = 该语言的 name/description）。
     *
     * <p>创建时要求 {@code translations.zh.name} 与 {@code translations.en.name} **均非空**
     * ——延续旧 {@code nameCn}/{@code nameEn} 的 {@code @NotBlank} 不变量，在服务层校验
     * （用 Jakarta 注解表达不了"某几个键必填、其余可空"）。
     *
     * <p>{@code @Valid} 级联到 map 的值，让 {@link ProductTranslationRequest} 的名称长度上限
     * 在控制器 {@code @Valid} 下生效（否则超长名称会写进 varchar(200)）。
     */
    @Valid
    private Map<String, ProductTranslationRequest> translations;

    @NotBlank(message = "安装方式不能为空")
    @Size(max = 50, message = "安装方式长度不能超过50")
    private String installationMethod;

    /**
     * 单值材质 code（后台必填下拉）。公开筛选不读遗留列 {@code products.material}
     * （该列仍写空串）。{@link #materialCodes} 为空或未传时，服务层把本字段并进关联表。
     */
    @NotBlank(message = "材质不能为空")
    @Size(max = 50, message = "材质长度不能超过50")
    private String material;

    @NotNull(message = "系列ID不能为空")
    private Long seriesId;

    /**
     * 尚宏堂型号（可空，与 {@code companyCode} 构成双型号映射）。留空即不填。
     */
    @Size(max = 50, message = "尚宏堂型号长度不能超过50")
    private String shtModel;

    /**
     * 产品类目 id（可空）。**与结构系列 {@code seriesId}、风格系列 {@code styleId} 三者正交**。
     * 传了就必须存在，不存在 → 404（不静默置空）。
     */
    private Long categoryId;

    /** 风格系列 id（可空）。语义见 {@link #categoryId} 的正交说明。 */
    private Long styleId;

    /**
     * SPU 级材质 code 列表（多对多）。整组写入：重复 code 自动去重，按列表顺序定 {@code sort_order}。
     * 已有非空白 code 时只认本字段。不传（null）或空列表，且 {@link #material} 有 code 时，
     * 服务层改用该单值写入关联表（只填必填下拉也能被公开筛选命中）。
     */
    private List<String> materialCodes;

    /** SPU 级表面处理/颜色 code 列表（多对多）。语义同 {@link #materialCodes}。 */
    private List<String> finishCodes;

    /**
     * 变体（SKU）列表。整组写入（先删后插）；**空数组非法**（每个产品至少 1 个变体）。
     * 不传（null）= 不建任何变体。
     *
     * <p>{@code @Valid} 级联到列表元素，让 {@link ProductVariantRequest} 上的长度上限生效。
     */
    @Valid
    private List<ProductVariantRequest> variants;

    @Size(max = 50, message = "子类型长度不能超过50")
    private String subtype;

    /**
     * 产品状态：正常 / 测试中 / 停产。**不传 = 服务层取 {@code Product.STATUS_PUBLISHED}（发布态）**
     * ——默认值刻意不在这里写字面量，好让"新建记录取什么状态"与"公开面谁可见"共用同一个定义点，
     * 否则改了口径就会建一条进来立刻从公开列表消失的产品。
     * 名单外的值（例如「停用」）同样会从公开列表消失，但以前能以 200 落库；这里直接 400。
     */
    @Pattern(regexp = ContentLimits.PRODUCT_STATUS, message = ContentLimits.PRODUCT_STATUS_MESSAGE)
    private String status;

    @NotBlank(message = "创建人不能为空")
    @Size(max = 50, message = "创建人长度不能超过50")
    private String creator;

    @Size(max = ContentLimits.TEXT, message = "备注长度不能超过" + ContentLimits.TEXT)
    private String remark;

    @Size(max = ContentLimits.IMAGE_PATH, message = "图片路径长度不能超过" + ContentLimits.IMAGE_PATH)
    @PublicProductImage
    private String imagePath;

    /**
     * 图片列表。每一项与 {@link #imagePath} 一样受 varchar(500) 约束，并且只允许本桶产品前缀；
     * 张数与产品表单 {@code maxFiles} 一致。空列表表示不带图（创建）或清空（更新由对应 DTO 表达）。
     */
    @Size(max = ContentLimits.MAX_IMAGES, message = "图片数量不能超过" + ContentLimits.MAX_IMAGES)
    private List<@Size(max = ContentLimits.IMAGE_PATH, message = "图片路径长度不能超过" + ContentLimits.IMAGE_PATH)
            @PublicProductImage String> imagePaths;

    public List<String> getImagePaths() {
        // 兼容旧前端只传 imagePath
        if ((imagePaths == null || imagePaths.isEmpty()) && imagePath != null && !imagePath.isEmpty()) {
            return java.util.Collections.singletonList(imagePath);
        }
        return imagePaths != null ? imagePaths : java.util.Collections.emptyList();
    }
}
