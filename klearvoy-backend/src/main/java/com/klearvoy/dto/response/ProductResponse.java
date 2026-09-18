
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
 * <p>三个容易标错的地方：
 * <ul>
 *   <li>{@code images} **不标**——{@code parseImagePaths} 对 null/空串返回
 *       {@code Collections.emptyList()}，所以它恒为数组、不会是 null（空数组与 null 是两件事）；</li>
 *   <li>{@code installationMethodName}/{@code materialName} **不标**——取不到字典时回退成代码本身，
 *       而代码列是 NOT NULL；</li>
 *   <li>{@code status}/{@code creator}/{@code version} **不标**——它们在库里是 NOT NULL。
 *       它们在公开接口里"消失"是序列化行为（{@code @JsonInclude(NON_NULL)} + 服务层
 *       {@code stripInternal} 置 null），属于"键可能不存在"，与"值可能为 null"是两回事。</li>
 * </ul>
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class ProductResponse {
    
    private Long id;
    private String companyCode;
    private String nameCn;
    private String nameEn;
    private String installationMethod;
    private String installationMethodName;
    private String material;
    private String materialName;
    private Long seriesId;
    private String seriesName;
    /**
     * 系列的英文名与 URL 标识。前台"按 slug 过滤、按语言显示名称"需要它们，
     * 放在产品响应里可以省掉一次 `GET /api/series` 的额外往返。
     * 两者都可能为 null（旧数据未补），前台回退：显示用 name，过滤按旧的中文名匹配。
     */
    @Schema(nullable = true)
    private String seriesNameEn;
    @Schema(nullable = true)
    private String seriesSlug;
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
        return fromEntity(product, Collections.emptyMap(), Collections.emptyMap());
    }

    public static ProductResponse fromEntity(Product product,
            Map<String, String> materialNameMap,
            Map<String, String> installMethodNameMap) {
        ProductResponse response = new ProductResponse();
        response.setId(product.getId());
        response.setCompanyCode(product.getCompanyCode());
        response.setNameCn(product.getNameCn());
        response.setNameEn(product.getNameEn());
        response.setInstallationMethod(product.getInstallationMethod());
        response.setInstallationMethodName(installMethodNameMap.getOrDefault(
                product.getInstallationMethod(), product.getInstallationMethod()));
        response.setMaterial(product.getMaterial());
        response.setMaterialName(materialNameMap.getOrDefault(
                product.getMaterial(), product.getMaterial()));
        response.setSeriesId(product.getSeries().getId());
        response.setSeriesName(product.getSeries().getName());
        response.setSeriesNameEn(product.getSeries().getNameEn());
        response.setSeriesSlug(product.getSeries().getSlug());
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
