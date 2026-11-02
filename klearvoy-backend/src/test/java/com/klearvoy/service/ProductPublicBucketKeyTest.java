package com.klearvoy.service;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/**
 * 彻底清除把图片路径收成对象键时，只认配置的公共桶。
 * 外链不能变成「去公共桶删这个 key」，也不能变成「这个 key 还被引用」。
 */
class ProductPublicBucketKeyTest {

    private static final String BUCKET = "klearvoy";
    private static final String ENDPOINT = "oss-cn-guangzhou.aliyuncs.com";
    private static final String KEY = "images/products/a.jpg";

    @Test
    @DisplayName("相对键原样保留（复制产品只抄路径，本来就指本桶）")
    void relativeKeyKept() {
        assertEquals(KEY, ProductService.toPublicBucketObjectKey("  " + KEY + "  ", BUCKET, ENDPOINT));
        assertEquals(KEY, ProductService.toPublicBucketObjectKey(KEY, "your-bucket-name", ENDPOINT));
    }

    @Test
    @DisplayName("本桶虚拟主机 URL 收成对象键：忽略大小写、默认端口、查询串和 fragment")
    void ownBucketUrlBecomesKey() {
        assertEquals(KEY, ProductService.toPublicBucketObjectKey(
                "https://klearvoy.oss-cn-guangzhou.aliyuncs.com/" + KEY, BUCKET, ENDPOINT));
        assertEquals(KEY, ProductService.toPublicBucketObjectKey(
                "HTTPS://Klearvoy.OSS-CN-GUANGZHOU.ALIYUNCS.COM/" + KEY + "?x-oss-process=image/resize,w_100#x",
                BUCKET, ENDPOINT));
        assertEquals(KEY, ProductService.toPublicBucketObjectKey(
                "http://klearvoy.oss-cn-guangzhou.aliyuncs.com:443/" + KEY, BUCKET, ENDPOINT));
        assertEquals(KEY, ProductService.toPublicBucketObjectKey(
                "//klearvoy.oss-cn-guangzhou.aliyuncs.com/" + KEY, BUCKET, ENDPOINT));
        assertEquals(KEY, ProductService.toPublicBucketObjectKey(
                "https://evil.example@klearvoy.oss-cn-guangzhou.aliyuncs.com/" + KEY, BUCKET, ENDPOINT));
        assertEquals(KEY, ProductService.toPublicBucketObjectKey(
                "https://klearvoy.oss-cn-guangzhou.aliyuncs.com./" + KEY, "Klearvoy", "https://" + ENDPOINT + "/"));
    }

    @Test
    @DisplayName("外链、别的桶、别的地域、path-style、占位符配置都不产出对象键")
    void foreignOrOtherBucketRejected() {
        assertNull(ProductService.toPublicBucketObjectKey(
                "https://example.com/images/avatar/" + KEY, BUCKET, ENDPOINT));
        assertNull(ProductService.toPublicBucketObjectKey(
                "https://cdn.example/" + KEY, BUCKET, ENDPOINT));
        assertNull(ProductService.toPublicBucketObjectKey(
                "https://example.com/" + KEY, BUCKET, ENDPOINT));
        assertNull(ProductService.toPublicBucketObjectKey(
                "https://other.oss-cn-guangzhou.aliyuncs.com/" + KEY, BUCKET, ENDPOINT));
        assertNull(ProductService.toPublicBucketObjectKey(
                "https://klearvoy.oss-cn-hangzhou.aliyuncs.com/" + KEY, BUCKET, ENDPOINT));
        assertNull(ProductService.toPublicBucketObjectKey(
                "https://notklearvoy.oss-cn-guangzhou.aliyuncs.com/" + KEY, BUCKET, ENDPOINT));
        assertNull(ProductService.toPublicBucketObjectKey(
                "https://klearvoy.oss-cn-guangzhou.aliyuncs.com.evil.com/" + KEY, BUCKET, ENDPOINT));
        assertNull(ProductService.toPublicBucketObjectKey(
                "https://klearvoy.oss-cn-guangzhou.aliyuncs.com@evil.example/" + KEY, BUCKET, ENDPOINT));
        assertNull(ProductService.toPublicBucketObjectKey(
                "https://oss-cn-guangzhou.aliyuncs.com/klearvoy/" + KEY, BUCKET, ENDPOINT));
        assertNull(ProductService.toPublicBucketObjectKey(
                "https://your-bucket-name.oss-cn-guangzhou.aliyuncs.com/" + KEY,
                "your-bucket-name", ENDPOINT));
        assertNull(ProductService.toPublicBucketObjectKey(
                "https://klearvoy.oss-cn-guangzhou.aliyuncs.com/" + KEY, BUCKET, "${OSS_ENDPOINT}"));
        assertNull(ProductService.toPublicBucketObjectKey(
                "ftp://klearvoy.oss-cn-guangzhou.aliyuncs.com/" + KEY, BUCKET, ENDPOINT));
        assertNull(ProductService.toPublicBucketObjectKey(
                "https://klearvoy.oss-cn-guangzhou.aliyuncs.com", BUCKET, ENDPOINT));
        assertNull(ProductService.toPublicBucketObjectKey("   ", BUCKET, ENDPOINT));
        assertNull(ProductService.toPublicBucketObjectKey(null, BUCKET, ENDPOINT));
    }

    @Test
    @DisplayName("对象键大小写保留，百分号解码但不把 .. 折成另一个键")
    void keyBytesStayLiteral() {
        assertEquals("images/products/A+b.jpg", ProductService.toPublicBucketObjectKey(
                "https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/A+b.jpg", BUCKET, ENDPOINT));
        assertEquals("images/../secret.jpg", ProductService.toPublicBucketObjectKey(
                "https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/%2e%2e/secret.jpg", BUCKET, ENDPOINT));
    }
}
