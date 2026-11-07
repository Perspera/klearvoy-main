package com.klearvoy.service;

import com.klearvoy.common.LikePattern;
import com.klearvoy.common.QueryGuard;
import com.klearvoy.common.StableSort;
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
import com.klearvoy.util.FileMagicValidator;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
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
    private final ProductImageRepository productImageRepository;
    private final AliOssUtil aliOssUtil;
    private final OssCleanupService ossCleanupService;

    // 与 ProductService 同一套「本桶对象键」规则（相对键 / 本桶 URL）——
    // 判断文件是否仍被产品图引用时必须两边收成同一个 key，否则 URL 与相对键会被当成两个对象。
    @org.springframework.beans.factory.annotation.Value("${aliyun.oss.bucket-name}")
    private String ossBucketName;
    @org.springframework.beans.factory.annotation.Value("${aliyun.oss.endpoint}")
    private String ossEndpoint;

    /**
     * 对齐 {@code files.original_name} 的 varchar(500)。按原始字符串计长，不先 trim、
     * 不先做 LIKE 转义：转义会把 {@code %} 变长，用空格把关键词垫过上限同样拒绝。
     */
    private static final int MAX_SEARCH_LENGTH = 500;

    // 扩展名与大小只认下面这组常量。system_settings 的 upload_allowed_types / upload_max_size_mb
    // 没有读取方，batchUpdate 会拒绝写回；不要改成从 SystemSettingService 加载。
    private static final Set<String> ALLOWED_IMAGE_TYPES = Set.of("jpg", "jpeg", "png", "gif", "webp");
    private static final Set<String> ALLOWED_VIDEO_TYPES = Set.of("mp4", "avi", "mov", "wmv", "flv");
    private static final Set<String> ALLOWED_DOC_TYPES = Set.of("pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt");
    private static final long MAX_IMAGE_SIZE = 10 * 1024 * 1024; // 10MB
    private static final long MAX_VIDEO_SIZE = 500 * 1024 * 1024; // 500MB
    private static final long MAX_DOC_SIZE = 50 * 1024 * 1024; // 50MB

    /** {@code files.original_name} 是 varchar(500)。浏览器文件框限制不了文件名长度。 */
    private static final int MAX_ORIGINAL_NAME_LENGTH = 500;

    /**
     * 读取文件头的字节数。16 字节足以覆盖本类登记的全部签名
     * （最长的是 WMV 的 ASF GUID，恰好 16 字节）。
     */
    private static final int HEADER_LENGTH = 16;

    /** 批量上传单次文件数上限：防止一次请求把大量 OSS 写入/临时文件堆在同一窗口里。 */
    public static final int MAX_BATCH_FILES = 20;

    /**
     * 按业务类型列表的硬上限（该端点没有分页参数，保持既有响应形状为 List 的同时限制行数）。
     * 产品图库单业务类型超过 200 张属异常场景，按创建时间倒序取最近的 200 条即可满足后台查看。
     */
    private static final int MAX_FILES_PER_BUSINESS_QUERY = 200;

    /** 上传业务类型白名单，与 {@code AliOssUtil.BUSINESS_PATH_MAP} 的键一致。 */
    private static final Set<String> ALLOWED_BUSINESS_TYPES =
            Set.of("avatar", "products", "videos", "document");

    /** 对齐 {@code files.business_type} 的 varchar(50)，避免超长值进 SQL / 回显。 */
    private static final int MAX_BUSINESS_TYPE_LENGTH = 50;

    /** 对齐 {@code files.business_id} 的 varchar(100)。 */
    private static final int MAX_BUSINESS_ID_LENGTH = 100;

    // OP-35：OSS 上传不再持有 DB 事务——此前 @Transactional 包住整个 putObject（最大 500MB），
    // 大文件上传期间长时间占用 Hikari 连接，3-4 个并发大视频即可拖垮全部 DB 操作。
    // 现在的顺序：先传 OSS（无事务）→ repository.save 自带的单条短事务落库 → 落库失败
    // 立即 deleteQuietly 清理已上传对象（无事务可回滚，须显式兜底防孤儿）。
    public FileResponse uploadFile(MultipartFile file, String businessType, String businessId,
                                   Long uploaderId, String uploaderName, boolean sensitive) {
        validateFile(file, businessType);
        validateSensitivity(businessType, sensitive);
        // KV-04：business_id 是 varchar(100)。超长写入本来就会 400，但会落到「数据冲突」
        // 的兜底文案；提前拒绝，文案才能说清是哪一项超了。空串维持可空。
        if (businessId != null && businessId.length() > MAX_BUSINESS_ID_LENGTH) {
            throw new BusinessException("业务 ID 不能超过 " + MAX_BUSINESS_ID_LENGTH + " 字");
        }

        String originalName = file.getOriginalFilename();
        String suffix = getFileSuffix(originalName);

        AliOssUtil.UploadResult uploaded;
        try {
            // 敏感文件 fileUrl 为 null——私有 bucket 的对象没有可公开访问的地址，
            // 落库一个"看起来能点开"的 URL 只会让人误以为它是公开的。
            // 无论敏感与否，uploaded.objectName() 都是 putObject 实际使用的对象 key，
            // 落库的 file_path 必须原样用它（见 AliOssUtil.UploadResult 的说明）。
            uploaded = aliOssUtil.upload(file, businessType, sensitive);
        } catch (OssNotConfiguredException e) {
            // 配置缺失**不是**"上传失败"，别把它压成 400「请稍后重试」：① 它不是客户端错误，
            // 报 400 会让 5xx 告警看不到这条（而它每次都必然发生，量还不小）；② 文案让运营反复
            // 重试同一个注定失败的上传。放它上去落到兜底 500 + log.error，日志里就是可执行的修法。
            throw e;
        } catch (Exception e) {
            // OP-47：内部细节（OSS SDK 异常）只入日志，客户端拿到脱敏后的固定文案
            log.error("OSS upload failed for businessType={} sensitive={}: {}", businessType, sensitive, e.getMessage());
            throw new BusinessException("文件上传失败，请稍后重试");
        }

        FileRecord fileEntity = new FileRecord();
        fileEntity.setOriginalName(originalName);
        // file_path 必须与 putObject 的对象名**逐字相同**，file_name 取它的 basename。
        // 此前两者由两次独立的 generateFileName() 生成（这里一次、upload() 内部一次），
        // file_path 成了"幻影名"：按它删除删的是不存在的对象（真实对象永不被删）、
        // 按它签预签名下载得到 404。详见 AliOssUtil.UploadResult。
        fileEntity.setFileName(baseName(uploaded.objectName()));
        fileEntity.setFileUrl(uploaded.fileUrl());
        fileEntity.setFilePath(uploaded.objectName());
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
            ossCleanupService.deleteQuietly(uploaded.objectName(), sensitive);
            log.error("File record save failed after OSS upload, cleaned {}: {}", uploaded.objectName(), e.getMessage());
            throw new BusinessException("文件上传失败，请稍后重试");
        }
    }

    /**
     * 取对象 key 的 basename（{@code file_name} 落库的就是它）。
     *
     * <p>刻意从 {@code upload()} 回传的 {@code objectName} 派生，而不是再生成一次——
     * 只有"同一份对象名派生"才能保证 {@code file_name} 与 {@code file_path} 指向同一对象。
     */
    private static String baseName(String objectKey) {
        if (objectKey == null) {
            return null;
        }
        int slash = objectKey.lastIndexOf('/');
        return slash >= 0 ? objectKey.substring(slash + 1) : objectKey;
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
     * dev 环境（OSS 未配置**且显式开了** {@code app.oss.mock-enabled}）跳过第二条，保持 mock 流程
     * 可用；未开开关时根本走不到这里——{@code upload} 会先抛 {@code OssNotConfiguredException}。
     */
    private void validateSensitivity(String businessType, boolean sensitive) {
        if (!sensitive) {
            return;
        }
        if (!"document".equals(businessType)) {
            throw new BusinessException("只有文档类文件可以标记为敏感");
        }
        if (aliOssUtil.isConfigured() && !aliOssUtil.hasPrivateBucket()) {
            // 中性措辞：hasPrivateBucket() 为 false 有两种原因——没配、或与公共桶配成同一个，
            // 文案不能只说"未配置"（同名时会把排查方向带偏）。
            throw new BusinessException("未配置可用的私有存储，无法上传敏感文档，请联系管理员");
        }
    }

    /**
     * 批量上传：不持有跨整批的外层事务——每个文件独立提交（逐文件失败不影响其他文件，
     * 避免大批量文件期间长时间占用事务/连接）。失败清单返回给调用方。
     */
    public BatchUploadResponse batchUpload(List<MultipartFile> files, String businessType, String businessId,
                                           Long uploaderId, String uploaderName, boolean sensitive) {
        if (files == null || files.isEmpty()) {
            throw new BusinessException("请选择要上传的文件");
        }
        // 上限在 controller 也校验一次（避免无效请求先耗配额）；这里保留同一判据，
        // 让直接调用 service 的内部路径（测试/定时任务）同样受约束。
        if (files.size() > MAX_BATCH_FILES) {
            throw new BusinessException("单次批量上传最多 " + MAX_BATCH_FILES + " 个文件");
        }

        List<FileResponse> successFiles = new ArrayList<>();
        List<String> failFiles = new ArrayList<>();

        for (MultipartFile file : files) {
            try {
                FileResponse response = uploadFile(file, businessType, businessId, uploaderId, uploaderName, sensitive);
                successFiles.add(response);
            } catch (Exception e) {
                // 失败原因（OSS SDK / 存储异常原文）只进日志；对外只回固定文案，
                // 否则异常里的 endpoint / bucket / 对象键会经批量响应泄漏给调用方。
                log.error("批量上传单个文件失败 file={}: {}", file.getOriginalFilename(), e.getMessage(), e);
                failFiles.add(file.getOriginalFilename() + ": 上传失败，请稍后重试");
            }
        }

        return new BatchUploadResponse(successFiles.size(), failFiles.size(), successFiles, failFiles);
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

    /**
     * 按业务类型查文件。
     *
     * <p><b>{@code includeSensitive} 由控制器按调用者角色决定并显式传入</b>——本方法刻意不依赖
     * {@code SecurityContextHolder}：与 {@code AliOssUtil.upload(…, sensitive)} 同一取舍，
     * 少传一个参数就**编译不过**，好过让没有安全上下文的调用方（单测 / 定时任务 / 异步线程 /
     * 将来新增的内部调用）静默落到某个默认分支——而这个默认值只能是"隐藏"或"显示"，两种都有害。
     *
     * <p>过滤放在 Service 而不是 Repository：查询本身仍返回该业务类型的全部行，
     * "谁能看"是授权决策，与"取哪些行"是两件事，混进 SQL 会让授权规则散进查询层。
     */
    public List<FileResponse> getFilesByBusinessType(String businessType, boolean includeSensitive) {
        // 端点没有分页参数（响应是 List），但查询必须封顶：某个业务类型下的文件数没有上界，
        // 全量返回会让单次请求读完整张 files 子集并把它们全部序列化。取最近 200 条，
        // 排序与后台列表同口径（createdAt 倒序 + id 兜底，见 StableSort）。
        Pageable pageable = PageRequest.of(0, MAX_FILES_PER_BUSINESS_QUERY,
                StableSort.descending("createdAt"));
        return fileRepository.findByBusinessType(businessType, pageable).stream()
                .filter(f -> includeSensitive || !Boolean.TRUE.equals(f.getSensitive()))
                .map(FileResponse::fromEntity)
                .collect(Collectors.toList());
    }

    /**
     * 按业务类型 + 业务 ID 查文件。
     *
     * <p>过滤逻辑必须与 {@link #getFilesByBusinessType(String, boolean)} **一致**：
     * 控制器在 {@code businessId} 非空时走的是本方法，只在另一个方法上加过滤会留下一条
     * "带上 {@code &businessId=x} 就绕过"的路径。
     */
    public List<FileResponse> getFilesByBusinessTypeAndId(String businessType, String businessId,
                                                          boolean includeSensitive) {
        Pageable pageable = PageRequest.of(0, MAX_FILES_PER_BUSINESS_QUERY,
                StableSort.descending("createdAt"));
        return fileRepository.findByBusinessTypeAndBusinessId(businessType, businessId, pageable).stream()
                .filter(f -> includeSensitive || !Boolean.TRUE.equals(f.getSensitive()))
                .map(FileResponse::fromEntity)
                .collect(Collectors.toList());
    }

    /**
     * 按 id 查文件。
     *
     * <p>非管理员查敏感文件时按**"不存在"**处理（404），而不是 403：403 等于确认
     * "这个 id 确实存在、而且是一条敏感文档"，把 {@link #getFilesByBusinessType} 那里刚堵上的
     * 枚举面从"列表"挪到"逐 id 试探"——攻击者只要遍历 id 就能把敏感文档的 id 集合重建出来。
     * 404 让"不存在"与"存在但你看不到"两种响应不可区分，才真正收口。
     */
    public FileResponse getFileById(Long id, boolean includeSensitive) {
        FileRecord file = fileRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("文件", "id", id));
        if (!includeSensitive && Boolean.TRUE.equals(file.getSensitive())) {
            throw new ResourceNotFoundException("文件", "id", id);
        }
        return FileResponse.fromEntity(file);
    }

    @Transactional
    public void deleteFile(Long id) {
        FileRecord file = fileRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("文件", "id", id));

        // KV-27：文件库里的图片可能仍被产品图引用（上传产品图会同时建 files 行 + product_images 行）。
        // 直接删 files 行 + OSS 对象之后，产品详情/列表图会变成死链，且没有任何提示。
        // 先按与删除相同的对象键规则比对；仍被引用就 400，让操作者先去产品里移除。
        // KV-44：先按对象键的文件名收窄候选，避免每次删除都把全表 product_images 载入 JVM。
        String objectKey = ProductService.toPublicBucketObjectKey(file.getFilePath(), ossBucketName, ossEndpoint);
        if (objectKey != null) {
            String fileName = objectKey.substring(objectKey.lastIndexOf('/') + 1);
            List<String> candidatePaths = fileName.isEmpty()
                    ? productImageRepository.findAllImagePaths()
                    : productImageRepository.findImagePathsContaining(LikePattern.escape(fileName));
            long used = 0;
            for (String path : candidatePaths) {
                if (objectKey.equals(ProductService.toPublicBucketObjectKey(path, ossBucketName, ossEndpoint))) {
                    used++;
                }
            }
            if (used > 0) {
                throw new BusinessException("该文件仍被 " + used + " 张产品图引用，请先在对应产品中移除后再删除");
            }
        }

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
        Pageable pageable = PageRequest.of(QueryGuard.page(page), QueryGuard.size(size), StableSort.descending("createdAt")) /* OP-44 / OP-95 */;
        String keyword = normalizeSearch(search);
        boolean hasType = type != null && !type.isBlank() && !type.equals("all");

        // KV-01：type 是 businessType 等值查询，不是 MIME 分组。只接受上传时真正会写入的
        // 四种业务类型；任意串/超长串不进 SQL。页面下拉已与这组值对齐。
        if (hasType) {
            if (type.length() > MAX_BUSINESS_TYPE_LENGTH) {
                throw new BusinessException("业务类型不能超过 " + MAX_BUSINESS_TYPE_LENGTH + " 个字符");
            }
            if (!ALLOWED_BUSINESS_TYPES.contains(type)) {
                throw new BusinessException("不支持的业务类型: " + type
                        + "，只允许 " + String.join(", ", ALLOWED_BUSINESS_TYPES));
            }
        }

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
        if (search != null && search.length() > MAX_SEARCH_LENGTH) {
            throw new BusinessException("搜索关键字不能超过 " + MAX_SEARCH_LENGTH + " 个字符");
        }
        if (search == null || search.isBlank()) {
            return null;
        }
        // OP-44：转义 LIKE 通配符（配合 FileRepository 的 ESCAPE '!'，见 LikePattern）——此前 `%%%` 会全表扫描放大
        return LikePattern.escape(search.toLowerCase());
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
     * <p>只在服务端能拿到字节的路径（multipart 上传）可用；上传一律经此路径落库，
     * 不存在绕过该层的直传入口（OSS 直传端点已删除）。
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
            // 读不出文件头就**无法完成**魔数校验。此前记录后放行（fail-open）：
            // 任何能让读取失败的条件（临时目录异常、超大文件 IO 中断）都会自动跳过校验，
            // 等于把"内容与扩展名不匹配"的防线交给客户端。改为 fail-closed：拒绝并提示重试。
            // 例外是 txt 等无固定签名的类型——它们在前面已直接 return，本来就不读文件头。
            log.error("读取文件头失败，拒绝本次上传（无法完成魔数校验）: {}", e.getMessage());
            throw new BusinessException("无法读取文件内容，请重新上传");
        }

        if (!FileMagicValidator.matches(suffix, header)) {
            throw new BusinessException("文件内容与扩展名不匹配: ." + suffix);
        }
    }

    /**
     * 按 businessType 校验「文件名后缀 + 大小」白名单，供 uploadFile 使用。
     */
    private void validateFileMeta(String originalName, Long fileSize, String businessType) {
        if (originalName == null || originalName.trim().isEmpty()) {
            throw new BusinessException("文件名不能为空");
        }
        // 超长要在魔数校验之前拒绝。否则合法后缀和体积会放行，写 original_name 时
        // 撞上 varchar(500)，对外只剩笼统的数据冲突。
        if (originalName.length() > MAX_ORIGINAL_NAME_LENGTH) {
            throw new BusinessException("文件名不能超过 " + MAX_ORIGINAL_NAME_LENGTH + " 字");
        }
        if (businessType == null || businessType.isBlank()) {
            throw new BusinessException("业务类型不能为空");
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
                // 此前未知 businessType 落到「所有类型都允许 + 按图片 10MB」的兜底白名单：
                // 客户端传任意字符串就能绕开按业务收紧的类型/大小（例如给 avatar 传 400MB 视频）。
                // 白名单必须封闭：只接受 AliOssUtil 真正有路径映射的四种业务类型。
                throw new BusinessException("不支持的业务类型: " + businessType
                        + "，只允许 " + String.join(", ", ALLOWED_BUSINESS_TYPES));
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
}
