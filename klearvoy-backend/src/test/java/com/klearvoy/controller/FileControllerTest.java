package com.klearvoy.controller;

import com.klearvoy.config.RestAuthErrorHandler;
import com.klearvoy.config.SecurityConfig;
import com.klearvoy.config.WebConfig;
import com.klearvoy.security.IpRateLimiter;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.BatchUploadResponse;
import com.klearvoy.dto.response.DownloadUrlResponse;
import com.klearvoy.dto.response.FileResponse;
import com.klearvoy.dto.response.PresignedUrlResponse;
import com.klearvoy.service.CustomUserDetailsService;
import com.klearvoy.service.FileService;
import com.klearvoy.util.JwtUtils;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;

import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.List;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(FileController.class)
@AutoConfigureMockMvc(addFilters = false)
@Import({SecurityConfig.class, WebConfig.class})
public class FileControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private FileService fileService;

    @MockBean
    private CustomUserDetailsService userDetailsService;

    @MockBean
    private JwtUtils jwtUtils;

    @MockBean
    private RestAuthErrorHandler restAuthErrorHandler;

    @MockBean
    private IpRateLimiter ipRateLimiter;

    private FileResponse testFileResponse;
    private PresignedUrlResponse testPresignedUrlResponse;

    @BeforeEach
    void setUp() {
        testFileResponse = new FileResponse();
        testFileResponse.setId(1L);
        testFileResponse.setOriginalName("test-image.jpg");
        testFileResponse.setFileName("abc123.jpg");
        testFileResponse.setFileUrl("https://bucket.oss-cn-guangzhou.aliyuncs.com/images/products/abc123.jpg");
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
                "https://bucket.oss-cn-guangzhou.aliyuncs.com?signature=xxx",
                "https://bucket.oss-cn-guangzhou.aliyuncs.com/images/products/abc123.jpg",
                "images/products/abc123.jpg",
                "abc123.jpg",
                3600L
        );
    }

    @Test
    @DisplayName("单文件上传")
    @WithMockUser(roles = "ADMIN")
    void testUploadFile() throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", "test-image.jpg", MediaType.IMAGE_JPEG_VALUE, "test".getBytes());
        when(fileService.uploadFile(any(), eq("products"), eq("123"), eq(1L), eq("Admin"), eq(false))).thenReturn(testFileResponse);

        mockMvc.perform(multipart("/api/files/upload").file(file)
                .param("businessType", "products").param("businessId", "123")
                .param("uploaderId", "1").param("uploaderName", "Admin").with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("文件上传成功"))
                .andExpect(jsonPath("$.data.id").value(1));
    }

    @Test
    @DisplayName("批量上传")
    @WithMockUser(roles = "ADMIN")
    void testBatchUpload() throws Exception {
        MockMultipartFile f1 = new MockMultipartFile("files", "a.jpg", MediaType.IMAGE_JPEG_VALUE, "a".getBytes());
        MockMultipartFile f2 = new MockMultipartFile("files", "b.jpg", MediaType.IMAGE_JPEG_VALUE, "b".getBytes());
        BatchUploadResponse br = new BatchUploadResponse(2, 0, Arrays.asList(testFileResponse, testFileResponse), Arrays.asList());
        when(fileService.batchUpload(anyList(), eq("products"), eq("123"), eq(1L), eq("Admin"), eq(false))).thenReturn(br);

        mockMvc.perform(multipart("/api/files/batch-upload").file(f1).file(f2)
                .param("businessType", "products").param("businessId", "123")
                .param("uploaderId", "1").param("uploaderName", "Admin").with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.successCount").value(2));
    }

    @Test
    @DisplayName("预签名 URL——USER 被 403（OP-31 授权矩阵）")
    @WithMockUser
    void testGetPresignedUrl_userRejected() throws Exception {
        mockMvc.perform(get("/api/files/presigned-url").param("businessType", "products").param("fileName", "test.jpg"))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("预签名 URL——ADMIN 放行（OP-31）")
    @WithMockUser(roles = "ADMIN")
    void testGetPresignedUrl() throws Exception {
        when(fileService.getPresignedUrl("products", "test.jpg")).thenReturn(testPresignedUrlResponse);
        mockMvc.perform(get("/api/files/presigned-url").param("businessType", "products").param("fileName", "test.jpg"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.expirationSeconds").value(3600));
    }

    @Test
    @DisplayName("确认文件上传——USER 被 403（OP-31 授权矩阵）")
    @WithMockUser
    void testConfirmFileUpload_userRejected() throws Exception {
        mockMvc.perform(post("/api/files/confirm")
                .param("fileUrl", "https://bucket.oss-cn-guangzhou.aliyuncs.com/x.jpg")
                .param("filePath", "images/products/x.jpg").param("originalName", "test.jpg")
                .param("businessType", "products").param("businessId", "123")
                .param("uploaderId", "1").param("uploaderName", "Admin").param("fileSize", "1024").with(csrf()))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("确认文件上传——ADMIN 放行（OP-31）")
    @WithMockUser(roles = "ADMIN")
    void testConfirmFileUpload() throws Exception {
        when(fileService.confirmFileUpload(anyString(), anyString(), anyString(), anyString(), any(), any(), any(), anyLong(), eq(false)))
                .thenReturn(testFileResponse);
        mockMvc.perform(post("/api/files/confirm")
                .param("fileUrl", "https://bucket.oss-cn-guangzhou.aliyuncs.com/x.jpg")
                .param("filePath", "images/products/x.jpg").param("originalName", "test.jpg")
                .param("businessType", "products").param("businessId", "123")
                .param("uploaderId", "1").param("uploaderName", "Admin").param("fileSize", "1024").with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));
    }

    @Test
    @DisplayName("敏感文档上传：sensitive 参数透传到服务层")
    @WithMockUser(roles = "ADMIN")
    void testUploadFile_sensitiveFlagForwarded() throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", "secrets.pdf", "application/pdf", "%PDF-1.7".getBytes());
        when(fileService.uploadFile(any(), eq("document"), any(), any(), any(), eq(true))).thenReturn(testFileResponse);

        mockMvc.perform(multipart("/api/files/upload").file(file)
                .param("businessType", "document").param("sensitive", "true").with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));

        verify(fileService).uploadFile(any(), eq("document"), any(), any(), any(), eq(true));
    }

    @Test
    @DisplayName("下载链接——USER 被 403（敏感文档唯一的读取入口，必须 ADMIN）")
    @WithMockUser
    void testGetDownloadUrl_userRejected() throws Exception {
        mockMvc.perform(get("/api/files/1/download-url"))
                .andExpect(status().isForbidden());

        verify(fileService, never()).getDownloadUrl(anyLong());
    }

    @Test
    @DisplayName("下载链接——ADMIN 放行，返回限时预签名地址")
    @WithMockUser(roles = "ADMIN")
    void testGetDownloadUrl_adminAllowed() throws Exception {
        when(fileService.getDownloadUrl(1L))
                .thenReturn(new DownloadUrlResponse("https://private.example.com/x?Signature=abc", true, 600L));

        mockMvc.perform(get("/api/files/1/download-url"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.presigned").value(true))
                .andExpect(jsonPath("$.data.expiresInSeconds").value(600));
    }

    @Test
    @DisplayName("按业务类型查文件")
    @WithMockUser
    void testGetFilesByBusinessType() throws Exception {
        when(fileService.getFilesByBusinessType("products")).thenReturn(Arrays.asList(testFileResponse));
        mockMvc.perform(get("/api/files").param("businessType", "products"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data[0].id").value(1));
    }

    @Test
    @DisplayName("按业务类型+ID查文件")
    @WithMockUser
    void testGetFilesByBusinessTypeAndId() throws Exception {
        when(fileService.getFilesByBusinessTypeAndId("products", "123")).thenReturn(Arrays.asList(testFileResponse));
        mockMvc.perform(get("/api/files").param("businessType", "products").param("businessId", "123"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].businessId").value("123"));
    }

    @Test
    @DisplayName("按ID获取文件")
    @WithMockUser
    void testGetFileById() throws Exception {
        when(fileService.getFileById(1L)).thenReturn(testFileResponse);
        mockMvc.perform(get("/api/files/1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value(1));
    }

    @Test
    @DisplayName("删除文件")
    @WithMockUser(roles = "ADMIN")
    void testDeleteFile() throws Exception {
        mockMvc.perform(delete("/api/files/1").with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));
    }
}
