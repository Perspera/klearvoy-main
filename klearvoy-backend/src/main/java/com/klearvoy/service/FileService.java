package com.klearvoy.service;

import com.klearvoy.common.QueryGuard;
import com.klearvoy.dto.response.BatchUploadResponse;
import com.klearvoy.dto.response.DownloadUrlResponse;
import com.klearvoy.dto.response.FileResponse;
import com.klearvoy.dto.response.PresignedUrlResponse;
import com.klearvoy.entity.FileRecord;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.FileRepository;
import com.klearvoy.util.AliOssUtil;
import com.klearvoy.util.FileMagicValidator;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.util.*;
import java.util.stream.Collectors;

@Service
@Slf4j
@RequiredArgsConstructor
public class FileService {

    private final FileRepository fileRepository;
    private final AliOssUtil aliOssUtil;
    private final OssCleanupService ossCleanupService;

    private static final Set<String> ALLOWED_IMAGE_TYPES = Set.of("jpg", "jpeg", "png", "gif", "webp");
    private static final Set<String> ALLOWED_VIDEO_TYPES = Set.of("mp4", "avi", "mov", "wmv", "flv");
    private static final Set<String> ALLOWED_DOC_TYPES = Set.of("pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt");
    private static final long MAX_IMAGE_SIZE = 10 * 1024 * 1024; // 10MB
    private static final long MAX_VIDEO_SIZE = 500 * 1024 * 1024; // 500MB
    private static final long MAX_DOC_SIZE = 50 * 1024 * 1024; // 50MB

    /**
     * 读取文件头的字节数。16 字节足以覆盖本类登记的全部签名
     * （最长的是 WMV 的 ASF GUID，恰好 16 字节）。
     */
    private static final int HEADER_LENGTH = 16;

    // OP-35：OSS 上传不再持有 DB 事务——此前 @Transactional 包住整个 putObject（最大 500MB），
    // 大文件上传期间长时间占用 Hikari 连接，3-4 个并发大视频即可拖垮全部 DB 操作。
    // 现在的顺序：先传 OSS（无事务）→ repository.save 自带的单条短事务落库 → 落库失败
    // 立即 deleteQuietly 清理已上传对象（无事务可回滚，须显式兜底防孤儿）。
    public FileResponse uploadFile(MultipartFile file, String businessType, String businessId,
                                   Long uploaderId, String uploaderName, boolean sensitive) {
        validateFile(file, businessType);
        validateSensitivity(businessType, sensitive);

        String originalName = file.getOriginalFilename();
        String suffix = getFileSuffix(originalName);
        String fileName = aliOssUtil.generateFileName(originalName);
        String filePath = aliOssUtil.getBasePath(businessType) + fileName;

        String fileUrl;
        try {
            // 敏感文件返回 null——私有 bucket 的对象没有可公开访问的地址，
            // 落库一个"看起来能点开"的 URL 只会让人误以为它是公开的。
            fileUrl = aliOssUtil.upload(file, businessType, sensitive);
        } catch (Exception e) {
            // OP-47：内部细节（OSS SDK 异常）只入日志，客户端拿到脱敏后的固定文案
            log.error("OSS upload failed for businessType={} sensitive={}: {}", businessType, sensitive, e.getMessage());
            throw new BusinessException("文件上传失败，请稍后重试");
        }

        FileRecord fileEntity = new FileRecord();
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
        fileEntity.setSensitive(sensitive);

        try {
            FileRecord savedFile = fileRepository.save(fileEntity);
            return FileResponse.fromEntity(savedFile);
        } catch (Exception e) {
            ossCleanupService.deleteQuietly(filePath, sensitive);
            log.error("File record save failed after OSS upload, cleaned {}: {}", filePath, e.getMessage());
            throw new BusinessException("文件上传失败，请稍后重试");
        }
    }

    /** 兼容旧调用：非敏感文件。 */
    public FileResponse uploadFile(MultipartFile file, String businessType, String businessId,
                                   Long uploaderId, String uploaderName) {
        return uploadFile(file, businessType, businessId, uploaderId, uploaderName, false);
    }

