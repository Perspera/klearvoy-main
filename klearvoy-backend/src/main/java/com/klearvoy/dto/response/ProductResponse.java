package com.klearvoy.dto.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.klearvoy.entity.Product;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.util.Collections;
import java.util.List;
import java.util.Map;

/**
 * 产品条目（公开读接口与管理端接口共用）。
 *
 * <p>标注依据与 {@link NewsResponse} 相同：**只看数据库约束**。
 *
 * <p>几个容易标错的地方：
 * <ul>
 *   <li>{@code images} **不标**——它是 {@code image_paths}（JSON）的字符串镜像，恒为数组；</li>
 *   <li>{@code installationMethodName}/{@code materialName} **不标**——取不到字典时回退成代码本身；</li>
 *   <li>{@code status}/{@code creator}/{@code version} **不标**——库里 NOT NULL，公开接口"消失"是
 *       {@code stripInternal} 置 null + {@code @JsonInclude(NON_NULL)} 的序列化行为。</li>
 *   <li>{@code shtModel} **标可空**——列本身允许 NULL；公开接口再由 {@code stripInternal} 置 null，
 *       配合字段级 {@code NON_NULL} 让键消失。管理端有值时仍序列化。</li>
 * </ul>
 *
 * <p><b>T03 新增聚合字段</b>（详情页变体选择器 + 结构化属性）：{@code category}/{@code style}
 * （可空 ManyToOne，随产品为 null）、{@code materials}/{@code finishes}（SPU 级多对多）、
 * {@code variants}（SKU 层）、{@code productImages}（复活的 {@code product_images} 结构化图片）。
 * 恒为数组/对象（无数据时空数组/空对象），故均不标可空。
 *
 * <p><b>{@code images} vs {@code productImages}</b>：{@code images} 是遗留 {@code image_paths}
 * JSON 的字符串镜像（列仍在，与实体字段同生；删列草稿未进 {@code db/migration/}，不要现在 DROP）；
 * {@code productImages} 是 T03 新增的结构化图片（带封面/顺序/溯源行号）。二者并存。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class ProductResponse {

    private Long id;
    private String companyCode;
    /**
     * 尚宏堂型号（内部对账字段，可空）。与 {@code companyCode}（克莱恩路型号）构成双型号映射。
     * 公开读由 {@code stripInternal} 置 null，本注解让键不出现；管理端有值时仍返回。
     */
    @Schema(nullable = true)
    @JsonInclude(JsonInclude.Include.NON_NULL)
    private String shtModel;
    /**
     * 多语言名称 + 描述：键为语言码（{@code SupportedLangs} 的 10 个），值为该语言的条目。
     * 恒为对象；只包含**真实存在**的语言行（未翻译的语言不出现键 → 前端走回退链）。
     */
    private Map<String, ProductTranslationResponse> translations;
    private String installationMethod;
    private String installationMethodName;
    private String material;
    private String materialName;
    private Long seriesId;
    /**
     * 系列的 URL 标识（语言无关的唯一键）。前台"按 slug 过滤、按语言显示名称"需要它，
     * 放在产品响应里可以省掉一次 `GET /api/series` 的额外往返。
     */
    private String seriesSlug;
    /**
     * 系列名称/描述的多语言译文（反规范化，避免详情页为取系列名再发一次 `/api/series`）。
     * 恒为对象（无译文时是 {@code {}}，不是 null）。
     */
    private Map<String, SeriesTranslationResponse> seriesTranslations;
    /**
     * 产品类目（可空；对应表缺类的行不阻塞导入）。含 code + 多语言名称。
     */
    @Schema(nullable = true)
    private ProductCategoryResponse category;
    /**
     * 风格系列（可空；缺失置空 + {@code needs_review}）。**与结构系列 series 语义不同**。
     */
    @Schema(nullable = true)
    private ProductStyleResponse style;
    /** SPU 级材质多对多（复合材质拆分后的每一条）。恒为数组。 */
    private List<ProductMaterialResponse> materials;
    /** SPU 级表面处理/颜色多对多（多值拆分后的每一条）。恒为数组。 */
    private List<ProductFinishResponse> finishes;
    /** SKU 层变体（规格 × 安装方式）。恒为数组（至少 1 个默认变体）。 */
    private List<ProductVariantResponse> variants;
    /** 结构化图片（来自 product_images）。恒为数组。 */
    private List<ProductImageResponse> productImages;
    @Schema(nullable = true)
    private String subtype;
    /** 内部字段：公开接口不返回（置 null 后因 NON_NULL 不出现在 JSON），管理端接口返回。 */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    private String status;
    @JsonInclude(JsonInclude.Include.NON_NULL)
    private String creator;
    @Schema(nullable = true)
    @JsonInclude(JsonInclude.Include.NON_NULL)
    private String remark;
    /**
     * 乐观锁版本号（OP-49 遗留）：后台更新时必须原样回传，服务层比对不一致即 409。
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    private Long version;
    @Schema(nullable = true)
    private String imagePath;
    /** 遗留 {@code image_paths} JSON 的字符串镜像（列仍在，删列草稿未入库）。恒为数组。 */
    private List<String> images;
    private LocalDateTime createdAt;
    @Schema(nullable = true)
    private LocalDateTime updatedAt;

    private static final ObjectMapper objectMapper = new ObjectMapper();

    public static ProductResponse fromEntity(Product product) {
        return fromEntity(product, Collections.emptyMap(), Collections.emptyMap(),
                Collections.emptyMap(), Collections.emptyMap());
    }

    /** 兼容重载（无聚合字段）：等价于传入空聚合。 */
    public static ProductResponse fromEntity(Product product,
            Map<String, String> materialNameMap,
            Map<String, String> installMethodNameMap,
            Map<String, ProductTranslationResponse> translations,
            Map<String, SeriesTranslationResponse> seriesTranslations) {
        return fromEntity(product, materialNameMap, installMethodNameMap, translations, seriesTranslations,
                null, null, Collections.emptyList(), Collections.emptyList(),
                Collections.emptyList(), Collections.emptyList());
    }

    /**
     * 完整组装：标量字段 + 各聚合维度（由服务层批量装载后传入，避免 N+1）。
     * 所有集合参数传 null 时按空集合处理（恒为数组/对象）。
     */
    public static ProductResponse fromEntity(Product product,
            Map<String, String> materialNameMap,
            Map<String, String> installMethodNameMap,
            Map<String, ProductTranslationResponse> translations,
            Map<String, SeriesTranslationResponse> seriesTranslations,
            ProductCategoryResponse category,
            ProductStyleResponse style,
            List<ProductMaterialResponse> materials,
            List<ProductFinishResponse> finishes,
            List<ProductVariantResponse> variants,
            List<ProductImageResponse> productImages) {
        ProductResponse response = new ProductResponse();
        response.setId(product.getId());
        response.setCompanyCode(product.getCompanyCode());
        response.setShtModel(product.getShtModel());
        response.setTranslations(translations == null ? Collections.emptyMap() : translations);
        response.setInstallationMethod(product.getInstallationMethod());
        response.setInstallationMethodName(installMethodNameMap.getOrDefault(
                product.getInstallationMethod(), product.getInstallationMethod()));
        // 单值 material / materialName 已改为**从 materials 派生**（取 sort_order 最小的那个），
        // 不再读 products.material 遗留列（V22 起该列恒为空串；列仍在，删列草稿未入库）。
        // 保留这两个字段是为了不改 API 契约：前端仍在读单值，而复合材质本来就有 materials 数组。
        // 语义变化：旧值可能是"历史上某次写入的第一个 code"（会陈旧），新值恒等于关联表首项。
        String primaryMaterialCode = materials == null || materials.isEmpty()
                ? null : materials.get(0).getCode();
        response.setMaterial(primaryMaterialCode);
        response.setMaterialName(primaryMaterialCode == null ? null
                : materialNameMap.getOrDefault(primaryMaterialCode, primaryMaterialCode));
        // series 可空（2026 导入无结构系列信息 → series_id=NULL）；缺失时不注入，避免 NPE。
        if (product.getSeries() != null) {
            response.setSeriesId(product.getSeries().getId());
            response.setSeriesSlug(product.getSeries().getSlug());
        }
        response.setSeriesTranslations(seriesTranslations == null ? Collections.emptyMap() : seriesTranslations);
        response.setCategory(category);
        response.setStyle(style);
        response.setMaterials(materials == null ? Collections.emptyList() : materials);
        response.setFinishes(finishes == null ? Collections.emptyList() : finishes);
        response.setVariants(variants == null ? Collections.emptyList() : variants);
        response.setProductImages(productImages == null ? Collections.emptyList() : productImages);
        response.setSubtype(product.getSubtype());
        response.setStatus(product.getStatus());
        response.setCreator(product.getCreator());
        response.setRemark(product.getRemark());
        response.setVersion(product.getVersion());
        response.setImagePath(product.getImagePath());
        response.setImages(parseImagePaths(product.getImagePaths()));
        response.setCreatedAt(product.getCreatedAt());
        response.setUpdatedAt(product.getUpdatedAt());
        return response;
    }

    private static List<String> parseImagePaths(String json) {
        if (json == null || json.isBlank()) return Collections.emptyList();
        try {
            return objectMapper.readValue(json, new TypeReference<List<String>>() {});
        } catch (Exception e) {
            return Collections.emptyList();
        }
    }
}
