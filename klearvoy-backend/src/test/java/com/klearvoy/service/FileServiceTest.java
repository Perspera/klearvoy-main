package com.klearvoy.service;

import com.klearvoy.dto.response.BatchUploadResponse;
import com.klearvoy.dto.response.DownloadUrlResponse;
import com.klearvoy.dto.response.FileResponse;
import com.klearvoy.entity.FileRecord;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.OssNotConfiguredException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.FileRepository;
import com.klearvoy.repository.ProductImageRepository;
import com.klearvoy.util.AliOssUtil;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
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

import java.io.IOException;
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
    private ProductImageRepository productImageRepository;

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
        when(aliOssUtil.upload(any(), eq("products"), anyBoolean()))
                .thenReturn(new AliOssUtil.UploadResult("images/products/abc123.jpg",
                        "https://bucket. oss-cn-guangzhou.aliyuncs.com/images/products/abc123.jpg"));
        when(fileRepository.save(any(FileRecord.class))).thenReturn(testFileEntity);

        FileResponse response = fileService.uploadFile(
                testFile,
                "products",
                "123",
                1L,
                "Admin",
                false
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
        when(aliOssUtil.upload(any(), eq("products"), anyBoolean()))
                .thenReturn(new AliOssUtil.UploadResult("images/products/abc123.jpg",
                        "https://bucket. oss-cn-guangzhou.aliyuncs.com/images/products/abc123.jpg"));
        when(fileRepository.save(any(FileRecord.class))).thenThrow(new RuntimeException("db down"));

        // OP-35：上传已移出事务，落库失败无回滚可依赖——必须显式删除已上传的 OSS 对象防孤儿
        assertThrows(BusinessException.class,
                () -> fileService.uploadFile(testFile, "products", "123", 1L, "Admin", false));

        verify(ossCleanupService, times(1)).deleteQuietly(startsWith("images/products/"), eq(false));
    }

    // ---------------------------------------------------------------------
    // 幻影 file_path 回归守卫（对象名只生成一次）
    //
    // 背景：FileService 曾在调 upload() 前先 generateFileName() 造名落库，而 upload() 内部
    // 又造了第二个名字去 putObject —— 落库的 file_path 永远指不到真实对象：按它删除删的是
    // 不存在的对象（真实对象永不被删、存储只增不减），按它签预签名下载得到 404。
    // 修法：upload() 回传 UploadResult(objectName, fileUrl)，落库原样用它。
    // 这两条用例直接锁"落库值 == 对象名"，任何一侧再分叉都会立刻变红。
    // ---------------------------------------------------------------------

    @Test
    @DisplayName("落库 file_path 必须逐字等于 putObject 的对象名、file_name 为其 basename（幻影名守卫）")
    void testUploadFile_PersistsActualObjectName() throws Exception {
        when(aliOssUtil.upload(any(), eq("products"), anyBoolean()))
                .thenReturn(new AliOssUtil.UploadResult(
                        "images/products/deadbeefcafe.jpg",
                        "https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/deadbeefcafe.jpg"));
        when(fileRepository.save(any(FileRecord.class))).thenAnswer(inv -> inv.getArgument(0));

        fileService.uploadFile(testFile, "products", "123", 1L, "Admin", false);

        ArgumentCaptor<FileRecord> captor = ArgumentCaptor.forClass(FileRecord.class);
        verify(fileRepository).save(captor.capture());
        FileRecord saved = captor.getValue();

        assertEquals("images/products/deadbeefcafe.jpg", saved.getFilePath(),
                "file_path 必须逐字等于 putObject 的对象名——否则按它删除/签下载都指向不存在的对象");
        assertEquals("deadbeefcafe.jpg", saved.getFileName(),
                "file_name 必须是对象名的 basename（与 file_path 指向同一对象）");
        assertEquals("https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/deadbeefcafe.jpg",
                saved.getFileUrl());
    }

    @Test
    @DisplayName("敏感文件 file_url 为 null，但 file_path 仍必须是真实对象名（私有桶删除/预签名靠它）")
    void testUploadFile_SensitivePersistsObjectNameWithNullUrl() throws Exception {
        when(aliOssUtil.isConfigured()).thenReturn(true);
        when(aliOssUtil.hasPrivateBucket()).thenReturn(true);
        when(aliOssUtil.upload(any(), eq("document"), eq(true)))
                .thenReturn(new AliOssUtil.UploadResult("files/document/cafebabe.pdf", null));
        when(fileRepository.save(any(FileRecord.class))).thenAnswer(inv -> inv.getArgument(0));

        fileService.uploadFile(pdfFile(), "document", null, 1L, "Admin", true);

        ArgumentCaptor<FileRecord> captor = ArgumentCaptor.forClass(FileRecord.class);
        verify(fileRepository).save(captor.capture());
        FileRecord saved = captor.getValue();

        assertNull(saved.getFileUrl(), "敏感文件不能落可直接访问的 URL");
        assertEquals("files/document/cafebabe.pdf", saved.getFilePath(),
                "敏感文件的 file_path 也必须指向真实对象——否则预签名下载 404、删除删不掉");
        assertEquals("cafebabe.pdf", saved.getFileName());
    }

    @Test
    @DisplayName("OSS 未配置且未开 mock：OssNotConfiguredException 原样上抛，不压成 400「上传失败」")
    void testUploadFile_OssNotConfigured_propagatesInsteadOfBusinessException() throws Exception {
        // 这条钉的是 R-06 的接线点：FileService 里那句
        //     catch (OssNotConfiguredException e) { throw e; }
        // 一旦被删掉，异常会落进下面的 catch (Exception) 被压成 BusinessException（恒 400），本条红。
        // 为什么必须在服务层单独钉：400 是"客户端错误"，不进 5xx 告警，而它**每次调用都必然发生**；
        // 文案还会让运营反复重试一个注定失败的上传。
        when(aliOssUtil.upload(any(), eq("products"), anyBoolean()))
                .thenThrow(new OssNotConfiguredException("upload"));

        assertThrows(OssNotConfiguredException.class, () ->
                fileService.uploadFile(testFile, "products", null, 1L, "Admin", false));

        // 上传都没成，一条记录都不能落——"库里有一条指向假 URL 的记录"比"上传失败"更难收拾。
        verify(fileRepository, never()).save(any());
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
                fileService.uploadFile(emptyFile, "products", null, null, null, false)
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
                fileService.uploadFile(invalidFile, "products", null, null, null, false)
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
                fileService.uploadFile(largeFile, "products", null, null, null, false)
        );

        assertTrue(exception.getMessage().contains("文件大小超过限制"));
    }

    @Test
    @DisplayName("原始文件名超过 500 字：在魔数校验之前拒绝，且不写 OSS")
    void testUploadFile_originalNameLongerThan500RejectedBeforeMagic() throws Exception {
        // 后缀合法、体积合法、内容却是 PNG 头。若长度检查落在魔数之后，
        // 抛出的会是「文件内容与扩展名不匹配」，写库时的 varchar(500) 仍会漏网。
        String name = "a".repeat(497) + ".jpg";
        assertEquals(501, name.length());
        MockMultipartFile tooLong = new MockMultipartFile(
                "test", name, "image/jpeg", pngBytes());

        BusinessException ex = assertThrows(BusinessException.class, () ->
                fileService.uploadFile(tooLong, "products", null, null, null, false));

        assertTrue(ex.getMessage().contains("文件名不能超过"), ex.getMessage());
        assertTrue(ex.getMessage().contains("500"), ex.getMessage());
        assertFalse(ex.getMessage().contains("不匹配"), ex.getMessage());
        assertFalse(ex.getMessage().contains("数据冲突"), ex.getMessage());
        verify(aliOssUtil, never()).upload(any(), anyString(), anyBoolean());
        verify(fileRepository, never()).save(any());
    }

    @Test
    @DisplayName("原始文件名恰好 500 字仍可上传")
    void testUploadFile_originalNameAt500Accepted() throws Exception {
        String name = "a".repeat(496) + ".jpg";
        assertEquals(500, name.length());
        MockMultipartFile atLimit = new MockMultipartFile(
                "test", name, "image/jpeg", jpegBytes());

        when(aliOssUtil.upload(any(), eq("products"), anyBoolean()))
                .thenReturn(new AliOssUtil.UploadResult("images/products/abc123.jpg", "https://bucket/x.jpg"));
        when(fileRepository.save(any(FileRecord.class))).thenAnswer(inv -> {
            FileRecord saved = inv.getArgument(0);
            saved.setId(1L);
            return saved;
        });

        FileResponse response = fileService.uploadFile(atLimit, "products", null, null, null, false);

        assertEquals(name, response.getOriginalName());
        verify(aliOssUtil, times(1)).upload(any(), eq("products"), anyBoolean());
    }

    // ==================== businessId 长度（KV-04） ====================

    @Test
    @DisplayName("businessId 超过 100 字：上传前拒绝，且不写 OSS")
    void testUploadFile_businessIdLongerThan100Rejected() throws Exception {
        // 按字数计，不按字节。文件本身合法；若不在落库前拒绝，超长值要到
        // varchar(100) 才会变成笼统的数据冲突。
        String tooLong = "业".repeat(101);
        assertEquals(101, tooLong.length());

        BusinessException ex = assertThrows(BusinessException.class, () ->
                fileService.uploadFile(testFile, "products", tooLong, null, null, false));

        assertTrue(ex.getMessage().contains("业务 ID 不能超过"), ex.getMessage());
        assertTrue(ex.getMessage().contains("100"), ex.getMessage());
        assertFalse(ex.getMessage().contains("数据冲突"), ex.getMessage());
        assertFalse(ex.getMessage().contains("文件名不能超过"), ex.getMessage());
        verify(aliOssUtil, never()).upload(any(), anyString(), anyBoolean());
        verify(fileRepository, never()).save(any());
    }

    @Test
    @DisplayName("businessId 恰好 100 字仍可上传")
    void testUploadFile_businessIdAt100Accepted() throws Exception {
        String atLimit = "业".repeat(100);
        assertEquals(100, atLimit.length());

        when(aliOssUtil.upload(any(), eq("products"), anyBoolean()))
                .thenReturn(new AliOssUtil.UploadResult("images/products/abc123.jpg", "https://bucket/x.jpg"));
        when(fileRepository.save(any(FileRecord.class))).thenAnswer(inv -> {
            FileRecord saved = inv.getArgument(0);
            saved.setId(1L);
            return saved;
        });

        FileResponse response = fileService.uploadFile(testFile, "products", atLimit, null, null, false);

        assertEquals(atLimit, response.getBusinessId());
        verify(aliOssUtil, times(1)).upload(any(), eq("products"), anyBoolean());
        verify(fileRepository, times(1)).save(any(FileRecord.class));
    }

    @Test
    @DisplayName("业务 ID 为空或未传仍可上传")
    void testUploadFile_blankBusinessIdAccepted() throws Exception {
        when(aliOssUtil.upload(any(), eq("products"), anyBoolean()))
                .thenReturn(new AliOssUtil.UploadResult("images/products/abc123.jpg", "https://bucket/x.jpg"));
        when(fileRepository.save(any(FileRecord.class))).thenAnswer(inv -> {
            FileRecord saved = inv.getArgument(0);
            saved.setId(1L);
            return saved;
        });

        FileResponse emptyId = fileService.uploadFile(testFile, "products", "", null, null, false);
        assertEquals("", emptyId.getBusinessId());

        FileResponse nullId = fileService.uploadFile(testFile, "products", null, null, null, false);
        assertNull(nullId.getBusinessId());
        verify(fileRepository, times(2)).save(any(FileRecord.class));
    }

    // ==================== 魔数 / 内容嗅探（OP-48 遗留） ====================

    @Test
    @DisplayName("伪装成 jpg 的 PNG 内容应被拒绝（魔数校验）")
    void testUploadFile_MagicNumberMismatchRejected() throws Exception {
        // 后缀 .jpg，但内容是 PNG 头 —— 仅按扩展名的白名单挡不住这种上传
        MockMultipartFile disguised = new MockMultipartFile(
                "test", "evil.jpg", "image/jpeg", pngBytes());

        BusinessException ex = assertThrows(BusinessException.class, () ->
                fileService.uploadFile(disguised, "products", null, null, null, false));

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
                fileService.uploadFile(disguised, "document", null, null, null, false));

        assertTrue(ex.getMessage().contains("文件内容与扩展名不匹配"));
        verify(aliOssUtil, never()).upload(any(), anyString(), anyBoolean());
    }

    @Test
    @DisplayName("真实 JPEG 头通过校验（避免误杀）")
    void testUploadFile_RealJpegAccepted() throws Exception {
        when(aliOssUtil.upload(any(), eq("products"), anyBoolean()))
                .thenReturn(new AliOssUtil.UploadResult("images/products/abc123.jpg", "https://bucket/x.jpg"));
        when(fileRepository.save(any(FileRecord.class))).thenReturn(testFileEntity);

        assertNotNull(fileService.uploadFile(testFile, "products", null, null, null, false));
        verify(aliOssUtil, times(1)).upload(any(), eq("products"), anyBoolean());
    }

    @Test
    @DisplayName("无固定文件头的 txt 不做魔数校验（放行）")
    void testUploadFile_TxtSkipsMagicCheck() throws Exception {
        MockMultipartFile txt = new MockMultipartFile(
                "test", "notes.txt", "text/plain", "hello 纯文本".getBytes());

        when(aliOssUtil.upload(any(), eq("document"), anyBoolean()))
                .thenReturn(new AliOssUtil.UploadResult("files/document/abc123.txt", "https://bucket/notes.txt"));
        when(fileRepository.save(any(FileRecord.class))).thenReturn(testFileEntity);

        assertNotNull(fileService.uploadFile(txt, "document", null, null, null, false));
        verify(aliOssUtil, times(1)).upload(any(), eq("document"), anyBoolean());
    }

    @Test
    @DisplayName("测试批量上传成功")
    void testBatchUpload_Success() throws Exception {
        List<MultipartFile> files = Arrays.asList(testFile, testFile);

        when(aliOssUtil.upload(any(), eq("products"), anyBoolean()))
                .thenReturn(new AliOssUtil.UploadResult("images/products/abc123.jpg",
                        "https://bucket. oss-cn-guangzhou.aliyuncs.com/images/products/abc123.jpg"));
        when(fileRepository.save(any(FileRecord.class))).thenReturn(testFileEntity);

        BatchUploadResponse response = fileService.batchUpload(
                files,
                "products",
                "123",
                1L,
                "Admin",
                false
        );

        assertNotNull(response);
        assertEquals(2, response.getSuccessCount());
        assertEquals(0, response.getFailCount());
        assertEquals(2, response.getSuccessFiles().size());
    }

    @Test
    @DisplayName("批量上传单文件失败不影响其他文件（逐文件独立提交）")
    void testBatchUpload_PartialFailure() throws Exception {
        when(aliOssUtil.upload(any(), eq("products"), anyBoolean()))
                .thenReturn(new AliOssUtil.UploadResult("images/products/abc123.jpg",
                        "https://bucket.oss-cn-guangzhou.aliyuncs.com/images/products/abc123.jpg"))
                .thenThrow(new RuntimeException("upload fail"));
        when(fileRepository.save(any(FileRecord.class))).thenReturn(testFileEntity);

        BatchUploadResponse response = fileService.batchUpload(
                Arrays.asList(testFile, testFile),
                "products",
                "123",
                1L,
                "Admin",
                false
        );

        assertEquals(1, response.getSuccessCount());
        assertEquals(1, response.getFailCount());
        assertTrue(response.getFailFiles().get(0).contains("上传失败，请稍后重试"),
                "对外只回固定文案：" + response.getFailFiles().get(0));
        assertFalse(response.getFailFiles().get(0).contains("upload fail"),
                "原始异常文本只能进日志，不能经批量响应回传");
        verify(fileRepository, times(1)).save(any(FileRecord.class));
    }

    @Test
    @DisplayName("未知 businessType 直接拒绝：不再落到「所有类型都允许」的兜底白名单")
    void testUploadFile_unknownBusinessTypeRejected() throws Exception {
        BusinessException ex = assertThrows(BusinessException.class, () ->
                fileService.uploadFile(testFile, "unknown", null, null, null, false));

        assertTrue(ex.getMessage().contains("不支持的业务类型"));
        verify(aliOssUtil, never()).upload(any(), anyString(), anyBoolean());
    }

    @Test
    @DisplayName("批量上传超过单次文件数上限 → 整批拒绝，不触碰 OSS")
    void testBatchUpload_tooManyFilesRejected() throws Exception {
        List<MultipartFile> files = Collections.nCopies(FileService.MAX_BATCH_FILES + 1, testFile);

        BusinessException ex = assertThrows(BusinessException.class, () ->
                fileService.batchUpload(files, "products", null, 1L, "Admin", false));

        assertTrue(ex.getMessage().contains(String.valueOf(FileService.MAX_BATCH_FILES)));
        verify(aliOssUtil, never()).upload(any(), anyString(), anyBoolean());
    }

    @Test
    @DisplayName("读取文件头 IOException → 拒绝上传（魔数校验 fail-closed，而不是记录后放行）")
    void testUploadFile_magicNumberReadFailureRejected() throws Exception {
        MultipartFile unreadable = mock(MultipartFile.class);
        when(unreadable.isEmpty()).thenReturn(false);
        when(unreadable.getOriginalFilename()).thenReturn("photo.jpg");
        when(unreadable.getSize()).thenReturn(1024L);
        when(unreadable.getInputStream()).thenThrow(new IOException("disk read failed"));

        BusinessException ex = assertThrows(BusinessException.class, () ->
                fileService.uploadFile(unreadable, "products", null, null, null, false));

        assertTrue(ex.getMessage().contains("无法读取文件内容"));
        verify(aliOssUtil, never()).upload(any(), anyString(), anyBoolean());
    }

    @Test
    @DisplayName("按业务类型查文件有行数上限：查询带 size=200 的分页（不再是全量）")
    void testGetFilesByBusinessType_queryIsCapped() {
        when(fileRepository.findByBusinessType(eq("products"), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(testFileEntity)));

        fileService.getFilesByBusinessType("products", false);

        ArgumentCaptor<Pageable> captor = ArgumentCaptor.forClass(Pageable.class);
        verify(fileRepository).findByBusinessType(eq("products"), captor.capture());
        assertEquals(200, captor.getValue().getPageSize(),
                "端点无分页参数，但查询必须封顶，避免单次请求读完整张 files 子集");
        assertEquals(0, captor.getValue().getPageNumber());
    }

    @Test
    @DisplayName("测试获取文件列表成功")
    void testGetFilesByBusinessType_Success() {
        List<FileRecord> files = Arrays.asList(testFileEntity);
        when(fileRepository.findByBusinessType(eq("products"), any(Pageable.class)))
                .thenReturn(new PageImpl<>(files));

        List<FileResponse> response = fileService.getFilesByBusinessType("products", false);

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
        when(fileRepository.findByBusinessTypeAndBusinessId(eq("products"), eq("123"), any(Pageable.class)))
                .thenReturn(new PageImpl<>(files));

        List<FileResponse> response = fileService.getFilesByBusinessTypeAndId("products", "123", false);

        assertNotNull(response);
        assertEquals(1, response.size());
        assertEquals("123", response.get(0).getBusinessId());
    }

    @Test
    @DisplayName("测试根据ID获取文件成功")
    void testGetFileById_Success() {
        when(fileRepository.findById(1L)).thenReturn(Optional.of(testFileEntity));

        FileResponse response = fileService.getFileById(1L, false);

        assertNotNull(response);
        assertEquals(1L, response.getId());
        assertEquals("test-image.jpg", response.getOriginalName());
    }

    @Test
    @DisplayName("测试获取不存在的文件应抛出异常")
    void testGetFileById_NotFound() {
        when(fileRepository.findById(999L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () ->
                fileService.getFileById(999L, false)
        );
    }

    // ---------------------------------------------------------------------
    // 敏感文件可见性（includeSensitive 由控制器按角色传入）
    //
    // 这组用例的存在理由：过滤逻辑写在 Service 里，只靠"控制器传了什么"的断言（或只靠真实容器
    // 集成测试）都不足以钉住它——集成测试要起容器、跑得慢，而过滤本身是纯函数式的。这里用最小
    // 桩把三种组合（非敏感 / 敏感 / 管理员）一次锁住。
    // ---------------------------------------------------------------------

    /** 造一条 sensitive=true 的文档记录（敏感标记只允许出现在 document 类，见 validateSensitivity）。 */
    private static FileRecord sensitiveDoc(Long id) {
        FileRecord doc = new FileRecord();
        doc.setId(id);
        doc.setOriginalName("secrets.pdf");
        doc.setFileName("abc" + id + ".pdf");
        doc.setFilePath("files/document/abc" + id + ".pdf");
        doc.setFileType("application/pdf");
        doc.setBusinessType("document");
        doc.setBusinessId("doc-" + id);
        doc.setFileSize(2048L);
        doc.setSuffix("pdf");
        doc.setSensitive(true);
        return doc;
    }

    /** 造一条同业务类型的**非**敏感记录，用来证明过滤是"挑出敏感"，不是"整个列表被清空"。 */
    private static FileRecord plainDoc(Long id) {
        FileRecord doc = new FileRecord();
        doc.setId(id);
        doc.setOriginalName("public.pdf");
        doc.setFileName("pub" + id + ".pdf");
        doc.setFilePath("files/document/pub" + id + ".pdf");
        doc.setFileType("application/pdf");
        doc.setBusinessType("document");
        doc.setFileSize(1024L);
        doc.setSuffix("pdf");
        doc.setSensitive(false);
        return doc;
    }

    @Test
    @DisplayName("非管理员查列表：敏感文件被过滤掉，非敏感文件保留（不是整个列表被清空）")
    void testGetFilesByBusinessType_nonAdminHidesSensitive() {
        when(fileRepository.findByBusinessType(eq("document"), any(Pageable.class)))
                .thenReturn(new PageImpl<>(Arrays.asList(sensitiveDoc(1L), plainDoc(2L))));

        List<FileResponse> response = fileService.getFilesByBusinessType("document", false);

        assertEquals(1, response.size(), "只剩非敏感那条");
        assertEquals(2L, response.get(0).getId());
        assertTrue(response.stream().noneMatch(FileResponse::getSensitive),
                "返回体里不该出现 sensitive=true 的条目");
    }

    @Test
    @DisplayName("管理员查列表：敏感文件一并返回（收紧权限不能把管理员一起挡掉）")
    void testGetFilesByBusinessType_adminSeesSensitive() {
        when(fileRepository.findByBusinessType(eq("document"), any(Pageable.class)))
                .thenReturn(new PageImpl<>(Arrays.asList(sensitiveDoc(1L), plainDoc(2L))));

        List<FileResponse> response = fileService.getFilesByBusinessType("document", true);

        assertEquals(2, response.size(), "管理员两条都要看到");
    }

    @Test
    @DisplayName("非管理员按 businessId 查：敏感文件同样被过滤（这是只改另一个方法会漏掉的绕过路径）")
    void testGetFilesByBusinessTypeAndId_nonAdminHidesSensitive() {
        when(fileRepository.findByBusinessTypeAndBusinessId(eq("document"), eq("doc-1"), any(Pageable.class)))
                .thenReturn(new PageImpl<>(Arrays.asList(sensitiveDoc(1L), plainDoc(2L))));

        List<FileResponse> response =
                fileService.getFilesByBusinessTypeAndId("document", "doc-1", false);

        assertEquals(1, response.size(), "businessId 分支必须与列表分支同一口径");
        assertEquals(2L, response.get(0).getId());
    }

    @Test
    @DisplayName("非管理员按 id 查敏感文件 → 404（而不是 403：403 会确认「该 id 是敏感文档」）")
    void testGetFileById_nonAdminSensitiveIsNotFound() {
        when(fileRepository.findById(1L)).thenReturn(Optional.of(sensitiveDoc(1L)));

        assertThrows(ResourceNotFoundException.class,
                () -> fileService.getFileById(1L, false),
                "存在但无权看，必须与「不存在」不可区分");
    }

    @Test
    @DisplayName("管理员按 id 查敏感文件 → 正常返回")
    void testGetFileById_adminSensitiveIsReturned() {
        when(fileRepository.findById(1L)).thenReturn(Optional.of(sensitiveDoc(1L)));

        FileResponse response = fileService.getFileById(1L, true);

        assertEquals(1L, response.getId());
        assertTrue(response.getSensitive());
    }

    @Test
    @DisplayName("非管理员按 id 查非敏感文件 → 正常返回（防过度收紧）")
    void testGetFileById_nonAdminPlainIsReturned() {
        when(fileRepository.findById(2L)).thenReturn(Optional.of(plainDoc(2L)));

        FileResponse response = fileService.getFileById(2L, false);

        assertEquals(2L, response.getId());
    }

    @Test
    @DisplayName("文件仍被产品图引用 → 拒绝删除（KV-27，不能把产品图变成死链）")
    void testDeleteFile_referencedByProductImage_isRejected() {
        when(fileRepository.findById(1L)).thenReturn(Optional.of(testFileEntity));
        when(productImageRepository.findImagePathsContaining("abc123.jpg"))
                .thenReturn(List.of(testFileEntity.getFilePath()));

        BusinessException ex = assertThrows(BusinessException.class,
                () -> fileService.deleteFile(1L));

        assertTrue(ex.getMessage().contains("产品图"),
                "文案要说明为什么删不掉，实际：" + ex.getMessage());
        verify(fileRepository, never()).deleteById(1L);
        verify(ossCleanupService, never()).afterCommitDelete(anyString(), anyBoolean());
        verify(productImageRepository, never()).findAllImagePaths();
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

    // ==================== 敏感文档：私有存储 + 预签名下载（C6 后半） ====================

    @Test
    @DisplayName("敏感文档上传：写入私有区，且不落任何公开 URL")
    void testUploadFile_SensitiveDocumentHasNoPublicUrl() throws Exception {
        when(aliOssUtil.isConfigured()).thenReturn(true);
        when(aliOssUtil.hasPrivateBucket()).thenReturn(true);
        when(aliOssUtil.upload(any(), eq("document"), eq(true)))
                .thenReturn(new AliOssUtil.UploadResult("files/document/abc123.pdf", null));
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

        assertTrue(ex.getMessage().contains("未配置可用的私有存储"));
        verify(aliOssUtil, never()).upload(any(), anyString(), anyBoolean());
    }

    @Test
    @DisplayName("dev（未配 OSS 但显式开了 mock）：敏感文档不落 URL，也不因缺私有桶被拒")
    void testUploadFile_SensitiveInDevModeAllowed() throws Exception {
        when(aliOssUtil.isConfigured()).thenReturn(false);
        when(aliOssUtil.upload(any(), eq("document"), eq(true)))
                .thenReturn(new AliOssUtil.UploadResult("files/document/abc123.pdf", null));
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

    @Test
    @DisplayName("listAllFiles 只接受 avatar/products/videos/document；image、video 与其它字符串不进查询")
    void testListAllFiles_typeWhitelist() {
        for (String type : List.of("avatar", "products", "videos", "document")) {
            when(fileRepository.findByBusinessType(eq(type), any(Pageable.class))).thenReturn(onePage());
            Page<FileResponse> result = fileService.listAllFiles(0, 20, null, type);
            assertEquals(1, result.getTotalElements(), type);
            verify(fileRepository).findByBusinessType(eq(type), any(Pageable.class));
        }

        when(fileRepository.searchByBusinessTypeAndKeyword(eq("document"), eq("spec"), any(Pageable.class)))
                .thenReturn(onePage());
        fileService.listAllFiles(0, 20, "spec", "document");
        verify(fileRepository).searchByBusinessTypeAndKeyword(eq("document"), eq("spec"), any(Pageable.class));

        for (String type : List.of("image", "video", "IMAGE", "other", " products", "document ",
                "products' OR '1'='1")) {
            BusinessException ex = assertThrows(BusinessException.class,
                    () -> fileService.listAllFiles(0, 20, "spec", type), type);
            assertTrue(ex.getMessage().contains("不支持的业务类型"), type);
            assertTrue(ex.getMessage().contains(type), type);
        }

        verify(fileRepository, never()).findByBusinessType(eq("image"), any(Pageable.class));
        verify(fileRepository, never()).findByBusinessType(eq("video"), any(Pageable.class));
        verify(fileRepository, never()).searchByBusinessTypeAndKeyword(
                argThat(value -> value != null && !List.of("avatar", "products", "videos", "document").contains(value)),
                anyString(), any(Pageable.class));

        when(fileRepository.findAll(any(Pageable.class))).thenReturn(onePage());
        for (String type : new String[] {null, "", "   ", "all"}) {
            fileService.listAllFiles(0, 20, null, type);
        }
        verify(fileRepository, times(4)).findAll(any(Pageable.class));
    }

    @Test
    @DisplayName("listAllFiles 类型不是真实业务类型 → 400 且不查库（KV-01）")
    void testListAllFiles_unknownType_rejected() {
        BusinessException ex = assertThrows(BusinessException.class,
                () -> fileService.listAllFiles(0, 20, null, "image"));
        assertTrue(ex.getMessage().contains("不支持的业务类型"), ex.getMessage());
        assertTrue(ex.getMessage().contains("products"), ex.getMessage());

        BusinessException tooLong = assertThrows(BusinessException.class,
                () -> fileService.listAllFiles(0, 20, null, "x".repeat(51)));
        assertTrue(tooLong.getMessage().contains("业务类型不能超过 50"), tooLong.getMessage());

        verify(fileRepository, never()).findByBusinessType(anyString(), any(Pageable.class));
        verify(fileRepository, never()).findAll(any(Pageable.class));
    }

    @Test
    @DisplayName("listAllFiles type=all 视为不筛选")
    void testListAllFiles_typeAll_meansNoFilter() {
        when(fileRepository.findAll(any(Pageable.class))).thenReturn(onePage());

        fileService.listAllFiles(0, 20, null, "all");

        verify(fileRepository).findAll(any(Pageable.class));
        verify(fileRepository, never()).findByBusinessType(anyString(), any(Pageable.class));
    }

    @Test
    @DisplayName("listAllFiles 关键词超过 500 字符 → 400 且不查库（按原始长度，含纯空格垫长）")
    void testListAllFiles_keywordOver500_rejected() {
        String tooLong = "a".repeat(501);
        String padded = " ".repeat(501);

        for (String keyword : List.of(tooLong, padded)) {
            BusinessException ex = assertThrows(BusinessException.class,
                    () -> fileService.listAllFiles(0, 20, keyword, "products"));
            assertEquals("搜索关键字不能超过 500 个字符", ex.getMessage());
        }

        verify(fileRepository, never()).searchByKeyword(anyString(), any(Pageable.class));
        verify(fileRepository, never()).searchByBusinessTypeAndKeyword(anyString(), anyString(), any(Pageable.class));
        verify(fileRepository, never()).findAll(any(Pageable.class));
        verify(fileRepository, never()).findByBusinessType(anyString(), any(Pageable.class));
    }

    @Test
    @DisplayName("listAllFiles 关键词刚好 500 字符仍搜索；刚好 500 个空格视为没有搜索")
    void testListAllFiles_keywordAt500_accepted() {
        String keyword = "A".repeat(500);
        when(fileRepository.searchByKeyword(eq(keyword.toLowerCase()), any(Pageable.class))).thenReturn(onePage());

        fileService.listAllFiles(0, 20, keyword, null);

        verify(fileRepository).searchByKeyword(eq("a".repeat(500)), any(Pageable.class));

        // 500 个 % 转义后变长，仍按原始长度放行，查询用的是转义后的字面量。
        String wildcards = "%".repeat(500);
        String escaped = "!%".repeat(500);
        when(fileRepository.searchByKeyword(eq(escaped), any(Pageable.class))).thenReturn(onePage());
        fileService.listAllFiles(0, 20, wildcards, null);
        verify(fileRepository).searchByKeyword(eq(escaped), any(Pageable.class));

        when(fileRepository.findAll(any(Pageable.class))).thenReturn(onePage());
        Page<FileResponse> blanks = fileService.listAllFiles(0, 20, " ".repeat(500), null);
        assertEquals(1, blanks.getTotalElements());
        verify(fileRepository).findAll(any(Pageable.class));
        verify(fileRepository, never()).searchByKeyword(eq(" ".repeat(500)), any(Pageable.class));
    }
}