    /**
     * 敏感标记的准入校验。
     *
     * <p>两条硬约束：
     * <ol>
     *   <li><b>只有文档类可以标记敏感</b>——头像/产品图/视频标敏感没有意义，放开只会让标记
     *       失去含义（到处都是"敏感"，等于没有敏感）。</li>
     *   <li><b>必须已配置私有 bucket</b>——OSS 的 ACL 是桶级的，公共读桶里换前缀并不私有。
     *       宁可上传失败，也不能让"以为存进了私有区"的文件实际对全网可读。</li>
     * </ol>
     * dev 环境（OSS 未配置）跳过第二条，保持 mock 流程可用。
     */
    private void validateSensitivity(String businessType, boolean sensitive) {
        if (!sensitive) {
            return;
        }
        if (!"document".equals(businessType)) {
            throw new BusinessException("只有文档类文件可以标记为敏感");
        }
        if (aliOssUtil.isConfigured() && !aliOssUtil.hasPrivateBucket()) {
            throw new BusinessException("未配置私有存储，无法上传敏感文档，请联系管理员");
        }
    }

    /**
     * 批量上传：不持有跨整批的外层事务——每个文件独立提交（逐文件失败不影响其他文件，
     * 避免大批量文件期间长时间占用事务/连接）。失败清单返回给调用方。
     */
    public BatchUploadResponse batchUpload(List<MultipartFile> files, String businessType, String businessId,
                                           Long uploaderId, String uploaderName, boolean sensitive) {
        List<FileResponse> successFiles = new ArrayList<>();
        List<String> failFiles = new ArrayList<>();

        for (MultipartFile file : files) {
            try {
                FileResponse response = uploadFile(file, businessType, businessId, uploaderId, uploaderName, sensitive);
                successFiles.add(response);
            } catch (Exception e) {
                failFiles.add(file.getOriginalFilename() + ": " + e.getMessage());
            }
        }

        return new BatchUploadResponse(successFiles.size(), failFiles.size(), successFiles, failFiles);
    }

    /** 兼容旧调用：非敏感文件。 */
    public BatchUploadResponse batchUpload(List<MultipartFile> files, String businessType, String businessId,
                                           Long uploaderId, String uploaderName) {
        return batchUpload(files, businessType, businessId, uploaderId, uploaderName, false);
    }

    /** presign 允许的 businessType 白名单（与 validateFileMeta 的 switch 分支一致；OP-31）。 */
    private static final Set<String> PRESIGN_BUSINESS_TYPES = Set.of("avatar", "products", "videos", "document");

    public PresignedUrlResponse getPresignedUrl(String businessType, String fileName) {
        // OP-31：presign 此前零校验——任意后缀、未知 businessType 都能拿到直传 URL，
        // 叠加接口此前仅需登录，等于任何已认证用户可向管理目录直传任意文件。
        // 现校验 businessType 白名单 + 后缀白名单（与 uploadFile/confirm 同一规则）；
        // 大小上限需 OSS POST policy 才能在签名层强制，依赖 confirm 阶段复核。
        if (businessType == null || !PRESIGN_BUSINESS_TYPES.contains(businessType)) {
            throw new BusinessException("不支持的业务类型: " + businessType);
        }
        validateFileMeta(fileName, null, businessType);

        long expirationSeconds = 3600; // 默认1小时
        Map<String, String> result = aliOssUtil.generatePresignedUrl(businessType, fileName, expirationSeconds);

        return new PresignedUrlResponse(
                result.get("uploadUrl"),
                result.get("fileUrl"),
                result.get("filePath"),
                result.get("fileName"),
                Long.parseLong(result.get("expirationSeconds"))
        );
    }

