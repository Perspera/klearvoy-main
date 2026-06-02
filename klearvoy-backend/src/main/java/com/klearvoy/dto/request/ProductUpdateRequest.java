
package com.klearvoy.dto.request;

import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class ProductUpdateRequest {
    
    @Size(max = 200, message = "产品中文名长度不能超过200")
    private String nameCn;
    
    @Size(max = 200, message = "产品英文名长度不能超过200")
    private String nameEn;
    
    @Size(max = 50, message = "安装方式长度不能超过50")
    private String installationMethod;
    
    @Size(max = 50, message = "材质长度不能超过50")
    private String material;
    
    private Long seriesId;
    
    @Size(max = 50, message = "子类型长度不能超过50")
    private String subtype;
    
    @Size(max = 20, message = "状态长度不能超过20")
    private String status;
    
    @Size(max = 50, message = "创建人长度不能超过50")
    private String creator;
    
    private String remark;
    
    @Size(max = 500, message = "图片路径长度不能超过500")
    private String imagePath;

    private List<String> imagePaths;

    public List<String> getImagePaths() {
        if ((imagePaths == null || imagePaths.isEmpty()) && imagePath != null && !imagePath.isEmpty()) {
            return java.util.Collections.singletonList(imagePath);
        }
        return imagePaths != null ? imagePaths : java.util.Collections.emptyList();
    }
}
