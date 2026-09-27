package com.klearvoy.config;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 架构评审 P0-3 / A-25：**默认排序必须有索引支撑**——守卫 V12 迁移里的 5 条索引。
 *
 * <p><b>缺陷形态</b>：后台与前台列表都按固定顺序翻页（分页必须有确定顺序，见
 * {@code common/StableSort}），但 baseline 里**没有任何索引能支撑这些 ORDER BY**，
 * 于是每条列表查询都退化成 {@code type=ALL} + {@code Using filesort}：先把全表读进内存、
 * 排序，最后才 LIMIT。表小的时候毫无症状，一旦到万行级，首页一次列表就是一次全表排序。
 *
 * <p><b>为什么扫迁移文件而不是连库断言</b>：CI 里没有 MySQL（测试跑在 H2 上，
 * H2 对 {@code EXPLAIN} 的语义与 MySQL 不同），而索引是**由迁移脚本决定的**——
 * 在脚本层断言即可把"索引被删/被改列序"拦在合并前，且无需数据库。
 * 真实执行计划已用 {@code EXPLAIN} 在 2 万行上实测（见报告 §6.8）：
 * 加索引后 {@code type=ALL/Using filesort} → {@code type=index}，耗时约 18 倍差距。
 *
 * <p><b>为什么必须把 id 一起断言</b>：只建 {@code created_at} 是不够的——该列在
 * {@code products} 里是**秒级** datetime、在 news/case 里是 datetime(6)，都**不保证唯一**，
 * 并列部分的相对顺序由执行计划决定 → 翻页时同一行可能重复出现或被跳过（OP-95 的口径）。
 * {@code StableSort} 追加主键 id 作唯一兜底键，索引若只带 {@code created_at}，
 * "排序确定"就只在应用层成立、索引层仍会 filesort。故守卫逐列校验**完整列序**。
 *
 * <p><b>为什么带防空转下限</b>：本守卫断言的是一个 Map（索引名 → 列序列）。
 * 若扫描逻辑失效（例如迁移目录改名、正则不再匹配），Map 会变成空，
 * 所有"包含某索引"的断言都会假通过——"失效的守卫比没有守卫更危险"。
 * 故先断言索引条数与目标表集合，再逐条比对列序。
 */
@DisplayName("P0-3 索引约定守卫：默认排序必须有索引支撑（V12）")
class ListSortIndexConventionTest {

    /**
     * 期望的索引定义：索引名 → 列序列（含 DESC 标记）。
     *
     * <p>这是**唯一事实源**：新增/调整列表排序索引时改这里 + 迁移脚本，
     * 两边必须一起改（守卫会把不一致直接变红）。
     */
    private static final Map<String, List<String>> EXPECTED = new LinkedHashMap<>();

    static {
        // 后台列表默认排序：created_at DESC, id DESC（StableSort.descending("createdAt")）
        EXPECTED.put("idx_products_default_sort", List.of("created_at DESC", "id DESC"));
        EXPECTED.put("idx_news_default_sort", List.of("created_at DESC", "id DESC"));
        EXPECTED.put("idx_case_default_sort", List.of("created_at DESC", "id DESC"));
        // 前台已发布列表：status 等值前缀 + 展示序（OP-14 等口径）
        EXPECTED.put("idx_news_published_sort",
                List.of("status", "sort_order", "published_at DESC", "created_at DESC"));
        EXPECTED.put("idx_case_published_sort",
                List.of("status", "sort_order", "created_at DESC"));
    }

    /** 期望索引条数——防空转下限（扫描失效会变成 0，此处直接失败）。 */
    private static final int MIN_EXPECTED_INDEXES = 5;

    @Test
    @DisplayName("迁移脚本必须定义全部 5 条默认排序索引，且列序逐列一致")
    void defaultSortIndexesMustExistWithExactColumns() throws IOException {
        Map<String, List<String>> actual = parseIndexes(migrationSql());

        // 防空转：先确认真的扫到了东西
        assertTrue(
                actual.size() >= MIN_EXPECTED_INDEXES,
                "在迁移脚本中只解析到 " + actual.size() + " 条索引（期望 >= " + MIN_EXPECTED_INDEXES
                        + "）。扫描逻辑可能已失效（迁移目录/写法变更）——"
                        + "请修好守卫，而不是让它静默通过。实际解析结果：" + actual);

        for (Map.Entry<String, List<String>> entry : EXPECTED.entrySet()) {
            String indexName = entry.getKey();
            List<String> expectedCols = entry.getValue();

            assertTrue(
                    actual.containsKey(indexName),
                    "迁移脚本缺少索引 `" + indexName + "`。列表默认排序将退化为全表扫描 + filesort"
                            + "（架构评审 P0-3）。已解析到的索引：" + actual.keySet());

            List<String> actualCols = actual.get(indexName);
            assertTrue(
                    actualCols.equals(expectedCols),
                    "索引 `" + indexName + "` 的列序不符。\n期望：" + expectedCols + "\n实际：" + actualCols
                            + "\n⚠️ 列序错了等于没建：ORDER BY 能否吃到索引**严格依赖列序与升降序**。"
                            + "尤其 id 必须在末尾 —— 少了它，created_at 并列时排序仍不确定（OP-95）。");
        }
    }