    @Transactional
    public FileResponse confirmFileUpload(String fileUrl, String filePath, String originalName, String businessType,
                                          String businessId, Long uploaderId, String uploaderName, Long fileSize,
                                          boolean sensitive) {
        // confirm 不再信任客户端任意 fileUrl/filePath/fileSize —— 落库前校验
        // ① 类型/大小白名单（与 uploadFile 同一规则）
        validateFileMeta(originalName, fileSize, businessType);
        validateSensitivity(businessType, sensitive);

        // ② filePath 必须落在该 businessType 的存储前缀内，防止伪造跨目录对象；
        //    同时拒绝 ..（startsWith 可被 "products/../videos/x" 绕过前缀校验，OP-48）
        if (filePath == null || filePath.contains("..") || !filePath.startsWith(aliOssUtil.getBasePath(businessType))) {
            throw new BusinessException("文件路径与业务类型不匹配");
        }

        // ③ OSS 已配置时校验对象真实存在且大小一致（dev mock 模式跳过，见 AliOssUtil.isConfigured）
        if (aliOssUtil.isConfigured()) {
            if (!aliOssUtil.exists(filePath, sensitive)) {
                throw new BusinessException("文件不存在或未完成上传");
            }
            Long realSize = aliOssUtil.getFileSize(filePath, sensitive);
            if (realSize == null || !realSize.equals(fileSize)) {
                throw new BusinessException("文件大小与 OSS 实际不一致");
            }
        }

        String suffix = getFileSuffix(originalName);
        String fileName = filePath.substring(filePath.lastIndexOf("/") + 1);

        FileRecord fileEntity = new FileRecord();
        fileEntity.setOriginalName(originalName);
        fileEntity.setFileName(fileName);
        // 敏感文件不落 fileUrl（客户端传什么都不信），只能走预签名下载
        fileEntity.setFileUrl(sensitive ? null : fileUrl);
        fileEntity.setFilePath(filePath);
        fileEntity.setFileType(getContentType(originalName));
        fileEntity.setBusinessType(businessType);
        fileEntity.setBusinessId(businessId);
        fileEntity.setFileSize(fileSize);
        fileEntity.setSuffix(suffix);
        fileEntity.setUploaderId(uploaderId);
        fileEntity.setUploaderName(uploaderName);
        fileEntity.setSensitive(sensitive);

        FileRecord savedFile = fileRepository.save(fileEntity);
        return FileResponse.fromEntity(savedFile);
    }

    /** 兼容旧调用：非敏感文件。 */
    public FileResponse confirmFileUpload(String fileUrl, String filePath, String originalName, String businessType,
                                          String businessId, Long uploaderId, String uploaderName, Long fileSize) {
        return confirmFileUpload(fileUrl, filePath, originalName, businessType, businessId,
                uploaderId, uploaderName, fileSize, false);
    }

    /** 预签名下载链接的有效期：10 分钟。刻意取短——链接一旦生成就是"谁拿到谁能读"。 */
    private static final long DOWNLOAD_URL_TTL_SECONDS = 600;

    /**
     * 取文件的下载链接。
     *
     * <p>非敏感文件直接给公开地址（本来就能直接访问，包一层没有意义）；敏感文件当场签发一个
     * 限时预签名 URL。调用方（控制器）必须是 ADMIN——这是"含密钥的文档"唯一的读取入口。
     */
    public DownloadUrlResponse getDownloadUrl(Long id) {
        FileRecord file = fileRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("文件", "id", id));

        boolean sensitive = Boolean.TRUE.equals(file.getSensitive());
        if (!sensitive) {
            return new DownloadUrlResponse(file.getFileUrl(), false, null);
        }

