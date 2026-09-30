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
 * <p>标注依据与 {@link NewsResponse} 相同：**只看数据库约束**（`V1__baseline.sql` 的
 * {@code products} 建表语句 + `V2` 给 series 加的 name_en/slug + `V6` 的 version 列）。
 *
 * <p>几个容易标错的地方：
 * <ul>
 *   <li>{@code images} **不标**——{@code parseImagePaths} 对 null/空串返回
 *       {@code Collections.emptyList()}，所以它恒为数组、不会是 null（空数组与 null 是两件事）；</li>
 *   <li>{@code installationMethodName}/{@code materialName} **不标**——取不到字典时回退成代码本身，
 *       而代码列是 NOT NULL；</li>
 *   <li>{@code status}/{@code creator}/{@code version} **不标**——它们在库里是 NOT NULL。
 *       它们在公开接口里"消失"是序列化行为（{@code @JsonInclude(NON_NULL)} + 服务层
 *       {@code stripInternal} 置 null），属于"键可能不存在"，与"值可能为 null"是两回事。</li>
 *   <li>{@code translations} **不标**——它恒为对象（无翻译时 {@code {}}，不是 null）；
 *       其**值** {@link ProductTranslationResponse} 的可空性各自标注。公开读接口只保留
 *       {@code reviewStatus='reviewed'} 的行（{@code ProductController.stripUnreviewedTranslations}），
 *       管理端保留全部（草稿要能编辑/校对）。</li>
 * </ul>
 *
 * <p>名称/描述**不再**是本类的扁平字段：它们已迁到 {@code product_translations}（一行一语言），
 * 由服务层批量装载后注入 {@code translations}。系列的 {@code seriesName}/{@code seriesNameEn}
 * 也已换成 {@code seriesTranslations}——V9 起 series 的名称同样在 {@code series_translations} 里。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class ProductResponse {

    private Long id;
    private String companyCode;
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
     * V9 起 slug 是 series 的 NOT NULL 唯一键，故恒非空。
     */
    private String seriesSlug;
    /**
     * 系列名称/描述的多语言译文（反规范化，避免详情页为取系列名再发一次 `/api/series`）。
     * 键为语言码，值为该语言的 {@link SeriesTranslationResponse}；只含**真实存在**的语言行
     * （未翻译的语言不出现键 → 前端走回退链）。恒为对象（无译文时是 {@code {}}，不是 null）。
     *
     * <p>V9 起 {@code series.name}/{@code name_en} 列已删除，故不再有 {@code seriesName}/{@code seriesNameEn}。
     */
    private Map<String, SeriesTranslationResponse> seriesTranslations;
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
     * 公开读接口由 {@code stripInternal} 抹掉——前台不需要它，也没必要暴露编辑次数。
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    private Long version;
    @Schema(nullable = true)
    private String imagePath;
    private List<String> images;
    private LocalDateTime createdAt;
    @Schema(nullable = true)
    private LocalDateTime updatedAt;

    private static final ObjectMapper objectMapper = new ObjectMapper();

    public static ProductResponse fromEntity(Product product) {
        return fromEntity(product, Collections.emptyMap(), Collections.emptyMap(),
                Collections.emptyMap(), Collections.emptyMap());
    }

    public static ProductResponse fromEntity(Product product,
            Map<String, String> materialNameMap,
            Map<String, String> installMethodNameMap,
            Map<String, ProductTranslationResponse> translations,
            Map<String, SeriesTranslationResponse> seriesTranslations) {
        ProductResponse response = new ProductResponse();
        response.setId(product.getId());
        response.setCompanyCode(product.getCompanyCode());
        response.setTranslations(translations == null ? Collections.emptyMap() : translations);
        response.setInstallationMethod(product.getInstallationMethod());
        response.setInstallationMethodName(installMethodNameMap.getOrDefault(
                product.getInstallationMethod(), product.getInstallationMethod()));
        response.setMaterial(product.getMaterial());
        response.setMaterialName(materialNameMap.getOrDefault(
                product.getMaterial(), product.getMaterial()));
        // series 可空（2026 导入无结构系列信息 → series_id=NULL）；缺失时不注入，避免 NPE。
        if (product.getSeries() != null) {
            response.setSeriesId(product.getSeries().getId());
            response.setSeriesSlug(product.getSeries().getSlug());
        }
        response.setSeriesTranslations(seriesTranslations == null ? Collections.emptyMap() : seriesTranslations);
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
