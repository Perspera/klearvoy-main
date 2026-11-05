package com.klearvoy.common;

/**
 * 产品列表查询的输入上限，以及「这个 code 会不会真的进 SQL」。
 *
 * <p>公开列表与管理端列表走同一条多维查询，所以上限放在服务层，不放在公开过滤器里。
 * 过滤器只复用 {@link #hasEffectiveCode(String[])} 决定要不要计入现有 IP 限流：
 * 空白和 {@code "all"} 在归一化时会被丢掉，若把它们算成贵查询，占位参数会误扣配额。
 *
 * <p>个数取 32：现有材质、表面处理字典各十几个，安装方式更少，全选碰不到；再往上就是在堆
 * {@code IN} 列表。关键字 200 对齐 {@code product_translations.name}。单个 code 50 对齐
 * 表面处理与安装方式列（材质列更短，放宽到这一档不会误伤合法 code）。
 */
public final class ProductQueryLimits {

    /** 每个多值参数去空白、去 {@code "all"}、去重之后的个数上限。 */
    public static final int MAX_FILTER_CODES = 32;

    /**
     * 单个 code 的字符上限。表面处理、安装方式列是 varchar(50)，材质列是 varchar(20)。
     * 长于 50 的值不可能命中任何一列。
     */
    public static final int MAX_FILTER_CODE_LENGTH = 50;

    /**
     * 关键字字符上限，对齐 {@code product_translations.name} 的 varchar(200)。
     * 按原始参数长度计，不先 trim：用空格把关键字垫过上限同样拒绝，避免只检查有效字符、
     * 却把未裁剪的长串送进 {@code LIKE}。
     */
    public static final int MAX_SEARCH_LENGTH = 200;

    private ProductQueryLimits() {
    }

    /**
     * 去掉空白后是否会进入 {@code IN} 列表。{@code "all"} 是「该维度不生效」的哨兵，大小写敏感
     * （{@code ALL} 不是哨兵，会按字面量进查询）。
     */
    public static boolean isEffectiveCode(String raw) {
        if (raw == null) {
            return false;
        }
        String trimmed = raw.trim();
        return !trimmed.isEmpty() && !"all".equals(trimmed);
    }

    /**
     * 查询参数里是否至少有一个会生效的 code。
     *
     * <p>在 MVC 把 {@code List<String>} 拆开之前调用：重复参数是多个元素，逗号分隔是单个元素里的
     * {@code AL,ST}。两种都要认，与 {@code GET /api/products} 的绑定口径一致。
     */
    public static boolean hasEffectiveCode(String[] rawValues) {
        if (rawValues == null) {
            return false;
        }
        for (String value : rawValues) {
            if (value == null) {
                continue;
            }
            for (String part : value.split(",", -1)) {
                if (isEffectiveCode(part)) {
                    return true;
                }
            }
        }
        return false;
    }
}
