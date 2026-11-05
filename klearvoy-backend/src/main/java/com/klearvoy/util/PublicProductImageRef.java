package com.klearvoy.util;

import com.klearvoy.exception.BusinessException;
import com.klearvoy.service.ProductService;

/**
 * 产品图、新闻封面、案例封面写入时共用的地址口径。
 *
 * <p>只接受两类，而且收成对象键之后必须落在公共桶产品前缀
 * {@link AliOssUtil#PRODUCT_OBJECT_PREFIX} 下面：
 * <ul>
 *   <li>没有 host 的相对键（上传结果里的对象名，以及历史数据里的相对路径）；</li>
 *   <li>host 正好是配置的公共桶虚拟主机的 http(s) URL（{@link AliOssUtil#upload} 写进 fileUrl 的那种）。</li>
 * </ul>
 *
 * <p>空白表示「没图」（创建不带、更新清空封面），接受。其它 host、其它前缀
 * （{@code videos/}、{@code files/document/}、{@code images/avatar/}），以及用 {@code ..}
 * 从产品前缀跳出去的键，一律拒绝。否则前台会把任意 https 当图片直连，彻底清除还会把
 * 无 host 的字符串原样当成公共桶键，删掉文件库仍在用的对象。绝对 URL 的本桶校验挡不住相对键，
 * 所以相对键也要过同一条前缀。
 */
public final class PublicProductImageRef {

    /** 写入被拒绝时的文案。Bean Validation 与服务层抛的是同一句。 */
    public static final String REJECT_MESSAGE = "图片地址只允许本桶产品目录下的对象";

    private PublicProductImageRef() {
    }

    /**
     * {@code null} 与空白接受。其余必须能收成公共桶对象键，且键在产品前缀下。
     * 桶名或 endpoint 还是占位符时认不出本桶，绝对 URL 一律拒绝，相对的产品键仍接受。
     */
    public static boolean isAcceptedReference(String reference, String bucketName, String endpoint) {
        if (reference == null || reference.isBlank()) {
            return true;
        }
        return isProductObjectKey(ProductService.toPublicBucketObjectKey(reference, bucketName, endpoint));
    }

    /** 不接受时抛业务异常。消息与 {@link #REJECT_MESSAGE} 相同，不把用户输入回显进去。 */
    public static void requireAccepted(String reference, String bucketName, String endpoint) {
        if (!isAcceptedReference(reference, bucketName, endpoint)) {
            throw new BusinessException(REJECT_MESSAGE);
        }
    }

    /**
     * 已经按 {@link ProductService#toPublicBucketObjectKey} 收成键之后，是否仍在产品前缀里。
     *
     * <p>空段、{@code .}、{@code ..} 都不算。字面键 {@code images/products/../videos/...}
     * 以产品前缀开头，指向的却是别的目录。查询串和反斜杠也不是上传产生的对象名。
     */
    static boolean isProductObjectKey(String key) {
        String prefix = AliOssUtil.PRODUCT_OBJECT_PREFIX;
        if (key == null || key.length() <= prefix.length() || !key.startsWith(prefix)) {
            return false;
        }
        String rest = key.substring(prefix.length());
        int start = 0;
        for (int i = 0; i <= rest.length(); i++) {
            if (i < rest.length() && rest.charAt(i) != '/') {
                continue;
            }
            if (i == start || forbiddenSegment(rest.substring(start, i))) {
                return false;
            }
            start = i + 1;
        }
        return true;
    }

    private static boolean forbiddenSegment(String segment) {
        if (".".equals(segment) || "..".equals(segment)) {
            return true;
        }
        for (int i = 0; i < segment.length(); i++) {
            char c = segment.charAt(i);
            if (c <= ' ' || c == '?' || c == '#' || c == '\\') {
                return true;
            }
        }
        return false;
    }
}
