package com.klearvoy.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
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
     */
    private Map<String, ProductTranslationRequest> translations;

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
