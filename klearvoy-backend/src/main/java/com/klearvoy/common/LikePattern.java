package com.klearvoy.common;

/**
 * LIKE 通配符转义（OP-44）。
 *
 * <p>用户输入里的 {@code %}/{@code _}/{@code \} 必须按字面量匹配：不转义时一个 {@code %} 就能
 * 让查询退化成全表扫描（`%%%` 这种输入尤其明显），既是性能放大也是探测手段。仓库层的
 * {@code LIKE ... ESCAPE '\'} 负责识别转义符，转义本身在服务层完成。
 *
 * <p>此前这段逻辑在 {@code FileService} / {@code ProductService} 各有一份私有副本；用户列表
 * 搜索引入第三处时收敛到这里——三份副本各自演化的话，某一处漏掉反斜杠就会静默产生错误匹配。
 */
public final class LikePattern {

    private LikePattern() {
    }

    /** 把关键字里的通配符转义成字面量。调用方负责 {@code toLowerCase}（大小写不敏感由 SQL 侧 LOWER 处理）。 */
    public static String escape(String keyword) {
        return keyword.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }
}
