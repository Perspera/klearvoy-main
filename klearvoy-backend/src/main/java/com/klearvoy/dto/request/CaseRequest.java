package com.klearvoy.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 案例创建/更新请求。
 *
 * <p>OP-15：与新闻同一缺口——后台表单必填中文标题，API 层未强制。标题为空的案例会让
 * 卡片标题与弹窗标题渲染为空，可访问名退化成 {@code View case: }。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class CaseRequest {

    @NotBlank(message = "标题不能为空")
    @Size(max = 200, message = "标题不能超过 200 字")
    private String title;

    @Size(max = 200, message = "英文标题不能超过 200 字")
    private String titleEn;

    @Size(max = 2000, message = "描述不能超过 2000 字")
    private String description;

    @Size(max = 2000, message = "英文描述不能超过 2000 字")
    private String descriptionEn;

    @Size(max = 50, message = "行业不能超过 50 字")
    private String sector;

    @Size(max = 500, message = "图片地址不能超过 500 字")
    private String image;

    @Size(max = 20, message = "状态不能超过 20 字")
    private String status;

    private Integer sortOrder;

    /**
     * 乐观锁版本号（OP-49 遗留）：更新时必填，值为读取该案例时响应里的 {@code version}。
     * 创建时留空。缺失或不一致都会被拒绝——可选的话，"忘了传"就静默退化成"没有并发保护"。
     */
    private Long version;
}
