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
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;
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
    @DisplayName("测试删除文件成功")
    void testDeleteFile_Success() {
        when(fileRepository.findById(1L)).thenReturn(Optional.of(testFileEntity));
        doNothing().when(aliOssUtil).delete(testFileEntity.getFilePath());
        doNothing().when(fileRepository).deleteById(1L);

        assertDoesNotThrow(() -> fileService.deleteFile(1L));

        verify(aliOssUtil, times(1)).delete(testFileEntity.getFilePath());
        verify(fileRepository, times(1)).deleteById(1L);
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
    @DisplayName("测试删除文件时OSS删除失败应抛出异常")
    void testDeleteFile_OssDeleteFailed() {
        when(fileRepository.findById(1L)).thenReturn(Optional.of(testFileEntity));
        doThrow(new RuntimeException("OSS delete failed")).when(aliOssUtil).delete(anyString());

        BusinessException exception = assertThrows(BusinessException.class, () ->
                fileService.deleteFile(1L)
        );

        assertTrue(exception.getMessage().contains("文件删除失败"));
    }
}
