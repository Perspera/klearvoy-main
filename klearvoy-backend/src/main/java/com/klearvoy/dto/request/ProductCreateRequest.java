
package com.klearvoy.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class ProductCreateRequest {
    
    @NotBlank(message = "公司编码不能为空")
    @Size(max = 50, message = "公司编码长度不能超过50")
    private String companyCode;
    
    @NotBlank(message = "产品中文名不能为空")
    @Size(max = 200, message = "产品中文名长度不能超过200")
    private String nameCn;
    
    @NotBlank(message = "产品英文名不能为空")
    @Size(max = 200, message = "产品英文名长度不能超过200")
    private String nameEn;
    
    @NotBlank(message = "安装方式不能为空")
    @Size(max = 50, message = "安装方式长度不能超过50")
    private String installationMethod;
    
    @NotBlank(message = "材质不能为空")
    @Size(max = 50, message = "材质长度不能超过50")
    private String material;
    
    @NotNull(message = "系列ID不能为空")
    private Long seriesId;
    
    @Size(max = 50, message = "子类型长度不能超过50")
    private String subtype;
    
    @Size(max = 20, message = "状态长度不能超过20")
    private String status = "正常";
    
    @NotBlank(message = "创建人不能为空")
    @Size(max = 50, message = "创建人长度不能超过50")
    private String creator;
    
    private String remark;
    
    @Size(max = 500, message = "图片路径长度不能超过500")
    private String imagePath;

    private List<String> imagePaths;

    public List<String> getImagePaths() {
        // 兼容旧前端只传 imagePath
        if ((imagePaths == null || imagePaths.isEmpty()) && imagePath != null && !imagePath.isEmpty()) {
            return java.util.Collections.singletonList(imagePath);
        }
        return imagePaths != null ? imagePaths : java.util.Collections.emptyList();
    }
}
