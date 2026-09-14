package com.klearvoy.service;

import com.klearvoy.dto.response.BatchUploadResponse;
import com.klearvoy.dto.response.FileResponse;
import com.klearvoy.dto.response.PresignedUrlResponse;
import com.klearvoy.entity.FileRecord;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.FileRepository;
import com.klearvoy.util.AliOssUtil;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.web.multipart.MultipartFile;

import java.time.LocalDateTime;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class FileServiceTest {

    @Mock
    private FileRepository fileRepository;

    @Mock
    private AliOssUtil aliOssUtil;

    @Mock
    private OssCleanupService ossCleanupService;

    @InjectMocks
    private FileService fileService;

    private MockMultipartFile testFile;
    private FileRecord testFileEntity;

    @BeforeEach
    void setUp() {
        testFile = new MockMultipartFile(
                "test",
                "test-image.jpg",
                "image/jpeg",
                "test image content".getBytes()
        );

        testFileEntity = new FileRecord();
        testFileEntity.setId(1L);
        testFileEntity.setOriginalName("test-image.jpg");
        testFileEntity.setFileName("abc123.jpg");
        testFileEntity.setFileUrl("https://bucket. oss-cn-guangzhou.aliyuncs.com/images/abc123.jpg");
        testFileEntity.setFilePath("images/abc123.jpg");
        testFileEntity.setFileType("image/jpeg");
        testFileEntity.setBusinessType("products");
        testFileEntity.setFileSize(1024L);
        testFileEntity.setSuffix("jpg");
        testFileEntity.setUploaderId(1L);
        testFileEntity.setUploaderName("Admin");
        testFileEntity.setCreatedAt(LocalDateTime.now());
    }

    @Test
    @DisplayName("测试单文件上传成功")
    void testUploadFile_Success() throws Exception {
        when(aliOssUtil.generateFileName(anyString())).thenReturn("abc123.jpg");
        when(aliOssUtil.getBasePath("products")).thenReturn("images/products/");
        when(aliOssUtil.upload(any(), eq("products")))
                .thenReturn("https://bucket. oss-cn-guangzhou.aliyuncs.com/images/products/abc123.jpg");
        when(fileRepository.save(any(FileRecord.class))).thenReturn(testFileEntity);

        FileResponse response = fileService.uploadFile(
                testFile,
                "products",
                "123",
                1L,
                "Admin"
        );

        assertNotNull(response);
        assertEquals(1L, response.getId());
        assertEquals("test-image.jpg", response.getOriginalName());
        assertEquals("https://bucket. oss-cn-guangzhou.aliyuncs.com/images/abc123.jpg", response.getFileUrl());
        assertEquals("products", response.getBusinessType());

        verify(aliOssUtil, times(1)).upload(any(), eq("products"));
        verify(fileRepository, times(1)).save(any(FileRecord.class));
    }

    @Test
    @DisplayName("测试上传后落库失败触发 OSS 对象删除兜底（OP-35）")
    void testUploadFile_SaveFailureDeletesOssObject() throws Exception {
        when(aliOssUtil.generateFileName(anyString())).thenReturn("abc123.jpg");
        when(aliOssUtil.getBasePath("products")).thenReturn("images/products/");
        when(aliOssUtil.upload(any(), eq("products")))
                .thenReturn("https://bucket. oss-cn-guangzhou.aliyuncs.com/images/products/abc123.jpg");
        when(fileRepository.save(any(FileRecord.class))).thenThrow(new RuntimeException("db down"));

        // OP-35：上传已移出事务，落库失败无回滚可依赖——必须显式删除已上传的 OSS 对象防孤儿
        assertThrows(BusinessException.class,
                () -> fileService.uploadFile(testFile, "products", "123", 1L, "Admin"));

        verify(ossCleanupService, times(1)).deleteQuietly(startsWith("images/products/"));
    }

    @Test
    @DisplayName("测试上传空文件应抛出异常")
    void testUploadFile_EmptyFile() {
        MockMultipartFile emptyFile = new MockMultipartFile(
                "test",
                "empty.jpg",
                "image/jpeg",
                new byte[0]
        );

        assertThrows(BusinessException.class, () ->
                fileService.uploadFile(emptyFile, "products", null, null, null)
        );
    }

    @Test
    @DisplayName("测试上传不支持的文件类型应抛出异常")
    void testUploadFile_UnsupportedFileType() {
        MockMultipartFile invalidFile = new MockMultipartFile(
                "test",
                "test.exe",
                "application/octet-stream",
                "test content".getBytes()
        );

        BusinessException exception = assertThrows(BusinessException.class, () ->
                fileService.uploadFile(invalidFile, "products", null, null, null)
        );

        assertTrue(exception.getMessage().contains("不支持的文件类型"));
    }

    @Test
    @DisplayName("测试上传超过大小限制的文件应抛出异常")
    void testUploadFile_FileSizeExceedsLimit() {
        byte[] largeContent = new byte[11 * 1024 * 1024]; // 11MB
        Arrays.fill(largeContent, (byte) 1);

        MockMultipartFile largeFile = new MockMultipartFile(
                "test",
                "large-image.jpg",
                "image/jpeg",
                largeContent
        );

        BusinessException exception = assertThrows(BusinessException.class, () ->
                fileService.uploadFile(largeFile, "products", null, null, null)
        );

        assertTrue(exception.getMessage().contains("文件大小超过限制"));
    }

    @Test
    @DisplayName("测试批量上传成功")
    void testBatchUpload_Success() throws Exception {
        List<MultipartFile> files = Arrays.asList(testFile, testFile);

        when(aliOssUtil.generateFileName(anyString())).thenReturn("abc123.jpg");
        when(aliOssUtil.getBasePath("products")).thenReturn("images/products/");
        when(aliOssUtil.upload(any(), eq("products")))
                .thenReturn("https://bucket. oss-cn-guangzhou.aliyuncs.com/images/products/abc123.jpg");
        when(fileRepository.save(any(FileRecord.class))).thenReturn(testFileEntity);

        BatchUploadResponse response = fileService.batchUpload(
                files,
                "products",
                "123",
                1L,
                "Admin"
        );

        assertNotNull(response);
        assertEquals(2, response.getSuccessCount());
        assertEquals(0, response.getFailCount());
        assertEquals(2, response.getSuccessFiles().size());
    }

    @Test
    @DisplayName("批量上传单文件失败不影响其他文件（逐文件独立提交）")
    void testBatchUpload_PartialFailure() throws Exception {
        when(aliOssUtil.generateFileName(anyString())).thenReturn("abc123.jpg");
        when(aliOssUtil.getBasePath("products")).thenReturn("images/products/");
        when(aliOssUtil.upload(any(), eq("products")))
                .thenReturn("https://bucket.oss-cn-guangzhou.aliyuncs.com/images/products/abc123.jpg")
                .thenThrow(new RuntimeException("upload fail"));
        when(fileRepository.save(any(FileRecord.class))).thenReturn(testFileEntity);

        BatchUploadResponse response = fileService.batchUpload(
                Arrays.asList(testFile, testFile),
                "products",
                "123",
                1L,
                "Admin"
        );

        assertEquals(1, response.getSuccessCount());
        assertEquals(1, response.getFailCount());
        verify(fileRepository, times(1)).save(any(FileRecord.class));
    }

    @Test
    @DisplayName("测试获取预签名URL成功")
    void testGetPresignedUrl_Success() {
        Map<String, String> mockResult = new HashMap<>();
        mockResult.put("uploadUrl", "https://bucket. oss-cn-guangzhou.aliyuncs.com?signature=xxx");
        mockResult.put("fileUrl", "https://bucket. oss-cn-guangzhou.aliyuncs.com/images/products/abc123.jpg");
        mockResult.put("filePath", "images/products/abc123.jpg");
        mockResult.put("fileName", "abc123.jpg");
        mockResult.put("expirationSeconds", "3600");

        when(aliOssUtil.generatePresignedUrl(eq("products"), eq("test.jpg"), anyLong()))
                .thenReturn(mockResult);

        PresignedUrlResponse response = fileService.getPresignedUrl("products", "test.jpg");

        assertNotNull(response);
        assertEquals("https://bucket. oss-cn-guangzhou.aliyuncs.com?signature=xxx", response.getUploadUrl());
        assertEquals("https://bucket. oss-cn-guangzhou.aliyuncs.com/images/products/abc123.jpg", response.getFileUrl());
        assertEquals("images/products/abc123.jpg", response.getFilePath());
        assertEquals(3600L, response.getExpirationSeconds());
    }

    @Test
    @DisplayName("测试获取预签名URL拒绝未知业务类型（OP-31）")
    void testGetPresignedUrl_UnknownBusinessTypeRejected() {
        BusinessException ex = assertThrows(BusinessException.class,
                () -> fileService.getPresignedUrl("anywhere-else", "test.jpg"));
        assertTrue(ex.getMessage().contains("不支持的业务类型"));
        verify(aliOssUtil, never()).generatePresignedUrl(anyString(), anyString(), anyLong());
    }

    @Test
    @DisplayName("测试获取预签名URL拒绝不符合业务类型白名单的后缀（OP-31）")
    void testGetPresignedUrl_SuffixNotAllowedForBusinessTypeRejected() {
        // document 只允许文档类型；jpg 属于图片 → 拒绝，且不应触达 OSS
        BusinessException ex = assertThrows(BusinessException.class,
                () -> fileService.getPresignedUrl("document", "poster.jpg"));
        assertTrue(ex.getMessage().contains("不支持的文件类型"));
        verify(aliOssUtil, never()).generatePresignedUrl(anyString(), anyString(), anyLong());
    }

    @Test
    @DisplayName("测试获取文件列表成功")
    void testGetFilesByBusinessType_Success() {
        List<FileRecord> files = Arrays.asList(testFileEntity);
        when(fileRepository.findByBusinessType("products")).thenReturn(files);

        List<FileResponse> response = fileService.getFilesByBusinessType("products");

        assertNotNull(response);
        assertEquals(1, response.size());
        assertEquals("products", response.get(0).getBusinessType());
    }

    @Test
    @DisplayName("测试按业务ID获取文件列表成功")
    void testGetFilesByBusinessTypeAndId_Success() {
        FileRecord fileWithBusinessId = new FileRecord();
        fileWithBusinessId.setId(1L);
        fileWithBusinessId.setBusinessId("123");
        fileWithBusinessId.setBusinessType("products");

        List<FileRecord> files = Arrays.asList(fileWithBusinessId);
        when(fileRepository.findByBusinessTypeAndBusinessId("products", "123")).thenReturn(files);

        List<FileResponse> response = fileService.getFilesByBusinessTypeAndId("products", "123");

        assertNotNull(response);
        assertEquals(1, response.size());
        assertEquals("123", response.get(0).getBusinessId());
    }

    @Test
    @DisplayName("测试根据ID获取文件成功")
    void testGetFileById_Success() {
        when(fileRepository.findById(1L)).thenReturn(Optional.of(testFileEntity));

        FileResponse response = fileService.getFileById(1L);

        assertNotNull(response);
        assertEquals(1L, response.getId());
        assertEquals("test-image.jpg", response.getOriginalName());
    }

    @Test
    @DisplayName("测试获取不存在的文件应抛出异常")
    void testGetFileById_NotFound() {
        when(fileRepository.findById(999L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () ->
                fileService.getFileById(999L)
        );
    }

    @Test
    @DisplayName("测试删除文件成功：DB 先行，提交后由清理服务删 OSS")
    void testDeleteFile_Success() {
        when(fileRepository.findById(1L)).thenReturn(Optional.of(testFileEntity));
        doNothing().when(fileRepository).deleteById(1L);

        assertDoesNotThrow(() -> fileService.deleteFile(1L));

        InOrder order = inOrder(fileRepository, ossCleanupService);
        order.verify(fileRepository).deleteById(1L);
        order.verify(ossCleanupService).afterCommitDelete(testFileEntity.getFilePath());
        verify(aliOssUtil, never()).delete(anyString());
    }

    @Test
    @DisplayName("测试删除不存在的文件应抛出异常")
    void testDeleteFile_NotFound() {
        when(fileRepository.findById(999L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () ->
                fileService.deleteFile(999L)
        );
    }

    @Test
    @DisplayName("DB 删除失败 → BusinessException 且不触碰 OSS")
    void testDeleteFile_DbDeleteFailed() {
        when(fileRepository.findById(1L)).thenReturn(Optional.of(testFileEntity));
        doThrow(new RuntimeException("db delete failed")).when(fileRepository).deleteById(1L);

        assertThrows(BusinessException.class, () ->
                fileService.deleteFile(1L)
        );

        verify(aliOssUtil, never()).delete(anyString());
        verify(ossCleanupService, never()).afterCommitDelete(anyString());
    }

    // ==================== confirm 落库前校验 ====================

    @Test
    @DisplayName("confirm 伪造不支持的类型应被拒绝")
    void testConfirmFileUpload_UnsupportedTypeRejected() {
        BusinessException exception = assertThrows(BusinessException.class, () ->
                fileService.confirmFileUpload(
                        "https://evil.example/x.exe",
                        "images/products/fake.exe",
                        "fake.exe",
                        "products", null, null, null, 1024L)
        );

        assertTrue(exception.getMessage().contains("不支持的文件类型"));
    }

    @Test
    @DisplayName("confirm 伪造跨业务路径应被拒绝")
    void testConfirmFileUpload_WrongPathPrefixRejected() {
        when(aliOssUtil.getBasePath("products")).thenReturn("images/products/");

        BusinessException exception = assertThrows(BusinessException.class, () ->
                fileService.confirmFileUpload(
                        "https://evil.example/x.jpg",
                        "files/document/fake.jpg",   // 前缀不属于 products
                        "fake.jpg",
                        "products", null, null, null, 1024L)
        );

        assertTrue(exception.getMessage().contains("文件路径与业务类型不匹配"));
    }

    @Test
    @DisplayName("confirm 路径含 .. 的前缀绕过应被拒绝（OP-48）")
    void testConfirmFileUpload_DotDotTraversalRejected() {
        // `..` 检查在前（短路），无需 stub getBasePath

        // "products/../products2/x.jpg" 能通过 startsWith 前缀校验，但路径含 .. 属伪造
        BusinessException exception = assertThrows(BusinessException.class, () ->
                fileService.confirmFileUpload(
                        "https://evil.example/x.jpg",
                        "images/products/../products2/x.jpg",
                        "x.jpg",
                        "products", null, null, null, 1024L)
        );

        assertTrue(exception.getMessage().contains("文件路径与业务类型不匹配"));
    }

    @Test
    @DisplayName("confirm OSS 已配置但对象不存在应被拒绝")
    void testConfirmFileUpload_OssConfiguredObjectMissingRejected() {
        when(aliOssUtil.isConfigured()).thenReturn(true);
        when(aliOssUtil.getBasePath("products")).thenReturn("images/products/");
        when(aliOssUtil.exists("images/products/fake.jpg")).thenReturn(false);

        BusinessException exception = assertThrows(BusinessException.class, () ->
                fileService.confirmFileUpload(
                        "https://evil.example/fake.jpg",
                        "images/products/fake.jpg",
                        "fake.jpg",
                        "products", null, null, null, 1024L)
        );

        assertTrue(exception.getMessage().contains("文件不存在或未完成上传"));
    }

    @Test
    @DisplayName("confirm OSS 已配置但大小不一致应被拒绝")
    void testConfirmFileUpload_OssConfiguredSizeMismatchRejected() {
        when(aliOssUtil.isConfigured()).thenReturn(true);
        when(aliOssUtil.getBasePath("products")).thenReturn("images/products/");
        when(aliOssUtil.exists("images/products/real.jpg")).thenReturn(true);
        when(aliOssUtil.getFileSize("images/products/real.jpg")).thenReturn(2048L);

        BusinessException exception = assertThrows(BusinessException.class, () ->
                fileService.confirmFileUpload(
                        "https://bucket/real.jpg",
                        "images/products/real.jpg",
                        "real.jpg",
                        "products", null, null, null, 1024L)
        );

        assertTrue(exception.getMessage().contains("文件大小与 OSS 实际不一致"));
    }

    @Test
    @DisplayName("confirm dev（OSS 未配置）合法请求仍可落库")
    void testConfirmFileUpload_DevModeNotConfiguredSaves() {
        // aliOssUtil.isConfigured() 默认 false → 跳过 OSS 存在性/大小校验
        when(aliOssUtil.getBasePath("products")).thenReturn("images/products/");
        when(fileRepository.save(any(FileRecord.class))).thenReturn(testFileEntity);

        FileResponse response = fileService.confirmFileUpload(
                "https://mock-oss.example.com/images/products/abc123.jpg",
                "images/products/abc123.jpg",
                "abc123.jpg",
                "products", null, null, null, 1024L);

        assertNotNull(response);
        assertEquals(1L, response.getId());
        verify(fileRepository, times(1)).save(any(FileRecord.class));
    }

    // ==================== 管理端文件列表分页搜索（DB 层，不分页后再内存过滤） ====================

    private Page<FileRecord> onePage() {
        return new PageImpl<>(List.of(testFileEntity), PageRequest.of(0, 20), 1);
    }

    @Test
    @DisplayName("listAllFiles 无搜索无类型 → findAll 分页")
    void testListAllFiles_plain_usesFindAll() {
        when(fileRepository.findAll(any(Pageable.class))).thenReturn(onePage());

        Page<FileResponse> result = fileService.listAllFiles(0, 20, null, null);

        assertEquals(1, result.getTotalElements());
        verify(fileRepository).findAll(any(Pageable.class));
        verify(fileRepository, never()).searchByKeyword(anyString(), any(Pageable.class));
    }

    @Test
    @DisplayName("listAllFiles 仅搜索 → DB 层 searchByKeyword")
    void testListAllFiles_search_usesRepositorySearch() {
        when(fileRepository.searchByKeyword(eq("graphite"), any(Pageable.class))).thenReturn(onePage());

        Page<FileResponse> result = fileService.listAllFiles(0, 20, "Graphite", null);

        assertEquals(1, result.getTotalElements());
        verify(fileRepository).searchByKeyword(eq("graphite"), any(Pageable.class));
        verify(fileRepository, never()).findAll(any(Pageable.class));
    }

    @Test
    @DisplayName("listAllFiles 搜索+类型 → DB 层 searchByBusinessTypeAndKeyword")
    void testListAllFiles_searchAndType_usesRepositoryScopedSearch() {
        when(fileRepository.searchByBusinessTypeAndKeyword(eq("products"), eq("graphite"), any(Pageable.class)))
                .thenReturn(onePage());

        Page<FileResponse> result = fileService.listAllFiles(0, 20, "Graphite", "products");

        assertEquals(1, result.getTotalElements());
        verify(fileRepository).searchByBusinessTypeAndKeyword(eq("products"), eq("graphite"), any(Pageable.class));
        verify(fileRepository, never()).findAll(any(Pageable.class));
    }

    @Test
    @DisplayName("listAllFiles 仅类型 → findByBusinessType 分页")
    void testListAllFiles_type_usesFindByBusinessType() {
        when(fileRepository.findByBusinessType(eq("products"), any(Pageable.class))).thenReturn(onePage());

        Page<FileResponse> result = fileService.listAllFiles(0, 20, null, "products");

        assertEquals(1, result.getTotalElements());
        verify(fileRepository).findByBusinessType(eq("products"), any(Pageable.class));
    }
}
