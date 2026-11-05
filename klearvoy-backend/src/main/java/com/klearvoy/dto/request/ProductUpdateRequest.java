package com.klearvoy.dto.request;

import com.klearvoy.validation.PublicProductImage;
import jakarta.validation.Valid;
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
public class ProductUpdateRequest {

    /**
     * 多语言名称 + 描述（部分更新语义，见 {@link ProductTranslationRequest}）：
     * 键未出现 = 不动；名非空 = upsert；名为空 = 删行；{@code zh}/{@code en} 不可删/清空 → 400。
     *
     * <p>{@code @Valid} 级联到 map 的值，让名称长度上限在控制器 {@code @Valid} 下生效。
     */
    @Valid
    private Map<String, ProductTranslationRequest> translations;

    @Size(max = 50, message = "安装方式长度不能超过50")
    private String installationMethod;

    /**
     * 单值材质 code。不写遗留列。仅当 {@link #materialCodes} 显式给出但没有有效 code
     * （空列表或只有空白）且本字段非空时，服务层把它当作唯一一条写入关联表。
     * {@code materialCodes} 不出现（null）时忽略本字段，关联行不动。
     */
    @Size(max = 50, message = "材质长度不能超过50")
    private String material;

    private Long seriesId;

    /**
     * 尚宏堂型号。**部分更新语义**：不出现（null）= 不动；空串 = 清除该型号。
     */
    @Size(max = 50, message = "尚宏堂型号长度不能超过50")
    private String shtModel;

    /**
     * 产品类目 id。**部分更新语义**：不出现（null）= 不动；**传 0 = 清除（置 NULL）**。
     *
     * <p>为什么"清除"要用 0 这个哨兵而不是 null：null 已经被"不动"占用了，JSON 里
     * 显式 {@code "categoryId": null} 与"整个字段不出现"在 Jackson 里无法区分。
     * 0 不是任何类目的 id（自增从 1 起），与前端"结构系列未选择用 0"是同一口径。
     */
    private Long categoryId;

    /** 风格系列 id（可空）。语义同 {@link #categoryId}：null = 不动，0 = 清除。 */
    private Long styleId;

    /**
     * SPU 级材质 code 列表。**整组替换**：出现即先删后插。
     * 不出现（null）= 一个都不动——这是刻意的：老客户端只更新名称/图片时，不该顺手
     * 把导入进来的材质关系抹掉，哪怕请求里还带着单值 {@link #material}。
     * 空列表且 {@code material} 有 code = 写入这一条（后台只填必填下拉）；
     * 空列表且 {@code material} 也空 = 清空全部材质。
     */
    private List<String> materialCodes;

    /** SPU 级表面处理/颜色 code 列表。语义同 {@link #materialCodes}。 */
    private List<String> finishCodes;

    /**
     * 变体（SKU）列表。语义同 {@link #materialCodes}（整组替换），但**空数组非法**：
     * 实体层不变量是"每个产品至少 1 个变体"，想清空请连带删产品，不要留一个没有 SKU 的 SPU。
     *
     * <p>{@code @Valid} 级联到列表元素，让 {@link ProductVariantRequest} 上的长度上限生效。
     */
    @Valid
    private List<ProductVariantRequest> variants;

    @Size(max = 50, message = "子类型长度不能超过50")
    private String subtype;

    /** 不传（null）= 不动。传了就必须是 正常 / 测试中 / 停产。 */
    @Pattern(regexp = ContentLimits.PRODUCT_STATUS, message = ContentLimits.PRODUCT_STATUS_MESSAGE)
    private String status;

    @Size(max = 50, message = "创建人长度不能超过50")
    private String creator;

    @Size(max = ContentLimits.TEXT, message = "备注长度不能超过" + ContentLimits.TEXT)
    private String remark;

    @Size(max = ContentLimits.IMAGE_PATH, message = "图片路径长度不能超过" + ContentLimits.IMAGE_PATH)
    @PublicProductImage
    private String imagePath;

    /**
     * 全部图片，顺序即展示顺序。每一项与 {@link #imagePath} 一样受 varchar(500) 约束，
     * 并且只允许本桶产品前缀；张数与产品表单 {@code maxFiles} 一致。
     *
     * <p><b>部分更新</b>：不出现（null）= 不动图库；显式 {@code []} = 清空。
     * 缺省必须保持 null，不能收成空列表——否则 {@code updateProduct} 会把它交给
     * 先删后插的替换逻辑，只改名称、状态或译文、省略图片字段的 PUT 会把图库删光且无报错。
     * 编辑页会回传现图，所以页面上不容易踩中。
     */
    @Size(max = ContentLimits.MAX_IMAGES, message = "图片数量不能超过" + ContentLimits.MAX_IMAGES)
    private List<@Size(max = ContentLimits.IMAGE_PATH, message = "图片路径长度不能超过" + ContentLimits.IMAGE_PATH)
            @PublicProductImage String> imagePaths;

    /**
     * 乐观锁版本号（OP-49 遗留）：必填，值为读取该产品时响应里的 {@code version}。
     * 缺失或不一致都会被拒绝——可选的话，"忘了传"就静默退化成"没有并发保护"。
     */
    private Long version;

    /**
     * @return 缺省且没有 {@link #imagePath} 时为 null（跳过替换）；显式空数组为
     *         空列表（清空）。旧客户端只传 {@code imagePath}（本字段缺省，或与空列表
     *         一起出现）时退化为单元素列表，封面仍能写入 {@code product_images}。
     */
    public List<String> getImagePaths() {
        // 兼容旧客户端只传 imagePath。显式 [] 且不带 imagePath 必须原样返回，不能改成 null。
        if ((imagePaths == null || imagePaths.isEmpty()) && imagePath != null && !imagePath.isEmpty()) {
            return java.util.Collections.singletonList(imagePath);
        }
        return imagePaths;
    }
}
