package com.klearvoy.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 新闻创建/更新请求。
 *
 * <p>OP-15：后台表单拦住了「标题必填」，但 API 层此前零校验——绕过表单直接调接口可落一条
 * 空标题记录，前台卡片与弹窗标题渲染为空（可访问名退化成 {@code Read article: }）。
 * 与 OP-44 的加固口径一致：必填项 + 长度上限，超长内容不再直接进 TEXT 列。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class NewsRequest {

    @NotBlank(message = "标题不能为空")
    @Size(max = 200, message = "标题不能超过 200 字")
    private String title;

    @Size(max = 200, message = "英文标题不能超过 200 字")
    private String titleEn;

    @Size(max = 500, message = "摘要不能超过 500 字")
    private String summary;

    @Size(max = 500, message = "英文摘要不能超过 500 字")
    private String summaryEn;

    private String content;

    private String contentEn;

    @Size(max = 50, message = "分类不能超过 50 字")
    private String category;

    @Size(max = 500, message = "图片地址不能超过 500 字")
    private String image;

    @Size(max = 20, message = "状态不能超过 20 字")
    private String status;

    private Boolean featured;

    private Integer sortOrder;

    /**
     * 乐观锁版本号（OP-49 遗留）：更新时必填，值为读取该条新闻时响应里的 {@code version}。
     * 创建时留空。缺失或不一致都会被拒绝——可选的话，"忘了传"就静默退化成"没有并发保护"。
     */
    private Long version;
}