        String url = aliOssUtil.generatePresignedDownloadUrl(file.getFilePath(), true, DOWNLOAD_URL_TTL_SECONDS);
        return new DownloadUrlResponse(url, true, DOWNLOAD_URL_TTL_SECONDS);
    }

    public List<FileResponse> getFilesByBusinessType(String businessType) {
        return fileRepository.findByBusinessType(businessType).stream()
                .map(FileResponse::fromEntity)
                .collect(Collectors.toList());
    }

    public List<FileResponse> getFilesByBusinessTypeAndId(String businessType, String businessId) {
        return fileRepository.findByBusinessTypeAndBusinessId(businessType, businessId).stream()
                .map(FileResponse::fromEntity)
                .collect(Collectors.toList());
    }

    public FileResponse getFileById(Long id) {
        FileRecord file = fileRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("文件", "id", id));
        return FileResponse.fromEntity(file);
    }

    @Transactional
    public void deleteFile(Long id) {
        FileRecord file = fileRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("文件", "id", id));

        // DB 先行：删除失败则整体回滚且不触碰 OSS；成功则在事务提交后再删 OSS 对象
        try {
            fileRepository.deleteById(id);
        } catch (Exception e) {
            log.error("File DB delete failed for id={}: {}", id, e.getMessage());
            throw new BusinessException("文件删除失败，请稍后重试");
        }
        ossCleanupService.afterCommitDelete(file.getFilePath(), Boolean.TRUE.equals(file.getSensitive()));
    }

    public Page<FileResponse> listAllFiles(int page, int size, String search, String type) {
        Pageable pageable = PageRequest.of(QueryGuard.page(page), QueryGuard.size(size), Sort.by("createdAt").descending()) /* OP-44 */;
        String keyword = normalizeSearch(search);
        boolean hasType = type != null && !type.isBlank() && !type.equals("all");

        // 搜索下沉到 DB（LIKE 分页查询），避免“先取当前页再内存过滤”导致跨页命中丢失、total 失真
        Page<FileRecord> result;
        if (hasType && keyword != null) {
            result = fileRepository.searchByBusinessTypeAndKeyword(type, keyword, pageable);
        } else if (hasType) {
            result = fileRepository.findByBusinessType(type, pageable);
        } else if (keyword != null) {
            result = fileRepository.searchByKeyword(keyword, pageable);
        } else {
            result = fileRepository.findAll(pageable);
        }

        return result.map(FileResponse::fromEntity);
    }

    private String normalizeSearch(String search) {
        if (search == null || search.isBlank()) {
            return null;
        }
        // OP-44：转义 LIKE 通配符（配合 FileRepository 的 ESCAPE '\'）——此前 `%%%` 会全表扫描放大
        return escapeLike(search.toLowerCase());
    }

    /** LIKE 通配符转义：%/_/反斜杠按字面量匹配。 */
    private String escapeLike(String keyword) {
        return keyword.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }

    private void validateFile(MultipartFile file, String businessType) {
        if (file == null || file.isEmpty()) {
            throw new BusinessException("文件不能为空");
        }
        validateFileMeta(file.getOriginalFilename(), file.getSize(), businessType);
        validateMagicNumber(file);
    }

    /**
     * 魔数校验：扩展名与 Content-Type 都是客户端说了算，仅按后缀白名单挡不住
     * "把可执行文件改名成 .jpg"这类上传。此处读真实文件头，与后缀声明的家族比对。
     *
     * <p>只在服务端能拿到字节的路径（multipart 上传）可用。presign/confirm 是客户端直传 OSS，
     * 服务端没有字节流，无法在这一层校验——它们依赖 confirm 阶段的对象存在性 + 大小复核，
     * 以及业务侧不对公开 bucket 暴露可执行后缀（见 OP-48 遗留：私有 bucket + 预签名下载）。
     */
    private void validateMagicNumber(MultipartFile file) {
        String suffix = getFileSuffix(file.getOriginalFilename());
        if (!FileMagicValidator.hasSignature(suffix)) {
            return; // txt 等无固定文件头，交由扩展名白名单负责
        }

        byte[] header;
        try (InputStream in = file.getInputStream()) {
            header = in.readNBytes(HEADER_LENGTH);
        } catch (IOException e) {
            // 读不出文件头属环境问题，不应因此拒绝合法上传——记录后放行，避免误杀
            log.warn("读取文件头失败，跳过魔数校验: {}", e.getMessage());
            return;
        }

        if (!FileMagicValidator.matches(suffix, header)) {
            throw new BusinessException("文件内容与扩展名不匹配: ." + suffix);
        }
    }

    /**
     * 按 businessType 校验「文件名后缀 + 大小」白名单，
     * 供 uploadFile 与 confirmFileUpload 共用（confirm 之前完全绕过此规则）。
     */
    private void validateFileMeta(String originalName, Long fileSize, String businessType) {
        if (originalName == null || originalName.trim().isEmpty()) {
            throw new BusinessException("文件名不能为空");
        }

        String suffix = getFileSuffix(originalName).toLowerCase();

        Set<String> allowedTypes;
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
                Set<String> allTypes = new HashSet<>();
                allTypes.addAll(ALLOWED_IMAGE_TYPES);
                allTypes.addAll(ALLOWED_VIDEO_TYPES);
                allTypes.addAll(ALLOWED_DOC_TYPES);
                allowedTypes = allTypes;
                maxSize = MAX_IMAGE_SIZE;
        }

        if (!allowedTypes.contains(suffix)) {
            throw new BusinessException("不支持的文件类型: " + suffix + "，支持类型: " + String.join(", ", allowedTypes));
        }

        if (fileSize != null && fileSize > maxSize) {
            throw new BusinessException("文件大小超过限制: " + fileSize / 1024 / 1024 + "MB，最大允许: " + maxSize / 1024 / 1024 + "MB");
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
        Map<String, String> contentTypes = new HashMap<>();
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
