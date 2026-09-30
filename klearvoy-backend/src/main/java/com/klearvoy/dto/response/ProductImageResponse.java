package com.klearvoy.dto.response;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.klearvoy.entity.Product;
import com.klearvoy.entity.ProductImage;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * 产品图片条目（{@code ProductResponse.images[]}）。
 *
 * <p>来源是复活后的 {@code product_images} 表（208 张浮动图片抽取落库），本轮为 SPU 级
 * （{@code variantId} 留空）。当某产品在 {@code product_images} 里没有行时（如历史 demo 数据），
 * 服务层用 {@link #legacyFromProduct(Product)} 从遗留的 {@code products.image_path} /
 * {@code image_paths}(JSON) 合成条目，保证旧数据在详情页仍有图可展示。
 *
 * <p><b>可空性只看 DDL</b>：{@code id}/{@code imagePath}/{@code isCover} 是 NOT NULL（不标）；
 * {@code altText}/{@code sortOrder}/{@code variantId} 允许 NULL（标注可空）。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class ProductImageResponse {

    private static final ObjectMapper objectMapper = new ObjectMapper();

    private Long id;

    /** 图片路径（OSS URL）。NOT NULL。 */
    private String imagePath;

    /** 图片替代文本（SEO/无障碍）。可空。 */
    @Schema(nullable = true)
    private String altText;

    /** 是否封面图。NOT NULL。 */
    private Boolean isCover;

    /** 展示顺序。可空（历史列，DDL 允许 NULL）。 */
    @Schema(nullable = true)
    private Integer sortOrder;

    /** 关联变体 id（可空；空 = SPU 级图）。本轮一律为空。 */
    @Schema(nullable = true)
    private Long variantId;

    /** 由 {@code product_images} 行映射。 */
    public static ProductImageResponse fromEntity(ProductImage image) {
        Long variantId = image.getVariant() == null ? null : image.getVariant().getId();
        return new ProductImageResponse(
                image.getId(),
                image.getImagePath(),
                image.getAltText(),
                image.getIsCover(),
                image.getSortOrder(),
                variantId);
    }

    /**
     * 从遗留列合成图片条目（{@code product_images} 无行时的回退）。
     *
     * <p>顺序：先 {@code image_path}（封面），再 {@code image_paths} JSON 里的其余图；去重且保留
     * 首次出现顺序。第一条置 {@code isCover=true}。解析失败不抛异常（遗留 JSON 脏数据不该 500）。
     */
    public static List<ProductImageResponse> legacyFromProduct(Product product) {
        Set<String> paths = new LinkedHashSet<>();
        if (product.getImagePath() != null && !product.getImagePath().isBlank()) {
            paths.add(product.getImagePath().trim());
        }
        String json = product.getImagePaths();
        if (json != null && !json.isBlank()) {
            try {
                for (String path : objectMapper.readValue(json, new TypeReference<List<String>>() {})) {
                    if (path != null && !path.isBlank()) {
                        paths.add(path.trim());
                    }
                }
            } catch (Exception ignored) {
                // 遗留 JSON 脏数据：跳过，交由对账兜底
            }
        }
        List<ProductImageResponse> images = new ArrayList<>();
        int order = 0;
        for (String path : paths) {
            images.add(new ProductImageResponse(null, path, null, order == 0, order, null));
            order++;
        }
        return images;
    }
}
