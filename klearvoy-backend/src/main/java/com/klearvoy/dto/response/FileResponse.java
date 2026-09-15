
package com.klearvoy.dto.response;

import com.klearvoy.entity.FileRecord;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class FileResponse {

    private Long id;
    private String originalName;
    private String fileName;
    private String fileUrl;
    private String filePath;
    private String fileType;
    private String businessType;
    private String businessId;
    private Long fileSize;
    private String suffix;
    private Long uploaderId;
    private String uploaderName;
    /** 是否敏感（含密钥/凭据的文档）。true 时 {@code fileUrl} 必为 null，需走下载链接端点。 */
    private Boolean sensitive;
    private LocalDateTime createdAt;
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
