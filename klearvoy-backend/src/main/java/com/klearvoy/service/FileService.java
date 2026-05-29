
package com.klearvoy.service;

import com.klearvoy.dto.response.BatchUploadResponse;
import com.klearvoy.dto.response.FileResponse;
import com.klearvoy.dto.response.PresignedUrlResponse;
import com.klearvoy.entity.File;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.FileRepository;
import com.klearvoy.util.AliOssUtil;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class FileService {

    private final FileRepository fileRepository;
    private final AliOssUtil aliOssUtil;

    private static final Set&lt;String&gt; ALLOWED_IMAGE_TYPES = Set.of("jpg", "jpeg", "png", "gif", "webp");
    private static final Set&lt;String&gt; ALLOWED_VIDEO_TYPES = Set.of("mp4", "avi", "mov", "wmv", "flv");
    private static final Set&lt;String&gt; ALLOWED_DOC_TYPES = Set.of("pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt");
    private static final long MAX_IMAGE_SIZE = 10 * 1024 * 1024; // 10MB
    private static final long MAX_VIDEO_SIZE = 500 * 1024 * 1024; // 500MB
    private static final long MAX_DOC_SIZE = 50 * 1024 * 1024; // 50MB

    @Transactional
    public FileResponse uploadFile(MultipartFile file, String businessType, String businessId, Long uploaderId, String uploaderName) {
        validateFile(file, businessType);

        String originalName = file.getOriginalFilename();
        String suffix = getFileSuffix(originalName);
        String fileName = aliOssUtil.generateFileName(originalName);
        String filePath = aliOssUtil.getBasePath(businessType) + fileName;

        try {
            String fileUrl = aliOssUtil.upload(file, businessType);

            File fileEntity = new File();
            fileEntity.setOriginalName(originalName);
            fileEntity.setFileName(fileName);
            fileEntity.setFileUrl(fileUrl);
            fileEntity.setFilePath(filePath);
            fileEntity.setFileType(file.getContentType());
            fileEntity.setBusinessType(businessType);
            fileEntity.setBusinessId(businessId);
            fileEntity.setFileSize(file.getSize());
            fileEntity.setSuffix(suffix);
            fileEntity.setUploaderId(uploaderId);
            fileEntity.setUploaderName(uploaderName);

            File savedFile = fileRepository.save(fileEntity);
            return FileResponse.fromEntity(savedFile);
        } catch (Exception e) {
            throw new BusinessException("文件上传失败: " + e.getMessage());
        }
    }

    @Transactional
    public BatchUploadResponse batchUpload(List&lt;MultipartFile&gt; files, String businessType, String businessId, Long uploaderId, String uploaderName) {
        List&lt;FileResponse&gt; successFiles = new ArrayList&lt;&gt;();
        List&lt;String&gt; failFiles = new ArrayList&lt;&gt;();

        for (MultipartFile file : files) {
            try {
                FileResponse response = uploadFile(file, businessType, businessId, uploaderId, uploaderName);
                successFiles.add(response);
            } catch (Exception e) {
                failFiles.add(file.getOriginalFilename() + ": " + e.getMessage());
            }
        }

        return new BatchUploadResponse(successFiles.size(), failFiles.size(), successFiles, failFiles);
    }

    public PresignedUrlResponse getPresignedUrl(String businessType, String fileName) {
        long expirationSeconds = 3600; // 默认1小时
        Map&lt;String, String&gt; result = aliOssUtil.generatePresignedUrl(businessType, fileName, expirationSeconds);

        return new PresignedUrlResponse(
                result.get("uploadUrl"),
                result.get("fileUrl"),
                result.get("filePath"),
                result.get("fileName"),
                Long.parseLong(result.get("expirationSeconds"))
        );
    }

    @Transactional
    public FileResponse confirmFileUpload(String fileUrl, String filePath, String originalName, String businessType, String businessId, Long uploaderId, String uploaderName, Long fileSize) {
        String suffix = getFileSuffix(originalName);
        String fileName = filePath.substring(filePath.lastIndexOf("/") + 1);

        File fileEntity = new File();
        fileEntity.setOriginalName(originalName);
        fileEntity.setFileName(fileName);
        fileEntity.setFileUrl(fileUrl);
        fileEntity.setFilePath(filePath);
        fileEntity.setFileType(getContentType(originalName));
        fileEntity.setBusinessType(businessType);
        fileEntity.setBusinessId(businessId);
        fileEntity.setFileSize(fileSize);
        fileEntity.setSuffix(suffix);
        fileEntity.setUploaderId(uploaderId);
        fileEntity.setUploaderName(uploaderName);

        File savedFile = fileRepository.save(fileEntity);
        return FileResponse.fromEntity(savedFile);
    }

    public List&lt;FileResponse&gt; getFilesByBusinessType(String businessType) {
        return fileRepository.findByBusinessType(businessType).stream()
                .map(FileResponse::fromEntity)
                .collect(Collectors.toList());
    }

    public List&lt;FileResponse&gt; getFilesByBusinessTypeAndId(String businessType, String businessId) {
        return fileRepository.findByBusinessTypeAndBusinessId(businessType, businessId).stream()
                .map(FileResponse::fromEntity)
                .collect(Collectors.toList());
    }

    public FileResponse getFileById(Long id) {
        File file = fileRepository.findById(id)
                .orElseThrow(() -&gt; new ResourceNotFoundException("文件", id));
        return FileResponse.fromEntity(file);
    }

    @Transactional
    public void deleteFile(Long id) {
        File file = fileRepository.findById(id)
                .orElseThrow(() -&gt; new ResourceNotFoundException("文件", id));

        try {
            aliOssUtil.delete(file.getFilePath());
            fileRepository.deleteById(id);
        } catch (Exception e) {
            throw new BusinessException("文件删除失败: " + e.getMessage());
        }
    }

    private void validateFile(MultipartFile file, String businessType) {
        if (file == null || file.isEmpty()) {
            throw new BusinessException("文件不能为空");
        }

        String originalName = file.getOriginalFilename();
        if (originalName == null || originalName.trim().isEmpty()) {
            throw new BusinessException("文件名不能为空");
        }

        String suffix = getFileSuffix(originalName).toLowerCase();

        Set&lt;String&gt; allowedTypes;
        long maxSize;

        switch (businessType) {
            case "avatar":
            case "products":
                allowedTypes = ALLOWED_IMAGE_TYPES;
                maxSize = MAX_IMAGE_SIZE;
                break;
            case "videos":
                allowedTypes = ALLOWED_VIDEO_TYPES;
                maxSize = MAX_VIDEO_SIZE;
                break;
            case "document":
                allowedTypes = ALLOWED_DOC_TYPES;
                maxSize = MAX_DOC_SIZE;
                break;
            default:
                Set&lt;String&gt; allTypes = new HashSet&lt;&gt;();
                allTypes.addAll(ALLOWED_IMAGE_TYPES);
                allTypes.addAll(ALLOWED_VIDEO_TYPES);
                allTypes.addAll(ALLOWED_DOC_TYPES);
                allowedTypes = allTypes;
                maxSize = MAX_IMAGE_SIZE;
        }

        if (!allowedTypes.contains(suffix)) {
            throw new BusinessException("不支持的文件类型: " + suffix + "，支持类型: " + String.join(", ", allowedTypes));
        }

        if (file.getSize() &gt; maxSize) {
            throw new BusinessException("文件大小超过限制: " + file.getSize() / 1024 / 1024 + "MB，最大允许: " + maxSize / 1024 / 1024 + "MB");
        }
    }

    private String getFileSuffix(String fileName) {
        if (fileName == null || !fileName.contains(".")) {
            return "";
        }
        return fileName.substring(fileName.lastIndexOf(".") + 1).toLowerCase();
    }

    private String getContentType(String fileName) {
        String suffix = getFileSuffix(fileName);
        Map&lt;String, String&gt; contentTypes = new HashMap&lt;&gt;();
        contentTypes.put("jpg", "image/jpeg");
        contentTypes.put("jpeg", "image/jpeg");
        contentTypes.put("png", "image/png");
        contentTypes.put("gif", "image/gif");
        contentTypes.put("webp", "image/webp");
        contentTypes.put("mp4", "video/mp4");
        contentTypes.put("avi", "video/x-msvideo");
        contentTypes.put("mov", "video/quicktime");
        contentTypes.put("wmv", "video/x-ms-wmv");
        contentTypes.put("flv", "video/x-flv");
        contentTypes.put("pdf", "application/pdf");
        contentTypes.put("doc", "application/msword");
        contentTypes.put("docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
        contentTypes.put("xls", "application/vnd.ms-excel");
        contentTypes.put("xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        contentTypes.put("ppt", "application/vnd.ms-powerpoint");
        contentTypes.put("pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation");
        contentTypes.put("txt", "text/plain");

        return contentTypes.getOrDefault(suffix, "application/octet-stream");
    }
}
