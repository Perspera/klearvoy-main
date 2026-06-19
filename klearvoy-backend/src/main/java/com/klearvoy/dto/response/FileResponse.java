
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
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    public static FileResponse fromEntity(FileRecord file) {
        FileResponse response = new FileResponse();
        response.setId(file.getId());
        response.setOriginalName(file.getOriginalName());
        response.setFileName(file.getFileName());
        response.setFileUrl(file.getFileUrl());
        response.setFilePath(file.getFilePath());
        response.setFileType(file.getFileType());
        response.setBusinessType(file.getBusinessType());
        response.setBusinessId(file.getBusinessId());
        response.setFileSize(file.getFileSize());
        response.setSuffix(file.getSuffix());
        response.setUploaderId(file.getUploaderId());
        response.setUploaderName(file.getUploaderName());
        response.setCreatedAt(file.getCreatedAt());
        response.setUpdatedAt(file.getUpdatedAt());
        return response;
    }
}
