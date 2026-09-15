package com.klearvoy.util;

import com.aliyun.oss.OSS;
import com.aliyun.oss.OSSClientBuilder;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.util.Date;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

@Slf4j
@Component
public class AliOssUtil {

    @Value("${aliyun.oss.endpoint}")
    private String endpoint;

    @Value("${aliyun.oss.bucket-name}")
    private String bucketName;

    /**
     * 私有 bucket（可选）。含密钥/凭据的文档必须放这里——OSS 的 ACL 是**桶级**的，
     * 公共读桶里换个前缀并不能让对象变私有：只要 URL 被知道（转发、日志、浏览器历史）
     * 就永久可读。只有独立私有桶 + 预签名下载才真正收得回来。
     * 未配置时（留空）敏感文件的上传会被拒绝，而不是悄悄存进公共桶。
     */
    @Value("${aliyun.oss.private-bucket-name:}")
    private String privateBucketName;

    @Value("${aliyun.oss.access-key-id}")
    private String accessKeyId;

    @Value("${aliyun.oss.access-key-secret}")
    private String accessKeySecret;

    private OSS ossClient;

    @PostConstruct
    public void init() {
        if (isConfigured()) {
            this.ossClient = new OSSClientBuilder().build(endpoint, accessKeyId, accessKeySecret);
            log.info("OSS client initialized for bucket: {}", bucketName);
            if (hasPrivateBucket()) {
                log.info("OSS private bucket configured: {}", privateBucketName);
            } else {
                log.warn("未配置私有 bucket（aliyun.oss.private-bucket-name）——敏感文档的上传将被拒绝");
            }
        } else {
            log.warn("OSS not configured — running in development mode with mock URLs");
        }
    }

    @PreDestroy
    public void destroy() {
        if (ossClient != null) {
            ossClient.shutdown();
        }
    }

    /** OSS 是否已配置（未配置时服务层应跳过真实 OSS 校验，保持 dev mock 流程可用）。对服务层公开。 */
    public boolean isConfigured() {
        // OP-47：同时排除 application.yml 的 your-access-key-id 形态占位符——
        // 此前占位符会被判定为"已配置"，客户端拿垃圾凭据初始化后所有 OSS 调用失败。
        return accessKeyId != null && !accessKeyId.isEmpty()
            && !accessKeyId.startsWith("${")
            && !accessKeyId.startsWith("your-")
            && accessKeySecret != null && !accessKeySecret.isEmpty()
            && !accessKeySecret.startsWith("${")
            && !accessKeySecret.startsWith("your-");
    }

    private OSS getClient() {
        if (ossClient == null) {
            throw new IllegalStateException("OSS client is not configured");
        }
        return ossClient;
    }

    /** 是否配置了私有 bucket（占位符不算）。 */
    public boolean hasPrivateBucket() {
        return privateBucketName != null && !privateBucketName.isBlank()
            && !privateBucketName.startsWith("${")
            && !privateBucketName.startsWith("your-");
    }

    /**
     * 按是否敏感解析目标 bucket。
     *
     * <p>敏感但未配置私有桶时**抛异常**而不是回退到公共桶——静默降级会让"以为存进了私有区"
     * 的文件实际对全网可读，这比上传失败危险得多。
     */
    public String resolveBucket(boolean sensitive) {
        if (!sensitive) {
            return bucketName;
        }
        if (!hasPrivateBucket()) {
            throw new IllegalStateException("敏感文件需要配置私有 bucket（aliyun.oss.private-bucket-name）");
        }
        return privateBucketName;
    }

    /**
     * 业务类型到存储路径的映射
     */
    private static final Map<String, String> BUSINESS_PATH_MAP = new HashMap<>();

    static {
        BUSINESS_PATH_MAP.put("avatar", "images/avatar/");
        BUSINESS_PATH_MAP.put("products", "images/products/");
        BUSINESS_PATH_MAP.put("videos", "videos/products/");
        BUSINESS_PATH_MAP.put("document", "files/document/");
    }

    /**
     * 根据业务类型获取存储路径
     */
    public String getBasePath(String businessType) {
        return BUSINESS_PATH_MAP.getOrDefault(businessType, "files/other/");
    }

    /**
     * 生成唯一文件名
     */
    public String generateFileName(String originalName) {
        String suffix = "";
        if (originalName != null && originalName.contains(".")) {
            suffix = originalName.substring(originalName.lastIndexOf("."));
        }
        return UUID.randomUUID().toString().replace("-", "") + suffix;
    }

    /**
     * 上传文件到 OSS。
     *
     * @param sensitive 是否敏感（含密钥/凭据的文档）。敏感文件写入私有 bucket，且**不返回 URL**——
     *                  返回值只在非敏感时是可直接访问的公开地址，敏感时为 null。调用方据此决定
     *                  是否落库 fileUrl；敏感文件一律走鉴权后的预签名下载。
     */
    public String upload(MultipartFile file, String businessType, boolean sensitive) throws IOException {
        String originalName = file.getOriginalFilename();
        String fileName = generateFileName(originalName);
        String objectName = getBasePath(businessType) + fileName;

        if (!isConfigured()) {
            log.warn("OSS not configured, returning mock URL for development");
            return sensitive ? null : "https://mock-oss.example.com/" + bucketName + "/" + objectName;
        }

        getClient().putObject(resolveBucket(sensitive), objectName, file.getInputStream());
        return sensitive ? null : "https://" + bucketName + "." + endpoint + "/" + objectName;
    }

