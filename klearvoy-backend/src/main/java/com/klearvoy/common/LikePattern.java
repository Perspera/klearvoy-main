package com.klearvoy.common;

/**
 * LIKE 通配符转义（OP-44）。
 *
 * <p>用户输入里的 {@code %}/{@code _} 以及转义符本身必须按字面量匹配：不转义时一个 {@code %}
 * 就能让查询退化成全表扫描（`%%%` 这种输入尤其明显），既是性能放大也是探测手段。仓库层的
 * {@code LIKE ... ESCAPE '!'} 负责识别转义符，转义本身在服务层完成。
 *
 * <p>此前这段逻辑在 {@code FileService} / {@code ProductService} 各有一份私有副本；用户列表
 * 搜索引入第三处时收敛到这里——三份副本各自演化的话，某一处漏掉转义符就会静默产生错误匹配。
 *
 * <p><b>为什么转义符是 {@code '!'} 而不是反斜杠</b>：Hibernate 6 把 JPQL 字符串字面量
 * {@code '\'} 渲染成 SQL 的 {@code '\\'}（两个字符）。MySQL 把 {@code '\\'} 读作一个反斜杠，
 * 恰好正确；但 H2 不处理字符串字面量里的反斜杠，读到的是**两个**字符，直接报
 * {@code Error in LIKE ESCAPE: "\\"}（SQLState 22025）——于是整个搜索查询在 H2 上根本跑不起来，
 * 任何"真库搜索"测试（含本项目全部测试套件）都无法编写。换成一个在两个方言里都没有特殊含义的
 * {@code '!'}：语义完全不变（{@code %} / {@code _} 仍按字面量匹配），但 MySQL 与 H2 都能跑。
 */
public final class LikePattern {

    /**
     * LIKE 转义符，须与各仓储 JPQL 里的 {@code ESCAPE '...'} 字面量保持一致。
     * 刻意不用反斜杠（见类注释：H2 上不可用）。
     */
    public static final String ESCAPE_CHAR = "!";

    private LikePattern() {
    }

    /** 把关键字里的通配符转义成字面量。调用方负责 {@code toLowerCase}（大小写不敏感由 SQL 侧 LOWER 处理）。 */
    public static String escape(String keyword) {
        return keyword.replace(ESCAPE_CHAR, ESCAPE_CHAR + ESCAPE_CHAR)
                .replace("%", ESCAPE_CHAR + "%")
                .replace("_", ESCAPE_CHAR + "_");
    }
}