    @Test
    @DisplayName("反向守卫：默认排序列必须声明 DESC（MySQL 8 降序索引；写成 ASC 无法免 filesort）")
    void defaultSortMustDeclareDesc() throws IOException {
        Map<String, List<String>> actual = parseIndexes(migrationSql());

        assertTrue(actual.size() >= MIN_EXPECTED_INDEXES, "索引解析为空，守卫失去判别力");

        long descIndexes = EXPECTED.entrySet().stream()
                .filter(e -> e.getValue().get(0).endsWith(" DESC"))
                .count();
        assertTrue(descIndexes >= 3,
                "至少应有 3 条索引以 DESC 列打头（三张表的后台默认排序均为倒序）");

        for (Map.Entry<String, List<String>> entry : EXPECTED.entrySet()) {
            for (String col : entry.getValue()) {
                assertTrue(
                        actual.getOrDefault(entry.getKey(), List.of()).contains(col),
                        "索引 `" + entry.getKey() + "` 缺少列 `" + col + "`");
            }
        }
    }

    // ---------- 工具 ----------

    /** 读取 V12 迁移脚本（测试工作目录是 backend 模块根）。 */
    private static String migrationSql() throws IOException {
        Path base = Paths.get("src/main/resources/db/migration").toAbsolutePath();
        if (!Files.isDirectory(base)) {
            base = Paths.get("").toAbsolutePath().resolve("src/main/resources/db/migration");
        }
        Path script = base.resolve("V12__add_default_sort_indexes.sql");
        assertTrue(Files.exists(script),
                "找不到 V12__add_default_sort_indexes.sql（架构评审 P0-3 的索引迁移）。"
                        + "查找路径：" + script);
        return Files.readString(script, StandardCharsets.UTF_8);
    }

    /**
     * 解析 {@code ADD KEY `name` (`c1` DESC, `c2` DESC)} / {@code ADD KEY `name` (`c1`, `c2`)}
     * 形态，返回 索引名 → 列序列（DESC 会保留在列描述里）。
     *
     * <p>先剥 SQL 注释：本脚本的头部块注释里大量提到了列名与排序口径，
     * 不剥会把注释内容误当成定义（本仓规矩：源码口径守卫必须先剥注释）。
     */
    private static Map<String, List<String>> parseIndexes(String rawSql) {
        String sql = maskSqlComments(rawSql);
        Map<String, List<String>> result = new LinkedHashMap<>();

        java.util.regex.Pattern p = java.util.regex.Pattern.compile(
                "ADD\\s+KEY\\s+`([^`]+)`\\s*\\(([^)]*)\\)",
                java.util.regex.Pattern.CASE_INSENSITIVE);
        java.util.regex.Matcher m = p.matcher(sql);

        while (m.find()) {
            String name = m.group(1).trim();
            String colsBlob = m.group(2);
            List<String> cols = new ArrayList<>();
            for (String part : colsBlob.split(",")) {
                // 去掉反引号，规整空白；保留 DESC/ASC 标记
                String col = part.replace("`", "").trim().replaceAll("\\s+", " ");
                if (!col.isEmpty()) {
                    cols.add(col);
                }
            }
            result.put(name, cols);
        }
        return result;
    }

    /** 把 SQL 的 `-- 行注释` 与 `/* 块注释 *&#47;` 替换成同长度空白，避免注释内容造成假命中。 */
    private static String maskSqlComments(String text) {
        StringBuilder sb = new StringBuilder(text);

        // 块注释
        int idx = 0;
        while (true) {
            int start = sb.indexOf("/*", idx);
            if (start < 0) {
                break;
            }
            int end = sb.indexOf("*/", start);
            if (end < 0) {
                for (int i = start; i < sb.length(); i++) {
                    if (sb.charAt(i) != '\n') {
                        sb.setCharAt(i, ' ');
                    }
                }
                break;
            }
            for (int i = start; i < end + 2; i++) {
                if (sb.charAt(i) != '\n') {
                    sb.setCharAt(i, ' ');
                }
            }
            idx = end + 2;
        }

        // 行注释（-- 到行尾）
        String[] lines = sb.toString().split("\n", -1);
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < lines.length; i++) {
            String line = lines[i];
            int dash = line.indexOf("--");
            if (dash >= 0) {
                line = line.substring(0, dash);
            }
            out.append(line);
            if (i < lines.length - 1) {
                out.append('\n');
            }
        }
        return out.toString();
    }
}
