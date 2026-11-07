package com.klearvoy.controller;

import com.klearvoy.config.RestAuthErrorHandler;
import com.klearvoy.config.SecurityConfig;
import com.klearvoy.config.WebConfig;
import com.klearvoy.security.IpRateLimiter;
import com.klearvoy.security.QuotaService;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.BatchUploadResponse;
import com.klearvoy.dto.response.DownloadUrlResponse;
import com.klearvoy.dto.response.FileResponse;
import com.klearvoy.entity.User;
import com.klearvoy.exception.RateLimitException;
import com.klearvoy.service.CustomUserDetailsService;
import com.klearvoy.service.FileService;
import com.klearvoy.util.JwtUtils;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.cache.CacheManager;
import org.springframework.cache.concurrent.ConcurrentMapCacheManager;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockMultipartHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.List;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(FileController.class)
@AutoConfigureMockMvc(addFilters = false)
@Import({SecurityConfig.class, WebConfig.class})
public class FileControllerTest {

    /**
     * 应用类上有 {@code @EnableCaching}。Boot 4 的缓存自动配置要等
     * {@code CacheAspectSupport} 出现才注册 CacheManager，切片里这两步互相等，上下文起不来。
     * 本类不测缓存，给一个内存实现即可。
     */
    @TestConfiguration
    static class SliceCacheConfig {
        @Bean
        CacheManager cacheManager() {
            return new ConcurrentMapCacheManager();
        }
    }

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private FileService fileService;

    @MockitoBean
    private CustomUserDetailsService userDetailsService;

    @MockitoBean
    private JwtUtils jwtUtils;

    @MockitoBean
    private RestAuthErrorHandler restAuthErrorHandler;

    @MockitoBean
    private IpRateLimiter ipRateLimiter;

    /**
     * R-05：{@link FileController} 的新依赖。{@code @WebMvcTest} 只扫 Web 层组件，
     * 普通的 {@code @Component}（{@code QuotaService}）不会进切片上下文，必须显式 mock，
     * 否则控制器构造器缺 bean，整个切片起不来（表现为全部用例 APPLICATION FAILED TO START）。
     *
     * <p>mock 之后默认放行（{@code void} 方法什么都不做），正好让本类继续只测「文件相关的行为」；
     * 配额本身的边界由 {@code QuotaServiceTest} 负责。
     */
    @MockitoBean
    private QuotaService quotaService;

