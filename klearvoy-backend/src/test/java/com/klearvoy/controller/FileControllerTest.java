package com.klearvoy.controller;

import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.BatchUploadResponse;
import com.klearvoy.dto.response.FileResponse;
import com.klearvoy.dto.response.PresignedUrlResponse;
import com.klearvoy.service.FileService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;

import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.List;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(FileController.class)
public class FileControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private FileService fileService;

    private FileResponse testFileResponse;
    private PresignedUrlResponse testPresignedUrlResponse;

    @BeforeEach
    void setUp() {
        testFileResponse = new FileResponse();
        testFileResponse.setId(1L);
        testFileResponse.setOriginalName("test-image.jpg");
        testFileResponse.setFileName("abc123.jpg");
        testFileResponse.setFileUrl("https://bucket. oss-cn-guangzhou.aliyuncs.com/images/products/abc123.jpg");
        testFileResponse.setFilePath("images/products/abc123.jpg");
        testFileResponse.setFileType("image/jpeg");
        testFileResponse.setBusinessType("products");
        testFileResponse.setBusinessId("123");
        testFileResponse.setFileSize(1024L);
        testFileResponse.setSuffix("jpg");
        testFileResponse.setUploaderId(1L);
        testFileResponse.setUploaderName("Admin");
        testFileResponse.setCreatedAt(LocalDateTime.now());

        testPresignedUrlResponse = new PresignedUrlResponse(
                "https://bucket. oss-cn-guangzhou.aliyuncs.com?signature=xxx",
                "https://bucket. oss-cn-guangzhou.aliyuncs.com/images/products/abc123.jpg",
                "images/products/abc123.jpg",
                "abc123.jpg",
                3600L
        );
    }

    @Test
    @DisplayName("测试单文件上传接口")
    @WithMockUser
    void testUploadFile() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file",
                "test-image.jpg",
                MediaType.IMAGE_JPEG_VALUE,
                "test image content".getBytes()
        );

        when(fileService.uploadFile(any(), eq("products"), eq("123"), eq(1L), eq("Admin")))
                .thenReturn(testFileResponse);

        mockMvc.perform(multipart("/api/files/upload")
                        .file(file)
                        .param("businessType", "products")
                        .param("businessId", "123")
                        .param("uploaderId", "1")
                        .param("uploaderName", "Admin")
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.message").value("文件上传成功"))
                .andExpect(jsonPath("$.data.id").value(1))
                .andExpect(jsonPath("$.data.originalName").value("test-image.jpg"))
                .andExpect(jsonPath("$.data.fileUrl").exists());
    }

    @Test
    @DisplayName("测试批量文件上传接口")
    @WithMockUser
    void testBatchUpload() throws Exception {
        MockMultipartFile file1 = new MockMultipartFile(
                "files",
                "test1.jpg",
                MediaType.IMAGE_JPEG_VALUE,
                "test image 1".getBytes()
        );

        MockMultipartFile file2 = new MockMultipartFile(
                "files",
                "test2.jpg",
                MediaType.IMAGE_JPEG_VALUE,
                "test image 2".getBytes()
        );

        BatchUploadResponse batchResponse = new BatchUploadResponse(
                2,
                0,
                Arrays.asList(testFileResponse, testFileResponse),
                Arrays.asList()
        );

        when(fileService.batchUpload(anyList(), eq("products"), eq("123"), eq(1L), eq("Admin")))
                .thenReturn(batchResponse);

        mockMvc.perform(multipart("/api/files/batch-upload")
                        .file(file1)
                        .file(file2)
                        .param("businessType", "products")
                        .param("businessId", "123")
                        .param("uploaderId", "1")
                        .param("uploaderName", "Admin")
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.message").value("批量上传完成"))
                .andExpect(jsonPath("$.data.successCount").value(2))
                .andExpect(jsonPath("$.data.failCount").value(0));
    }

    @Test
    @DisplayName("测试获取预签名URL接口")
    @WithMockUser
    void testGetPresignedUrl() throws Exception {
        when(fileService.getPresignedUrl("products", "test.jpg"))
                .thenReturn(testPresignedUrlResponse);

        mockMvc.perform(get("/api/files/presigned-url")
                        .param("businessType", "products")
                        .param("fileName", "test.jpg"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.message").value("获取预签名URL成功"))
                .andExpect(jsonPath("$.data.uploadUrl").exists())
                .andExpect(jsonPath("$.data.fileUrl").exists())
                .andExpect(jsonPath("$.data.expirationSeconds").value(3600));
    }

    @Test
    @DisplayName("测试确认文件上传接口")
    @WithMockUser
    void testConfirmFileUpload() throws Exception {
        when(fileService.confirmFileUpload(
                anyString(), anyString(), anyString(), anyString(), any(), any(), any(), anyLong()))
                .thenReturn(testFileResponse);

        mockMvc.perform(post("/api/files/confirm")
                        .param("fileUrl", "https://bucket. oss-cn-guangzhou.aliyuncs.com/images/products/abc123.jpg")
                        .param("filePath", "images/products/abc123.jpg")
                        .param("originalName", "test.jpg")
                        .param("businessType", "products")
                        .param("businessId", "123")
                        .param("uploaderId", "1")
                        .param("uploaderName", "Admin")
                        .param("fileSize", "1024")
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.message").value("文件确认成功"));
    }

    @Test
    @DisplayName("测试获取文件列表接口（按业务类型）")
    @WithMockUser
    void testGetFilesByBusinessType() throws Exception {
        List<FileResponse> files = Arrays.asList(testFileResponse);
        when(fileService.getFilesByBusinessType("products")).thenReturn(files);

        mockMvc.perform(get("/api/files")
                        .param("businessType", "products"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.message").value("查询成功"))
                .andExpect(jsonPath("$.data").isArray())
                .andExpect(jsonPath("$.data[0].id").value(1))
                .andExpect(jsonPath("$.data[0].businessType").value("products"));
    }

    @Test
    @DisplayName("测试获取文件列表接口（按业务类型和业务ID）")
    @WithMockUser
    void testGetFilesByBusinessTypeAndId() throws Exception {
        List<FileResponse> files = Arrays.asList(testFileResponse);
        when(fileService.getFilesByBusinessTypeAndId("products", "123")).thenReturn(files);

        mockMvc.perform(get("/api/files")
                        .param("businessType", "products")
                        .param("businessId", "123"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.data[0].businessId").value("123"));
    }

    @Test
    @DisplayName("测试根据ID获取单个文件接口")
    @WithMockUser
    void testGetFileById() throws Exception {
        when(fileService.getFileById(1L)).thenReturn(testFileResponse);

        mockMvc.perform(get("/api/files/1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.message").value("查询成功"))
                .andExpect(jsonPath("$.data.id").value(1))
                .andExpect(jsonPath("$.data.originalName").value("test-image.jpg"));
    }

    @Test
    @DisplayName("测试删除文件接口")
    @WithMockUser
    void testDeleteFile() throws Exception {
        mockMvc.perform(delete("/api/files/1")
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.message").value("文件删除成功"));
    }
}
