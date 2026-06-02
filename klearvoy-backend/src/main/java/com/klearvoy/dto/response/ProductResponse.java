
package com.klearvoy.dto.response;

import com.klearvoy.entity.Product;
import com.klearvoy.entity.ProductImage;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.util.List;
import java.util.stream.Collectors;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class ProductResponse {
    
    private Long id;
    private String companyCode;
    private String nameCn;
    private String nameEn;
    private String installationMethod;
    private String material;
    private Long seriesId;
    private String seriesName;
    private String subtype;
    private String status;
    private String creator;
    private String remark;
    private String imagePath;
    private List<String> images;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    public static ProductResponse fromEntity(Product product) {
        ProductResponse response = new ProductResponse();
        response.setId(product.getId());
        response.setCompanyCode(product.getCompanyCode());
        response.setNameCn(product.getNameCn());
        response.setNameEn(product.getNameEn());
        response.setInstallationMethod(product.getInstallationMethod());
        response.setMaterial(product.getMaterial());
        response.setSeriesId(product.getSeries().getId());
        response.setSeriesName(product.getSeries().getName());
        response.setSubtype(product.getSubtype());
        response.setStatus(product.getStatus());
        response.setCreator(product.getCreator());
        response.setRemark(product.getRemark());
        response.setImagePath(product.getImagePath());
        // 提取多图URL列表
        if (product.getImages() != null && !product.getImages().isEmpty()) {
            response.setImages(product.getImages().stream()
                    .map(ProductImage::getImagePath)
                    .collect(Collectors.toList()));
        }
        response.setCreatedAt(product.getCreatedAt());
        response.setUpdatedAt(product.getUpdatedAt());
        return response;
    }
}
