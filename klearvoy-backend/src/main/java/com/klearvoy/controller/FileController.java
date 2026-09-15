package com.klearvoy.controller;

import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.BatchUploadResponse;
import com.klearvoy.dto.response.DownloadUrlResponse;
import com.klearvoy.dto.response.FileResponse;
import com.klearvoy.dto.response.PresignedUrlResponse;
import com.klearvoy.service.FileService;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;

@RestController
@RequestMapping("/api/files")
@RequiredArgsConstructor
public class FileController {

    private final FileService fileService;

    @PostMapping("/upload")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<FileResponse>> uploadFile(
            @RequestParam("file") MultipartFile file,
            @RequestParam("businessType") String businessType,
            @RequestParam(value = "businessId", required = false) String businessId,
            @RequestParam(value = "uploaderId", required = false) Long uploaderId,
            @RequestParam(value = "uploaderName", required = false) String uploaderName,
            @RequestParam(value = "sensitive", defaultValue = "false") boolean sensitive) {
        FileResponse response = fileService.uploadFile(file, businessType, businessId, uploaderId, uploaderName, sensitive);
        return ResponseEntity.ok(ApiResponse.success("文件上传成功", response));
    }

    @PostMapping("/batch-upload")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<BatchUploadResponse>> batchUpload(
            @RequestParam("files") List<MultipartFile> files,
            @RequestParam("businessType") String businessType,
            @RequestParam(value = "businessId", required = false) String businessId,
            @RequestParam(value = "uploaderId", required = false) Long uploaderId,
            @RequestParam(value = "uploaderName", required = false) String uploaderName,
            @RequestParam(value = "sensitive", defaultValue = "false") boolean sensitive) {
        BatchUploadResponse response = fileService.batchUpload(files, businessType, businessId, uploaderId, uploaderName, sensitive);
        return ResponseEntity.ok(ApiResponse.success("批量上传完成", response));
    }

    // OP-31：这两个直传端点此前仅需登录（落入 anyRequest().authenticated()），任何已审核 USER
    // 都可为任意 businessType（含 products 管理目录）生成 OSS 直传 URL。前端确认零调用方
    // （后台上传走 multipart /upload，见 lib/api.ts 死定义已删），故收紧为 ADMIN。
    @GetMapping("/presigned-url")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<PresignedUrlResponse>> getPresignedUrl(
            @RequestParam("businessType") String businessType,
            @RequestParam("fileName") String fileName) {
        PresignedUrlResponse response = fileService.getPresignedUrl(businessType, fileName);
        return ResponseEntity.ok(ApiResponse.success("获取预签名URL成功", response));
    }

    @PostMapping("/confirm")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<FileResponse>> confirmFileUpload(
            @RequestParam("fileUrl") String fileUrl,
            @RequestParam("filePath") String filePath,
            @RequestParam("originalName") String originalName,
            @RequestParam("businessType") String businessType,
            @RequestParam(value = "businessId", required = false) String businessId,
            @RequestParam(value = "uploaderId", required = false) Long uploaderId,
            @RequestParam(value = "uploaderName", required = false) String uploaderName,
            @RequestParam("fileSize") Long fileSize,
            @RequestParam(value = "sensitive", defaultValue = "false") boolean sensitive) {
        FileResponse response = fileService.confirmFileUpload(fileUrl, filePath, originalName, businessType, businessId, uploaderId, uploaderName, fileSize, sensitive);
        return ResponseEntity.ok(ApiResponse.success("文件确认成功", response));
    }

    /**
     * 取文件下载链接。
     *
     * <p>敏感文档（含密钥/凭据）存私有 bucket，没有可直接访问的公开地址——这里是它唯一的
     * 读取入口，因此必须是 ADMIN。返回的是**限时**预签名 URL（10 分钟），过期即失效。
     */
    @GetMapping("/{id}/download-url")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<DownloadUrlResponse>> getDownloadUrl(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.success("获取下载链接成功", fileService.getDownloadUrl(id)));
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<FileResponse>>> getFilesByBusinessType(
            @RequestParam("businessType") String businessType,
            @RequestParam(value = "businessId", required = false) String businessId) {
        List<FileResponse> response;
        if (businessId != null && !businessId.isEmpty()) {
            response = fileService.getFilesByBusinessTypeAndId(businessType, businessId);
        } else {
            response = fileService.getFilesByBusinessType(businessType);
        }
        return ResponseEntity.ok(ApiResponse.success("查询成功", response));
    }

    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<FileResponse>> getFileById(@PathVariable Long id) {
        FileResponse response = fileService.getFileById(id);
        return ResponseEntity.ok(ApiResponse.success("查询成功", response));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Void>> deleteFile(@PathVariable Long id) {
        fileService.deleteFile(id);
        return ResponseEntity.ok(ApiResponse.success("文件删除成功", null));
    }

    /**
     * 管理端 - 所有文件列表（分页+搜索）
     */
    @GetMapping("/admin/list")
    public ResponseEntity<ApiResponse<Page<FileResponse>>> listAllFiles(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String type) {
        return ResponseEntity.ok(ApiResponse.success("查询成功",
                fileService.listAllFiles(page, size, search, type)));
    }
}
