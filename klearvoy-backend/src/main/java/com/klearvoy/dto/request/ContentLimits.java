package com.klearvoy.dto.request;

/**
 * 正文、备注、图片列表、发布状态的校验口径。
 *
 * <p>长度跟列类型或既有产品上限对齐，不另起一套；状态跟列注释和后台下拉对齐，
 * 不在名单里的值会从公开列表消失，却曾经以 200 落库。
 */
public final class ContentLimits {

    /**
     * MySQL {@code TEXT} 的 utf8mb4 安全字符上限（65535 字节 / 4）。
     * 产品描述、新闻正文、产品备注都是 TEXT，此前没有 {@code @Size}。
     */
    public static final int TEXT = 16_383;

    /** {@code product_images.image_path} 与单字段 {@code imagePath} 同为 varchar(500)。 */
    public static final int IMAGE_PATH = 500;

    /**
     * 产品图张数。与表单 {@code FileUpload} 的 {@code maxFiles}、
     * 设置项 {@code product_max_images} 的当前值一致（该项运行时不读取）。
     */
    public static final int MAX_IMAGES = 10;

    /**
     * 产品状态。与 {@code products.status} 列注释一致：正常 / 测试中 / 停产。
     * 公开列表只认「正常」，其余两个是后台可见、前台整条不可见的合法值。
     */
    public static final String PRODUCT_STATUS = "正常|测试中|停产";

    public static final String PRODUCT_STATUS_MESSAGE = "状态只允许 正常/测试中/停产";

    /** 新闻与案例的发布状态。与实体注释及后台下拉一致，只有已发布和草稿。 */
    public static final String PUBLISH_STATUS = "PUBLISHED|DRAFT";

    public static final String PUBLISH_STATUS_MESSAGE = "状态只允许 PUBLISHED/DRAFT";

    private ContentLimits() {
    }
}