    private FileResponse testFileResponse;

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
    }

    @Test
    @DisplayName("单文件上传：上传者取自认证主体，而非请求参数")
    @WithMockUser(roles = "ADMIN")
    void testUploadFile() throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", "test-image.jpg", MediaType.IMAGE_JPEG_VALUE, "test".getBytes());
        when(fileService.uploadFile(any(), eq("products"), eq("123"), eq(7L), eq("真管理员"), eq(false))).thenReturn(testFileResponse);

        mockMvc.perform(multipart("/api/files/upload").file(file)
                .param("businessType", "products").param("businessId", "123")
                .with(adminPrincipal(7L, "真管理员")).with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("文件上传成功"))
                .andExpect(jsonPath("$.data.id").value(1));

        verify(fileService).uploadFile(any(), eq("products"), eq("123"), eq(7L), eq("真管理员"), eq(false));
    }

    @Test
    @DisplayName("R-05：上传前按调用者 id 检查配额；配额用尽时 FileService 完全不被调用")
    @WithMockUser(roles = "ADMIN")
    void uploadFile_quotaExceeded_neverTouchesFileService() throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", "test-image.jpg", MediaType.IMAGE_JPEG_VALUE, "test".getBytes());
        // 用 7L 作为桩的匹配键，顺带守住「传进配额的是认证主体的 id」——若控制器传了 null
        // 或别人，这里根本不会抛，用例会走到 fileService 并以 200 失败。
        doThrow(new RateLimitException("「upload」配额已用尽（上限 60 次/分钟）", 42L))
                .when(quotaService).checkUploadQuota(7L);

        mockMvc.perform(multipart("/api/files/upload").file(file)
                .param("businessType", "products").param("businessId", "123")
                .with(adminPrincipal(7L, "真管理员")).with(csrf()))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().string("Retry-After", "42"));

        // 顺序守卫：配额是「先判后做」。若哪天有人把 check 挪到 uploadFile 之后，
        // 钱已经花掉了才拒绝，这条会立刻红。
        verify(fileService, never()).uploadFile(any(), any(), any(), any(), any(), anyBoolean());
    }

    @Test
    @DisplayName("单文件上传：请求参数伪造上传者被忽略（留痕不可伪造）")
    @WithMockUser(roles = "ADMIN")
    void testUploadFile_uploaderParamsIgnored() throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", "test-image.jpg", MediaType.IMAGE_JPEG_VALUE, "test".getBytes());
        when(fileService.uploadFile(any(), eq("products"), any(), any(), any(), eq(false))).thenReturn(testFileResponse);

        // 攻击面：上传者身份过去是 @RequestParam，任何 ADMIN 都能写成别人。现在这两个参数
        // 已从端点签名移除，即便客户端仍然发上来也必须被忽略，落到认证主体上。
        mockMvc.perform(multipart("/api/files/upload").file(file)
                .param("businessType", "products")
                .param("uploaderId", "999").param("uploaderName", "被冒名者")
                .with(adminPrincipal(7L, "真管理员")).with(csrf()))
                .andExpect(status().isOk());

        verify(fileService).uploadFile(any(), eq("products"), any(), eq(7L), eq("真管理员"), eq(false));
        verify(fileService, never()).uploadFile(any(), any(), any(), eq(999L), eq("被冒名者"), anyBoolean());
    }

    @Test
    @DisplayName("批量上传")
    @WithMockUser(roles = "ADMIN")
    void testBatchUpload() throws Exception {
        MockMultipartFile f1 = new MockMultipartFile("files", "a.jpg", MediaType.IMAGE_JPEG_VALUE, "a".getBytes());
        MockMultipartFile f2 = new MockMultipartFile("files", "b.jpg", MediaType.IMAGE_JPEG_VALUE, "b".getBytes());
        BatchUploadResponse br = new BatchUploadResponse(2, 0, Arrays.asList(testFileResponse, testFileResponse), Arrays.asList());
        when(fileService.batchUpload(anyList(), eq("products"), eq("123"), eq(7L), eq("真管理员"), eq(false))).thenReturn(br);

        mockMvc.perform(multipart("/api/files/batch-upload").file(f1).file(f2)
                .param("businessType", "products").param("businessId", "123")
                .with(adminPrincipal(7L, "真管理员")).with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.successCount").value(2));

        verify(fileService).batchUpload(anyList(), eq("products"), eq("123"), eq(7L), eq("真管理员"), eq(false));
    }

    @Test
    @DisplayName("批量上传超过单次上限 → 400，配额与 FileService 均不被调用")
    @WithMockUser(roles = "ADMIN")
    void batchUpload_tooManyFiles_rejectedBeforeQuotaAndService() throws Exception {
        MockMultipartHttpServletRequestBuilder request = multipart("/api/files/batch-upload");
        for (int i = 0; i < FileService.MAX_BATCH_FILES + 1; i++) {
            request.file(new MockMultipartFile("files", "a" + i + ".jpg",
                    MediaType.IMAGE_JPEG_VALUE, "a".getBytes()));
        }
        request.param("businessType", "products")
                .with(adminPrincipal(7L, "真管理员"))
                .with(csrf());

        mockMvc.perform(request).andExpect(status().isBadRequest());

        verify(quotaService, never()).checkUploadQuota(anyLong(), anyInt());
        verify(fileService, never()).batchUpload(anyList(), any(), any(), any(), any(), anyBoolean());
    }

    @Test
    @DisplayName("批量上传配额按实际文件数计入（不是按请求计 1）")
    @WithMockUser(roles = "ADMIN")
    void batchUpload_quotaChargedByFileCount() throws Exception {
        MockMultipartFile f1 = new MockMultipartFile("files", "a.jpg", MediaType.IMAGE_JPEG_VALUE, "a".getBytes());
        MockMultipartFile f2 = new MockMultipartFile("files", "b.jpg", MediaType.IMAGE_JPEG_VALUE, "b".getBytes());
        BatchUploadResponse br = new BatchUploadResponse(2, 0, Arrays.asList(testFileResponse, testFileResponse), Arrays.asList());
        when(fileService.batchUpload(anyList(), eq("products"), eq("123"), eq(7L), eq("真管理员"), eq(false)))
                .thenReturn(br);

        mockMvc.perform(multipart("/api/files/batch-upload").file(f1).file(f2)
                .param("businessType", "products").param("businessId", "123")
                .with(adminPrincipal(7L, "真管理员")).with(csrf()))
                .andExpect(status().isOk());

        verify(quotaService).checkUploadQuota(7L, 2);
        verify(quotaService, never()).checkUploadQuota(anyLong());
    }

    @Test
    @DisplayName("单文件上传：认证主体不是本项目 User 时留痕为空（不回落成伪造值）")
    @WithMockUser(roles = "ADMIN")
    void testUploadFile_principalNotAppUser_uploaderStaysNull() throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", "test-image.jpg", MediaType.IMAGE_JPEG_VALUE, "test".getBytes());
        when(fileService.uploadFile(any(), eq("products"), any(), any(), any(), eq(false))).thenReturn(testFileResponse);

        mockMvc.perform(multipart("/api/files/upload").file(file)
                .param("businessType", "products")
                .param("uploaderId", "999").param("uploaderName", "被冒名者")
                .with(csrf()))
                .andExpect(status().isOk());

        verify(fileService).uploadFile(any(), eq("products"), any(), isNull(), isNull(), eq(false));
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
    @DisplayName("按业务类型查文件——USER 被 403")
    @WithMockUser
    void testGetFilesByBusinessType_userRejected() throws Exception {
        mockMvc.perform(get("/api/files").param("businessType", "products"))
                .andExpect(status().isForbidden());

        verify(fileService, never()).getFilesByBusinessType(anyString(), anyBoolean());
    }

    @Test
    @DisplayName("按业务类型查文件——ADMIN：includeSensitive=true 传给服务层")
    @WithMockUser(roles = "ADMIN")
    void testGetFilesByBusinessType_adminSeesSensitive() throws Exception {
        when(fileService.getFilesByBusinessType("document", true)).thenReturn(Arrays.asList(testFileResponse));
        mockMvc.perform(get("/api/files").param("businessType", "document"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));

        verify(fileService).getFilesByBusinessType("document", true);
    }

    @Test
    @DisplayName("按业务类型+ID查文件——USER 被 403")
    @WithMockUser
    void testGetFilesByBusinessTypeAndId_userRejected() throws Exception {
        mockMvc.perform(get("/api/files").param("businessType", "products").param("businessId", "123"))
                .andExpect(status().isForbidden());

        verify(fileService, never()).getFilesByBusinessTypeAndId(anyString(), anyString(), anyBoolean());
    }

    @Test
    @DisplayName("按ID获取文件——USER 被 403")
    @WithMockUser
    void testGetFileById_userRejected() throws Exception {
        mockMvc.perform(get("/api/files/1"))
                .andExpect(status().isForbidden());

        verify(fileService, never()).getFileById(anyLong(), anyBoolean());
    }

    @Test
    @DisplayName("按ID获取文件——ADMIN：includeSensitive=true")
    @WithMockUser(roles = "ADMIN")
    void testGetFileById_adminSeesSensitive() throws Exception {
        when(fileService.getFileById(1L, true)).thenReturn(testFileResponse);
        mockMvc.perform(get("/api/files/1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value(1));

        verify(fileService).getFileById(1L, true);
    }

    @Test
    @DisplayName("删除文件")
    @WithMockUser(roles = "ADMIN")
    void testDeleteFile() throws Exception {
        mockMvc.perform(delete("/api/files/1").with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));
    }

    /**
     * 把 {@code com.klearvoy.entity.User} 作为认证主体放进请求的安全上下文。
     *
     * <p>{@code @WithMockUser} 造的主体质类是 Spring 自己的 {@code User}（不是本项目的实体），
     * 而上传留痕要求"从认证主体取 id/name"——用 {@code @WithMockUser} 的话主体类型对不上，
     * 取到的是 null，测试就永远测不出真实行为。所以本方法在 {@code @WithMockUser} 已建立的
     * 认证之上**只替换 principal**：认证、权限、{@code @PreAuthorize} 全照旧，改的只是主体对象，
     * 与生产里 {@code JwtAuthenticationFilter} 塞进真 {@code User} 的形状一致。
     */
    private static RequestPostProcessor adminPrincipal(Long id, String name) {
        return request -> {
            User user = new User();
            user.setId(id);
            user.setName(name);
            user.setEmail("uploader@example.com");
            user.setRole("ADMIN");
            user.setEnabled(true);
            user.setTokenVersion(0L);

            Authentication existing = SecurityContextHolder.getContext().getAuthentication();
            Authentication replacement = UsernamePasswordAuthenticationToken.authenticated(
                    user,
                    existing == null ? null : existing.getCredentials(),
                    List.of(new SimpleGrantedAuthority("ROLE_ADMIN"), new SimpleGrantedAuthority("ROLE_USER")));
            SecurityContext context = SecurityContextHolder.createEmptyContext();
            context.setAuthentication(replacement);
            SecurityContextHolder.setContext(context);
            return request;
        };
    }
}
