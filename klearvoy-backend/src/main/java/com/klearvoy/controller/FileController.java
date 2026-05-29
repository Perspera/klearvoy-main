
package com.klearvoy.controller;

import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.BatchUploadResponse;
import com.klearvoy.dto.response.FileResponse;
import com.klearvoy.dto.response.PresignedUrlResponse;
import com.klearvoy.service.FileService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;

@RestController
@RequestMapping("/api/files")
@RequiredArgsConstructor
public class FileController {

    private final FileService fileService;

    @PostMapping("/upload")
    public ResponseEntity&lt;ApiResponse&lt;FileResponse&gt;&gt; uploadFile(
            @RequestParam("file") MultipartFile file,
            @RequestParam("businessType") String businessType,
            @RequestParam(value = "businessId", required = false) String businessId,
            @RequestParam(value = "uploaderId", required = false) Long uploaderId,
            @RequestParam(value = "uploaderName", required = false) String uploaderName) {
        FileResponse response = fileService.uploadFile(file, businessType, businessId, uploaderId, uploaderName);
        return ResponseEntity.ok(ApiResponse.success("文件上传成功", response));
    }

    @PostMapping("/batch-upload")
    public ResponseEntity&lt;ApiResponse&lt;BatchUploadResponse&gt;&gt; batchUpload(
            @RequestParam("files") List&lt;MultipartFile&gt; files,
            @RequestParam("businessType") String businessType,
            @RequestParam(value = "businessId", required = false) String businessId,
            @RequestParam(value = "uploaderId", required = false) Long uploaderId,
            @RequestParam(value = "uploaderName", required = false) String uploaderName) {
        BatchUploadResponse response = fileService.batchUpload(files, businessType, businessId, uploaderId, uploaderName);
        return ResponseEntity.ok(ApiResponse.success("批量上传完成", response));
    }

    @GetMapping("/presigned-url")
    public ResponseEntity&lt;ApiResponse&lt;PresignedUrlResponse&gt;&gt; getPresignedUrl(
            @RequestParam("businessType") String businessType,
            @RequestParam("fileName") String fileName) {
        PresignedUrlResponse response = fileService.getPresignedUrl(businessType, fileName);
        return ResponseEntity.ok(ApiResponse.success("获取预签名URL成功", response));
    }

    @PostMapping("/confirm")
    public ResponseEntity&lt;ApiResponse&lt;FileResponse&gt;&gt; confirmFileUpload(
            @RequestParam("fileUrl") String fileUrl,
            @RequestParam("filePath") String filePath,
            @RequestParam("originalName") String originalName,
            @RequestParam("businessType") String businessType,
            @RequestParam(value = "businessId", required = false) String businessId,
            @RequestParam(value = "uploaderId", required = false) Long uploaderId,
            @RequestParam(value = "uploaderName", required = false) String uploaderName,
            @RequestParam("fileSize") Long fileSize) {
        FileResponse response = fileService.confirmFileUpload(fileUrl, filePath, originalName, businessType, businessId, uploaderId, uploaderName, fileSize);
        return ResponseEntity.ok(ApiResponse.success("文件确认成功", response));
    }

    @GetMapping
    public ResponseEntity&lt;ApiResponse&lt;List&lt;FileResponse&gt;&gt;&gt; getFilesByBusinessType(
            @RequestParam("businessType") String businessType,
            @RequestParam(value = "businessId", required = false) String businessId) {
        List&lt;FileResponse&gt; response;
        if (businessId != null &amp;&amp; !businessId.isEmpty()) {
            response = fileService.getFilesByBusinessTypeAndId(businessType, businessId);
        } else {
            response = fileService.getFilesByBusinessType(businessType);
        }
        return ResponseEntity.ok(ApiResponse.success("查询成功", response));
    }

    @GetMapping("/{id}")
    public ResponseEntity&lt;ApiResponse&lt;FileResponse&gt;&gt; getFileById(@PathVariable Long id) {
        FileResponse response = fileService.getFileById(id);
        return ResponseEntity.ok(ApiResponse.success("查询成功", response));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity&lt;ApiResponse&lt;Void&gt;&gt; deleteFile(@PathVariable Long id) {
        fileService.deleteFile(id);
        return ResponseEntity.ok(ApiResponse.success("文件删除成功", null));
    }
}