    /** 兼容旧调用：非敏感上传。 */
    public String upload(MultipartFile file, String businessType) throws IOException {
        return upload(file, businessType, false);
    }

    /**
     * 上传文件到OSS（指定文件名）
     */
    public String upload(InputStream inputStream, String businessType, String fileName) {
        String objectName = getBasePath(businessType) + fileName;

        if (!isConfigured()) {
            log.warn("OSS not configured, returning mock URL for development");
            return "https://mock-oss.example.com/" + bucketName + "/" + objectName;
        }

        getClient().putObject(bucketName, objectName, inputStream);
        return "https://" + bucketName + "." + endpoint + "/" + objectName;
    }

    /**
     * 生成预签名上传URL（前端直传）
     *
     * @param businessType 业务类型
     * @param fileName 原始文件名
     * @param expirationSeconds 有效期（秒）
     * @return 预签名URL和相关信息
     */
    public Map<String, String> generatePresignedUrl(String businessType, String fileName, long expirationSeconds) {
        String storageFileName = generateFileName(fileName);
        String objectName = getBasePath(businessType) + storageFileName;
        String fileUrl = "https://" + bucketName + "." + endpoint + "/" + objectName;

        if (!isConfigured()) {
            log.warn("OSS not configured, returning mock URL for development");
            Map<String, String> result = new HashMap<>();
            result.put("uploadUrl", "https://mock-oss.example.com/upload/" + objectName);
            result.put("fileUrl", fileUrl);
            result.put("filePath", objectName);
            result.put("fileName", storageFileName);
            result.put("expirationSeconds", String.valueOf(expirationSeconds));
            return result;
        }

        Date expiration = new Date(System.currentTimeMillis() + expirationSeconds * 1000);
        URL url = getClient().generatePresignedUrl(bucketName, objectName, expiration);

        Map<String, String> result = new HashMap<>();
        result.put("uploadUrl", url.toString());
        result.put("fileUrl", fileUrl);
        result.put("filePath", objectName);
        result.put("fileName", storageFileName);
        result.put("expirationSeconds", String.valueOf(expirationSeconds));
        return result;
    }

    /**
     * 删除 OSS 文件。敏感文件在私有 bucket，必须带上标记，否则会去公共桶里找同名对象——
     * 找不到就"删除成功"，而私有桶里的真身一直留着。
     */
    public void delete(String filePath, boolean sensitive) {
        if (!isConfigured()) {
            log.warn("OSS not configured, skipping delete for development");
            return;
        }

        getClient().deleteObject(resolveBucket(sensitive), filePath);
    }

    /** 兼容旧调用：非敏感文件。 */
    public void delete(String filePath) {
        delete(filePath, false);
    }

    /** 检查文件是否存在（敏感文件查私有 bucket）。 */
    public boolean exists(String filePath, boolean sensitive) {
        if (!isConfigured()) {
            log.warn("OSS not configured, returning false for development");
            return false;
        }

        return getClient().doesObjectExist(resolveBucket(sensitive), filePath);
    }

    /** 兼容旧调用：非敏感文件。 */
    public boolean exists(String filePath) {
        return exists(filePath, false);
    }

    /**
     * 获取文件大小。OP-48：此前用 getObject 打开流且从不关闭——每次 confirm 泄漏一个
     * OSS HTTP 连接；改用 getObjectMetadata（HEAD 请求），无流需要管理。
     */
    public Long getFileSize(String filePath, boolean sensitive) {
        if (!isConfigured()) {
            log.warn("OSS not configured, returning 0 for development");
            return 0L;
        }

        return getClient().getObjectMetadata(resolveBucket(sensitive), filePath).getContentLength();
    }

    /** 兼容旧调用：非敏感文件。 */
    public Long getFileSize(String filePath) {
        return getFileSize(filePath, false);
    }

    /**
     * 生成**下载**用的预签名 URL（GET）。
     *
     * <p>与 {@link #generatePresignedUrl} 的区别：那个是给客户端直传用的（会新生成一个
     * UUID 文件名，语义是"上传到哪"）；这个针对**已存在**的对象，语义是"限时读一次"。
     *
     * <p>有效期刻意取短（默认 10 分钟）——预签名 URL 一旦生成就是"谁拿到谁能读"，
     * 它出现在浏览器历史、日志、Referer 里的概率不低。
     */
    public String generatePresignedDownloadUrl(String filePath, boolean sensitive, long expirationSeconds) {
        if (!isConfigured()) {
            log.warn("OSS not configured, returning mock download URL for development");
            return "https://mock-oss.example.com/" + resolveBucketForMock(sensitive) + "/" + filePath;
        }

        Date expiration = new Date(System.currentTimeMillis() + expirationSeconds * 1000);
        URL url = getClient().generatePresignedUrl(resolveBucket(sensitive), filePath, expiration);
        return url.toString();
    }

    /** dev mock 模式下也要如实反映目标桶，便于日志里看出敏感文件本该去哪。 */
    private String resolveBucketForMock(boolean sensitive) {
        return sensitive ? (hasPrivateBucket() ? privateBucketName : "<未配置私有桶>") : bucketName;
    }
}
