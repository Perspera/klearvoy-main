package com.klearvoy.util;

import com.aliyun.oss.OSS;
import com.aliyun.oss.OSSClientBuilder;
import com.aliyun.oss.model.OSSObject;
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

    /**
     * 业务类型到存储路径的映射
     */
    private static final Map&lt;String, String&gt; BUSINESS_PATH_MAP = new HashMap&lt;&gt;();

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
        if (originalName != null &amp;&amp; originalName.contains(".")) {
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

        OSS ossClient = new OSSClientBuilder().build(endpoint, accessKeyId, accessKeySecret);
        try {
            ossClient.putObject(bucketName, objectName, file.getInputStream());
            return "https://" + bucketName + "." + endpoint + "/" + objectName;
        } finally {
            ossClient.shutdown();
        }
    }

    /**
     * 上传文件到OSS（指定文件名）
     */
    public String upload(InputStream inputStream, String businessType, String fileName) {
        String objectName = getBasePath(businessType) + fileName;

        OSS ossClient = new OSSClientBuilder().build(endpoint, accessKeyId, accessKeySecret);
        try {
            ossClient.putObject(bucketName, objectName, inputStream);
            return "https://" + bucketName + "." + endpoint + "/" + objectName;
        } finally {
            ossClient.shutdown();
        }
    }

    /**
     * 生成预签名上传URL（前端直传）
     *
     * @param businessType 业务类型
     * @param fileName 原始文件名
     * @param expirationSeconds 有效期（秒）
     * @return 预签名URL和相关信息
     */
    public Map&lt;String, String&gt; generatePresignedUrl(String businessType, String fileName, long expirationSeconds) {
        String storageFileName = generateFileName(fileName);
        String objectName = getBasePath(businessType) + storageFileName;

        Date expiration = new Date(System.currentTimeMillis() + expirationSeconds * 1000);

        OSS ossClient = new OSSClientBuilder().build(endpoint, accessKeyId, accessKeySecret);
        try {
            URL url = ossClient.generatePresignedUrl(bucketName, objectName, expiration);
            String fileUrl = "https://" + bucketName + "." + endpoint + "/" + objectName;

            Map&lt;String, String&gt; result = new HashMap&lt;&gt;();
            result.put("uploadUrl", url.toString());
            result.put("fileUrl", fileUrl);
            result.put("filePath", objectName);
            result.put("fileName", storageFileName);
            result.put("expirationSeconds", String.valueOf(expirationSeconds));
            return result;
        } finally {
            ossClient.shutdown();
        }
    }

    /**
     * 删除OSS文件
     */
    public void delete(String filePath) {
        OSS ossClient = new OSSClientBuilder().build(endpoint, accessKeyId, accessKeySecret);
        try {
            ossClient.deleteObject(bucketName, filePath);
        } finally {
            ossClient.shutdown();
        }
    }

    /**
     * 检查文件是否存在
     */
    public boolean exists(String filePath) {
        OSS ossClient = new OSSClientBuilder().build(endpoint, accessKeyId, accessKeySecret);
        try {
            return ossClient.doesObjectExist(bucketName, filePath);
        } finally {
            ossClient.shutdown();
        }
    }

    /**
     * 获取文件大小
     */
    public Long getFileSize(String filePath) {
        OSS ossClient = new OSSClientBuilder().build(endpoint, accessKeyId, accessKeySecret);
        try {
            OSSObject ossObject = ossClient.getObject(bucketName, filePath);
            return ossObject.getObjectMetadata().getContentLength();
        } finally {
            ossClient.shutdown();
        }
    }
}