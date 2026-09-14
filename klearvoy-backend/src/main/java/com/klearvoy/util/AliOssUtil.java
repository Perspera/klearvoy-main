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
     * 上传文件到OSS，返回可访问的URL
     */
    public String upload(MultipartFile file, String businessType) throws IOException {
        String originalName = file.getOriginalFilename();
        String fileName = generateFileName(originalName);
        String objectName = getBasePath(businessType) + fileName;

        if (!isConfigured()) {
            log.warn("OSS not configured, returning mock URL for development");
            return "https://mock-oss.example.com/" + bucketName + "/" + objectName;
        }

        getClient().putObject(bucketName, objectName, file.getInputStream());
        return "https://" + bucketName + "." + endpoint + "/" + objectName;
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
     * 删除OSS文件
     */
    public void delete(String filePath) {
        if (!isConfigured()) {
            log.warn("OSS not configured, skipping delete for development");
            return;
        }

        getClient().deleteObject(bucketName, filePath);
    }

    /**
     * 检查文件是否存在
     */
    public boolean exists(String filePath) {
        if (!isConfigured()) {
            log.warn("OSS not configured, returning false for development");
            return false;
        }

        return getClient().doesObjectExist(bucketName, filePath);
    }

    /**
     * 获取文件大小。OP-48：此前用 getObject 打开流且从不关闭——每次 confirm 泄漏一个
     * OSS HTTP 连接；改用 getObjectMetadata（HEAD 请求），无流需要管理。
     */
    public Long getFileSize(String filePath) {
        if (!isConfigured()) {
            log.warn("OSS not configured, returning 0 for development");
            return 0L;
        }

        return getClient().getObjectMetadata(bucketName, filePath).getContentLength();
    }
}
