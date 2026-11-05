package com.klearvoy.util;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 写入口径比彻底清除更严：相对键也必须落在产品前缀下，绝对 URL 还必须是本桶。
 */
class PublicProductImageRefTest {

    private static final String BUCKET = "klearvoy";
    private static final String ENDPOINT = "oss-cn-guangzhou.aliyuncs.com";
    private static final String ORIGIN = "https://" + BUCKET + "." + ENDPOINT + "/";

    @Test
    @DisplayName("空白是没图；相对产品键与本桶产品 URL 接受")
    void acceptsBlankAndOwnProductObjects() {
        assertTrue(PublicProductImageRef.isAcceptedReference(null, BUCKET, ENDPOINT));
        assertTrue(PublicProductImageRef.isAcceptedReference("  ", BUCKET, ENDPOINT));
        assertTrue(PublicProductImageRef.isAcceptedReference(
                "  " + AliOssUtil.PRODUCT_OBJECT_PREFIX + "a.jpg  ", BUCKET, ENDPOINT));
        assertTrue(PublicProductImageRef.isAcceptedReference(
                ORIGIN + "images/products/a.jpg?x-oss-process=image/resize,w_100#x", BUCKET, ENDPOINT));
        assertTrue(PublicProductImageRef.isAcceptedReference(
                "HTTPS://Klearvoy.OSS-CN-GUANGZHOU.ALIYUNCS.COM/images/products/A+b.jpg",
                BUCKET, "https://" + ENDPOINT + "/"));
        // 桶还是占位符时认不出绝对 URL，相对产品键仍然接受。
        assertTrue(PublicProductImageRef.isAcceptedReference(
                "images/products/a.jpg", "your-bucket-name", ENDPOINT));
    }

    @Test
    @DisplayName("其它 host、其它前缀、跳出产品目录的键拒绝")
    void rejectsOtherHostOrPrefix() {
        assertFalse(PublicProductImageRef.isAcceptedReference(
                "https://evil.example/images/products/a.jpg", BUCKET, ENDPOINT));
        assertFalse(PublicProductImageRef.isAcceptedReference(
                "https://cdn.example/images/products/a.jpg", BUCKET, ENDPOINT));
        assertFalse(PublicProductImageRef.isAcceptedReference(
                ORIGIN + "videos/products/a.mp4", BUCKET, ENDPOINT));
        assertFalse(PublicProductImageRef.isAcceptedReference(
                ORIGIN + "files/document/a.pdf", BUCKET, ENDPOINT));
        assertFalse(PublicProductImageRef.isAcceptedReference(
                ORIGIN + "images/avatar/a.jpg", BUCKET, ENDPOINT));
        assertFalse(PublicProductImageRef.isAcceptedReference("videos/products/a.mp4", BUCKET, ENDPOINT));
        assertFalse(PublicProductImageRef.isAcceptedReference("files/document/a.pdf", BUCKET, ENDPOINT));
        assertFalse(PublicProductImageRef.isAcceptedReference("document/a.pdf", BUCKET, ENDPOINT));
        assertFalse(PublicProductImageRef.isAcceptedReference("images/avatar/a.jpg", BUCKET, ENDPOINT));
        assertFalse(PublicProductImageRef.isAcceptedReference("images/products", BUCKET, ENDPOINT));
        assertFalse(PublicProductImageRef.isAcceptedReference("images/products/", BUCKET, ENDPOINT));
        assertFalse(PublicProductImageRef.isAcceptedReference("images/productsabc.jpg", BUCKET, ENDPOINT));
        assertFalse(PublicProductImageRef.isAcceptedReference("/images/products/a.jpg", BUCKET, ENDPOINT));
        assertFalse(PublicProductImageRef.isAcceptedReference(
                "images/products/../videos/products/a.mp4", BUCKET, ENDPOINT));
        assertFalse(PublicProductImageRef.isAcceptedReference(
                ORIGIN + "images/products/%2e%2e/secret.jpg", BUCKET, ENDPOINT));
        assertFalse(PublicProductImageRef.isAcceptedReference(
                "images/products/a.jpg?x=1", BUCKET, ENDPOINT));
        assertFalse(PublicProductImageRef.isAcceptedReference(
                ORIGIN + "images/products/a.jpg", "your-bucket-name", ENDPOINT));
        assertFalse(PublicProductImageRef.isAcceptedReference(
                "//evil.example/images/products/a.jpg", BUCKET, ENDPOINT));
    }
}
