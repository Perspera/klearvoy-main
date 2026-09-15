package com.klearvoy.service;

import com.klearvoy.dto.response.BatchUploadResponse;
import com.klearvoy.dto.response.DownloadUrlResponse;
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

    /** 最小合法 JPEG 头（FF D8 FF E0 + "JFIF"），后面接几个填充字节。 */
    private static byte[] jpegBytes() {
        byte[] head = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0x00, 0x10, 0x4A, 0x46,
                0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01};
        byte[] out = new byte[head.length + 8];
        System.arraycopy(head, 0, out, 0, head.length);
        return out;
    }

    /** 最小合法 PNG 头（89 50 4E 47 0D 0A 1A 0A）。 */
    private static byte[] pngBytes() {
        return new byte[]{(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00};
    }

    /** 最小合法 PDF 头（"%PDF-1.7"）。 */
    private static byte[] pdfBytes() {
        byte[] head = {0x25, 0x50, 0x44, 0x46, 0x2D, 0x31, 0x2E, 0x37};
        byte[] out = new byte[head.length + 8];
        System.arraycopy(head, 0, out, 0, head.length);
        return out;
    }

    private static MockMultipartFile pdfFile() {
        return new MockMultipartFile("test", "secrets.pdf", "application/pdf", pdfBytes());
    }

    @BeforeEach
    void setUp() {
        testFile = new MockMultipartFile(
                "test",
                "test-image.jpg",
                "image/jpeg",
                jpegBytes()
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
        when(aliOssUtil.upload(any(), eq("products"), anyBoolean()))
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

        verify(aliOssUtil, times(1)).upload(any(), eq("products"), anyBoolean());
        verify(fileRepository, times(1)).save(any(FileRecord.class));
    }

    @Test
    @DisplayName("测试上传后落库失败触发 OSS 对象删除兜底（OP-35）")
    void testUploadFile_SaveFailureDeletesOssObject() throws Exception {
        when(aliOssUtil.generateFileName(anyString())).thenReturn("abc123.jpg");
        when(aliOssUtil.getBasePath("products")).thenReturn("images/products/");
        when(aliOssUtil.upload(any(), eq("products"), anyBoolean()))
                .thenReturn("https://bucket. oss-cn-guangzhou.aliyuncs.com/images/products/abc123.jpg");
        when(fileRepository.save(any(FileRecord.class))).thenThrow(new RuntimeException("db down"));

        // OP-35：上传已移出事务，落库失败无回滚可依赖——必须显式删除已上传的 OSS 对象防孤儿
        assertThrows(BusinessException.class,
                () -> fileService.uploadFile(testFile, "products", "123", 1L, "Admin"));

        verify(ossCleanupService, times(1)).deleteQuietly(startsWith("images/products/"), eq(false));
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

    // ==================== 魔数 / 内容嗅探（OP-48 遗留） ====================

    @Test
    @DisplayName("伪装成 jpg 的 PNG 内容应被拒绝（魔数校验）")
    void testUploadFile_MagicNumberMismatchRejected() throws Exception {
        // 后缀 .jpg，但内容是 PNG 头 —— 仅按扩展名的白名单挡不住这种上传
        MockMultipartFile disguised = new MockMultipartFile(
                "test", "evil.jpg", "image/jpeg", pngBytes());

        BusinessException ex = assertThrows(BusinessException.class, () ->
                fileService.uploadFile(disguised, "products", null, null, null));

        assertTrue(ex.getMessage().contains("文件内容与扩展名不匹配"));
        verify(aliOssUtil, never()).upload(any(), anyString(), anyBoolean());
    }

    @Test
    @DisplayName("伪装成 pdf 的可执行内容应被拒绝（魔数校验）")
    void testUploadFile_FakePdfRejected() throws Exception {
        // MZ 头（Windows PE）改名成 .pdf
        byte[] mz = {0x4D, 0x5A, (byte) 0x90, 0x00, 0x03, 0x00, 0x00, 0x00, 0x04, 0x00, 0x00, 0x00};
        MockMultipartFile disguised = new MockMultipartFile(
                "test", "report.pdf", "application/pdf", mz);

        BusinessException ex = assertThrows(BusinessException.class, () ->
                fileService.uploadFile(disguised, "document", null, null, null));

        assertTrue(ex.getMessage().contains("文件内容与扩展名不匹配"));
        verify(aliOssUtil, never()).upload(any(), anyString(), anyBoolean());
    }

    @Test
    @DisplayName("真实 JPEG 头通过校验（避免误杀）")
    void testUploadFile_RealJpegAccepted() throws Exception {
        when(aliOssUtil.generateFileName(anyString())).thenReturn("abc123.jpg");
        when(aliOssUtil.getBasePath("products")).thenReturn("images/products/");
        when(aliOssUtil.upload(any(), eq("products"), anyBoolean())).thenReturn("https://bucket/x.jpg");
        when(fileRepository.save(any(FileRecord.class))).thenReturn(testFileEntity);

        assertNotNull(fileService.uploadFile(testFile, "products", null, null, null));
        verify(aliOssUtil, times(1)).upload(any(), eq("products"), anyBoolean());
    }

    @Test
    @DisplayName("无固定文件头的 txt 不做魔数校验（放行）")
    void testUploadFile_TxtSkipsMagicCheck() throws Exception {
        MockMultipartFile txt = new MockMultipartFile(
                "test", "notes.txt", "text/plain", "hello 纯文本".getBytes());

        when(aliOssUtil.generateFileName(anyString())).thenReturn("abc123.txt");
        when(aliOssUtil.getBasePath("document")).thenReturn("files/document/");
        when(aliOssUtil.upload(any(), eq("document"), anyBoolean())).thenReturn("https://bucket/notes.txt");
        when(fileRepository.save(any(FileRecord.class))).thenReturn(testFileEntity);

        assertNotNull(fileService.uploadFile(txt, "document", null, null, null));
        verify(aliOssUtil, times(1)).upload(any(), eq("document"), anyBoolean());
    }

    @Test
    @DisplayName("测试批量上传成功")
    void testBatchUpload_Success() throws Exception {
        List<MultipartFile> files = Arrays.asList(testFile, testFile);

        when(aliOssUtil.generateFileName(anyString())).thenReturn("abc123.jpg");
        when(aliOssUtil.getBasePath("products")).thenReturn("images/products/");
        when(aliOssUtil.upload(any(), eq("products"), anyBoolean()))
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
        when(aliOssUtil.upload(any(), eq("products"), anyBoolean()))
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
        order.verify(ossCleanupService).afterCommitDelete(testFileEntity.getFilePath(), false);
        verify(aliOssUtil, never()).delete(anyString(), anyBoolean());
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

        verify(aliOssUtil, never()).delete(anyString(), anyBoolean());
        verify(ossCleanupService, never()).afterCommitDelete(anyString(), anyBoolean());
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
        when(aliOssUtil.exists("images/products/fake.jpg", false)).thenReturn(false);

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
        when(aliOssUtil.exists("images/products/real.jpg", false)).thenReturn(true);
        when(aliOssUtil.getFileSize("images/products/real.jpg", false)).thenReturn(2048L);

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

    // ==================== 敏感文档：私有存储 + 预签名下载（C6 后半） ====================

    @Test
    @DisplayName("敏感文档上传：写入私有区，且不落任何公开 URL")
    void testUploadFile_SensitiveDocumentHasNoPublicUrl() throws Exception {
        when(aliOssUtil.isConfigured()).thenReturn(true);
        when(aliOssUtil.hasPrivateBucket()).thenReturn(true);
        when(aliOssUtil.generateFileName(anyString())).thenReturn("abc123.pdf");
        when(aliOssUtil.getBasePath("document")).thenReturn("files/document/");
        when(aliOssUtil.upload(any(), eq("document"), eq(true))).thenReturn(null);
        when(fileRepository.save(any(FileRecord.class))).thenAnswer(inv -> inv.getArgument(0));

        FileResponse resp = fileService.uploadFile(pdfFile(), "document", null, 1L, "Admin", true);

        assertNull(resp.getFileUrl(), "敏感文件不能带可直接访问的地址——私有桶里它本来就不可读");
        assertEquals(Boolean.TRUE, resp.getSensitive());
        verify(aliOssUtil).upload(any(), eq("document"), eq(true));
    }

    @Test
    @DisplayName("敏感标记只允许用在文档类：给产品图标敏感应被拒绝")
    void testUploadFile_SensitiveNonDocumentRejected() throws Exception {
        BusinessException ex = assertThrows(BusinessException.class, () ->
                fileService.uploadFile(testFile, "products", null, null, null, true));

        assertTrue(ex.getMessage().contains("只有文档类"));
        verify(aliOssUtil, never()).upload(any(), anyString(), anyBoolean());
    }

    @Test
    @DisplayName("已配置 OSS 但没配私有桶 → 拒绝，而不是悄悄存进公共桶")
    void testUploadFile_SensitiveWithoutPrivateBucketRejected() throws Exception {
        when(aliOssUtil.isConfigured()).thenReturn(true);
        when(aliOssUtil.hasPrivateBucket()).thenReturn(false);

        BusinessException ex = assertThrows(BusinessException.class, () ->
                fileService.uploadFile(pdfFile(), "document", null, null, null, true));

        assertTrue(ex.getMessage().contains("未配置私有存储"));
        verify(aliOssUtil, never()).upload(any(), anyString(), anyBoolean());
    }

    @Test
    @DisplayName("dev（OSS 未配置）：敏感文档仍走 mock 流程，但同样不落 URL")
    void testUploadFile_SensitiveInDevModeAllowed() throws Exception {
        when(aliOssUtil.isConfigured()).thenReturn(false);
        when(aliOssUtil.generateFileName(anyString())).thenReturn("abc123.pdf");
        when(aliOssUtil.getBasePath("document")).thenReturn("files/document/");
        when(aliOssUtil.upload(any(), eq("document"), eq(true))).thenReturn(null);
        when(fileRepository.save(any(FileRecord.class))).thenAnswer(inv -> inv.getArgument(0));

        FileResponse resp = fileService.uploadFile(pdfFile(), "document", null, null, null, true);

        assertNull(resp.getFileUrl());
        assertEquals(Boolean.TRUE, resp.getSensitive());
    }

    @Test
    @DisplayName("敏感文件下载链接：当场签发限时预签名 URL")
    void testGetDownloadUrl_SensitiveReturnsPresigned() {
        FileRecord sensitive = new FileRecord();
        sensitive.setId(1L);
        sensitive.setSensitive(true);
        sensitive.setFilePath("files/document/abc.pdf");
        when(fileRepository.findById(1L)).thenReturn(Optional.of(sensitive));
        when(aliOssUtil.generatePresignedDownloadUrl("files/document/abc.pdf", true, 600L))
                .thenReturn("https://private.example.com/abc.pdf?Signature=xyz");

        DownloadUrlResponse resp = fileService.getDownloadUrl(1L);

        assertEquals(Boolean.TRUE, resp.getPresigned());
        assertEquals(600L, resp.getExpiresInSeconds());
        assertTrue(resp.getUrl().contains("Signature="));
    }

    @Test
    @DisplayName("非敏感文件下载链接：直接给公开地址，不做预签名")
    void testGetDownloadUrl_PublicReturnsPlainUrl() {
        when(fileRepository.findById(1L)).thenReturn(Optional.of(testFileEntity));

        DownloadUrlResponse resp = fileService.getDownloadUrl(1L);

        assertEquals(Boolean.FALSE, resp.getPresigned());
        assertNull(resp.getExpiresInSeconds());
        assertEquals(testFileEntity.getFileUrl(), resp.getUrl());
        verify(aliOssUtil, never()).generatePresignedDownloadUrl(anyString(), anyBoolean(), anyLong());
    }

    @Test
    @DisplayName("下载链接：文件不存在 → ResourceNotFoundException")
    void testGetDownloadUrl_NotFound() {
        when(fileRepository.findById(404L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> fileService.getDownloadUrl(404L));
    }

    @Test
    @DisplayName("响应体兜底：敏感文件即便库里残留历史公开地址，也不回传")
    void testFileResponse_SensitiveBlanksUrl() {
        FileRecord legacy = new FileRecord();
        legacy.setId(9L);
        legacy.setSensitive(true);
        legacy.setFileUrl("https://public.example.com/files/document/old.pdf");

        FileResponse resp = FileResponse.fromEntity(legacy);

        assertNull(resp.getFileUrl(), "标记敏感之前落的公开地址同样不能从这里漏出去");
        assertEquals(Boolean.TRUE, resp.getSensitive());
    }

    @Test
    @DisplayName("删除敏感文件：按私有桶删除（否则会'删成功'而真身仍在）")
    void testDeleteFile_SensitiveDeletesFromPrivateBucket() {
        FileRecord sensitive = new FileRecord();
        sensitive.setId(5L);
        sensitive.setSensitive(true);
        sensitive.setFilePath("files/document/secret.pdf");
        when(fileRepository.findById(5L)).thenReturn(Optional.of(sensitive));

        assertDoesNotThrow(() -> fileService.deleteFile(5L));

        verify(ossCleanupService).afterCommitDelete("files/document/secret.pdf", true);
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
