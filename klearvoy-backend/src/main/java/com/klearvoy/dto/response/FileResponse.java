
package com.klearvoy.dto.response;

import com.klearvoy.entity.FileRecord;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

/**
 * 文件元数据（上传响应 / 文件库列表）。
 *
 * <p>标注依据与 {@link NewsResponse} 相同：**只看数据库约束** —— {@code V1__baseline.sql}
 * 的 {@code files} 建表语句，叠加 {@code V5} 对 {@code file_url} 的
 * {@code MODIFY COLUMN ... NULL}。列允许 NULL 才标 {@code @Schema(nullable = true)}：
 * {@code fileUrl}（V5 放开）、{@code businessId}、{@code suffix}、{@code uploaderId}、
 * {@code uploaderName}、{@code updatedAt}。NOT NULL 的 {@code originalName} /
 * {@code fileName} / {@code filePath} / {@code fileType} / {@code businessType} /
 * {@code fileSize} / {@code createdAt}，以及 V5 新增的 {@code sensitive}
 * （{@code NOT NULL DEFAULT 0}）一律不标。
 *
 * <p>{@code fileUrl} 此前一直靠前端手写 {@code | null} 兜底。它**不是**"契约表达不了"，
 * 而是漏标 —— 判据只有 DDL 一条，V5 既然把它放开了，契约就该如实说。补齐之后前端那处
 * 本地重包一并删掉：同一件事写两遍，两层口径迟早会打架。
 *
 * <p>⚠️ {@code uploaderId} / {@code uploaderName} 是"DDL 允许 NULL、但应用层看起来总会填"
 * 的又一处（上传接口一定从已登录用户取）。**仍然标**，理由同 {@link UserResponse} 的
 * {@code role}：判据只有 DDL，"应用层总会填"是没有测试保证的运行时不变量。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class FileResponse {

    private Long id;
    private String originalName;
    private String fileName;
    /** V5 起允许 NULL：敏感文档存私有桶、不暴露任何公开地址，只能换取限时下载链接。 */
    @Schema(nullable = true)
    private String fileUrl;
    private String filePath;
    private String fileType;
    private String businessType;
    @Schema(nullable = true)
    private String businessId;
    private Long fileSize;
    @Schema(nullable = true)
    private String suffix;
    @Schema(nullable = true)
    private Long uploaderId;
    @Schema(nullable = true)
    private String uploaderName;
    /** 是否敏感（含密钥/凭据的文档）。true 时 {@code fileUrl} 必为 null，需走下载链接端点。 */
    private Boolean sensitive;
    private LocalDateTime createdAt;
    @Schema(nullable = true)
    private LocalDateTime updatedAt;

    public static FileResponse fromEntity(FileRecord file) {
        FileResponse response = new FileResponse();
        response.setId(file.getId());
        response.setOriginalName(file.getOriginalName());
        response.setFileName(file.getFileName());
        // 敏感文件一律不回传 URL：即便库里残留了历史公开地址（标记敏感之前落的库），
        // 也不能从这里漏出去——这是"标记"这件事唯一的兜底价值所在。
        boolean sensitive = Boolean.TRUE.equals(file.getSensitive());
        response.setFileUrl(sensitive ? null : file.getFileUrl());
        response.setFilePath(file.getFilePath());
        response.setFileType(file.getFileType());
        response.setBusinessType(file.getBusinessType());
        response.setBusinessId(file.getBusinessId());
        response.setFileSize(file.getFileSize());
        response.setSuffix(file.getSuffix());
        response.setUploaderId(file.getUploaderId());
        response.setUploaderName(file.getUploaderName());
        response.setSensitive(sensitive);
        response.setCreatedAt(file.getCreatedAt());
        response.setUpdatedAt(file.getUpdatedAt());
        return response;
    }
}
