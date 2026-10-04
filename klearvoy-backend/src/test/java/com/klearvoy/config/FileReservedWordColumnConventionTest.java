package com.klearvoy.config;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 守卫：实体的物理列名若命中 <b>MySQL 保留字</b>，{@code @Column.name} 必须用反引号包起来。
 *
 * <p><b>事故形态（本守卫要拦的正是它）</b>：{@code files.sensitive} 列在 V5 里用
 * {@code ADD COLUMN `sensitive` ...} 建好了（脚本自带反引号，所以列真的存在），但实体
 * {@code FileRecord} 当初只写了 {@code @Column(nullable = false)}——<b>没有 {@code name}</b>。
 * Hibernate 于是按隐式命名策略得到物理列名 {@code sensitive}，生成 SQL 时**原样输出裸列名**：
 * {@code insert into files (..., sensitive, ...) values (...)}。
 * {@code SENSITIVE} 自 MySQL 8.0.1-dmr 起是保留字，解析器直接报
 * {@code ERROR 1064 (42000) You have an error in your SQL syntax}。后果：自 V5 起，
 * {@code files} 表的**任何 INSERT 都必然失败**——上传接口在 OSS 已上传成功后回滚清理，
 * 前端只看到"文件上传失败，请稍后重试"。整整一年没有一张图上传成功。
 *
 * <p><b>为什么必须扫源码、而不是连库断言（与 {@link ListSortIndexConventionTest} 同理）</b>：
 * CI 里没有 MySQL（测试跑在 H2 的 {@code MODE=MySQL} 上）。H2 <b>不</b>把 {@code SENSITIVE}
 * 当保留字，裸列名在 H2 上完全合法——所以本地与 CI 一路全绿，缺陷只在生产 MySQL 上现形。
 * 这是一个**只由映射元数据决定**的缺陷，因此在映射源码层断言即可把它拦在合并前，且无需数据库：
 * 谁把 {@code name} 的反引号去掉，本守卫立刻变红。
 *
 * <p><b>为什么带防空转下限</b>：本守卫断言的是一个"实体 → 列清单"的 Map。
 * 若扫描逻辑失效（实体目录改名、注解写法变更导致正则不再匹配），Map 会变空，
 * 所有"没有越界"的断言都会假通过——"失效的守卫比没有守卫更危险"。故先断言实体数与列总数，
 * 再定点断言 {@code FileRecord.sensitive} 确实被扫到且确实带了反引号。
 */
@DisplayName("实体列名保留字守卫：命中 MySQL 保留字必须反引号引用（files.sensitive 事故）")
class FileReservedWordColumnConventionTest {

    /** 本项目实体源码目录（Surefire 的工作目录是 backend 模块根）。 */
    private static final Path ENTITY_DIR = Paths.get("src/main/java/com/klearvoy/entity").toAbsolutePath();

    /**
     * MySQL 8.0 保留字（小写）。来源：MySQL Reference Manual — Keywords and Reserved Words。
     * 只收录**保留字**（reserved），不收录非保留关键字——非保留关键字可以裸用作标识符。
     */
    private static final Set<String> MYSQL_RESERVED = Set.of(
            "accessible", "add", "all", "alter", "analyze", "and", "as", "asc", "asensitive",
            "before", "between", "bigint", "binary", "blob", "both", "by",
            "call", "cascade", "case", "change", "char", "character", "check", "collate", "column",
            "condition", "constraint", "continue", "convert", "create", "cross", "cube", "cume_dist",
            "current_date", "current_time", "current_timestamp", "current_user", "cursor",
            "database", "databases", "day_hour", "day_microsecond", "day_minute", "day_second",
            "dec", "decimal", "declare", "default", "delayed", "delete", "dense_rank", "desc",
            "describe", "deterministic", "distinct", "distinctrow", "div", "double", "drop", "dual",
            "each", "else", "elseif", "empty", "enclosed", "escaped", "except", "exists", "exit",
            "explain",
            "false", "fetch", "first_value", "float", "float4", "float8", "for", "force", "foreign",
            "from", "fulltext", "function",
            "generated", "get", "grant", "group", "grouping", "groups",
            "having", "high_priority", "hour_microsecond", "hour_minute", "hour_second",
            "if", "ignore", "in", "index", "infile", "inner", "inout", "insensitive", "insert",
            "int", "int1", "int2", "int3", "int4", "int8", "integer", "interval", "into",
            "io_after_gtids", "io_before_gtids", "is", "iterate",
            "join", "json_table",
            "key", "keys", "kill",
            "lag", "last_value", "lateral", "lead", "leading", "leave", "left", "like", "limit",
            "linear", "lines", "load", "localtime", "localtimestamp", "lock", "long", "longblob",
            "longtext", "loop", "low_priority",
            "master_bind", "master_ssl_verify_server_cert", "match", "maxvalue", "mediumblob",
            "mediumint", "mediumtext", "middleint", "minute_microsecond", "minute_second", "mod",
            "modifies",
            "natural", "not", "no_write_to_binlog", "nth_value", "ntile", "null", "numeric",
            "of", "on", "optimize", "optimizer_costs", "option", "optionally", "or", "order", "out",
            "outer", "outfile", "over",
            "partition", "percent_rank", "precision", "primary", "procedure", "purge",
            "range", "rank", "read", "reads", "read_write", "real", "recursive", "references",
            "regexp", "release", "rename", "repeat", "replace", "require", "resignal", "restrict",
            "return", "revoke", "right", "rlike", "row", "rows", "row_number",
            "schema", "schemas", "second_microsecond", "select", "sensitive", "separator", "set",
            "show", "signal", "smallint", "spatial", "specific", "sql", "sqlexception", "sqlstate",
            "sqlwarning", "sql_big_result", "sql_calc_found_rows", "sql_small_result", "ssl",
            "starting", "stored", "straight_join", "system",
            "table", "terminated", "then", "tinyblob", "tinyint", "tinytext", "to", "trailing",
            "trigger", "true",
            "undo", "union", "unique", "unlock", "unsigned", "update", "usage", "use", "using",
            "utc_date", "utc_time", "utc_timestamp",
            "values", "varbinary", "varchar", "varcharacter", "varying", "virtual",
            "when", "where", "while", "window", "with", "write",
            "xor",
            "year_month", "zerofill"
    );

    /** 防空转下限：本仓实体数量（少于它说明扫描失效）。 */
    private static final int MIN_ENTITIES = 20;

    /** 防空转下限：本仓 @Column 列总数（少于它说明解析失效）。 */
    private static final int MIN_COLUMNS = 60;

    @Test
    @DisplayName("① 任何命中保留字的物理列名，@Column.name 必须显式用反引号包起来")
    void reservedWordColumnsMustBeBacktickQuoted() throws IOException {
        Map<String, List<Column>> byEntity = scanEntities();

        int totalColumns = byEntity.values().stream().mapToInt(List::size).sum();
        assertTrue(byEntity.size() >= MIN_ENTITIES,
                "只扫到 " + byEntity.size() + " 个实体（期望 >= " + MIN_ENTITIES
                        + "）。扫描逻辑可能失效——请修好守卫，而不是让它静默通过。目录：" + ENTITY_DIR);
        assertTrue(totalColumns >= MIN_COLUMNS,
                "只解析到 " + totalColumns + " 个 @Column（期望 >= " + MIN_COLUMNS
                        + "）。注解解析可能失效。实际：" + byEntity.keySet());

        List<String> offenders = new ArrayList<>();
        for (Map.Entry<String, List<Column>> entry : byEntity.entrySet()) {
            for (Column c : entry.getValue()) {
                if (MYSQL_RESERVED.contains(c.physical.toLowerCase(Locale.ROOT)) && !c.backticked) {
                    offenders.add(entry.getKey() + " 的字段 " + c.field
                            + " → 物理列名 `" + c.physical + "`（MySQL 保留字，却未用反引号包 @Column.name）");
                }
            }
        }

        assertTrue(offenders.isEmpty(),
                "以下列的物理名命中 MySQL 保留字，但 @Column.name 没有用反引号引用——"
                        + "在 MySQL 上对该表的任何 INSERT/UPDATE 都会报 ERROR 1064。\n"
                        + "修法：@Column(name = \"`列名`\", ...)。\n  - " + String.join("\n  - ", offenders));
    }

    @Test
    @DisplayName("② 定点守卫：FileRecord.sensitive 必须映射为反引号包起来的 `sensitive`")
    void fileRecordSensitiveMustBeQuoted() throws IOException {
        Map<String, List<Column>> byEntity = scanEntities();

        List<Column> cols = byEntity.get("FileRecord.java");
        assertNotNull(cols, "扫描不到 FileRecord.java（实体目录或解析逻辑可能已失效）。实际扫描到："
                + byEntity.keySet());

        Column sensitive = cols.stream().filter(c -> c.field.equals("sensitive")).findFirst().orElse(null);
        assertNotNull(sensitive, "FileRecord 里找不到 sensitive 字段——实体结构变了？");

        assertTrue(sensitive.backticked,
                "FileRecord.sensitive 必须写成 @Column(name = \"`sensitive`\", nullable = false)。\n"
                        + "SENSITIVE 是 MySQL 保留字；Hibernate 只有在 name 显式带反引号时才会输出反引号，"
                        + "否则发出裸列名 sensitive，MySQL 直接 1064，files 表任何 INSERT 都失败。\n"
                        + "当前解析结果：" + sensitive);
    }

    // ------------------------------------------------------------------
    // 解析（先剥 Java 注释，再逐 @Column 提取"字段名 + 物理列名 + 是否反引号引用"）
    // ------------------------------------------------------------------

    /** 一个被 {@code @Column} 映射的字段。 */
    static final class Column {
        /** Java 字段名。 */
        final String field;
        /** 物理列名（已去掉反引号）。 */
        final String physical;
        /** {@code @Column.name} 是否显式写了反引号。 */
        final boolean backticked;

        Column(String field, String physical, boolean backticked) {
            this.field = field;
            this.physical = physical;
            this.backticked = backticked;
        }

        @Override
        public String toString() {
            return "Column{field='" + field + "', physical='" + physical
                    + "', backticked=" + backticked + '}';
        }
    }

    private static Map<String, List<Column>> scanEntities() throws IOException {
        Path dir = ENTITY_DIR;
        if (!Files.isDirectory(dir)) {
            dir = Paths.get("").toAbsolutePath().resolve("src/main/java/com/klearvoy/entity");
        }
        assertTrue(Files.isDirectory(dir), "找不到实体目录：" + dir);

        Map<String, List<Column>> result = new TreeMap<>();
        try (Stream<Path> files = Files.list(dir)) {
            for (Path f : files.filter(p -> p.toString().endsWith(".java")).toList()) {
                result.put(f.getFileName().toString(),
                        parseColumns(Files.readString(f, StandardCharsets.UTF_8)));
            }
        }
        return result;
    }

    /**
     * 从一份实体源码里解析出所有 {@code @Column} 映射的字段。
     *
     * <p>步骤：剥注释 → 定位每个 {@code @Column} → 吞掉其参数块 → 跳过紧随其后的其它注解
     * （如 {@code @GeneratedValue(...)}）→ 读到字段声明（截到 {@code =} 或 {@code ;}）→
     * 取最后一个标识符作字段名。物理列名取 {@code name} 属性（去引号）或按隐式命名策略
     * 把字段名转 snake_case。
     */
    private static List<Column> parseColumns(String source) {
        String src = maskJavaComments(source);
        List<Column> out = new ArrayList<>();
        Matcher m = Pattern.compile("@Column(?![A-Za-z0-9_])").matcher(src);

        while (m.find()) {
            int i = skipWhitespace(src, m.end());

            // @Column 的参数块（可能不存在，如裸 @Column）
            String args = "";
            if (i < src.length() && src.charAt(i) == '(') {
                int close = matchingParen(src, i);
                if (close < 0) {
                    continue;
                }
                args = src.substring(i + 1, close);
                i = close + 1;
            }

            // 跳过紧随其后的其它注解（@GeneratedValue(...) 等）
            i = skipAnnotations(src, i);

            // 读字段声明，截到 = 或 ;
            int end = i;
            while (end < src.length() && src.charAt(end) != '=' && src.charAt(end) != ';') {
                end++;
            }
            String field = lastIdentifier(src.substring(i, end));
            if (field == null) {
                continue;
            }

            String explicitName = extractName(args);
            boolean backticked = explicitName != null
                    && explicitName.length() >= 2
                    && explicitName.charAt(0) == '`'
                    && explicitName.charAt(explicitName.length() - 1) == '`';
            String physical = explicitName != null ? stripQuotes(explicitName) : camelToSnake(field);

            out.add(new Column(field, physical, backticked));
        }
        return out;
    }

    private static int skipWhitespace(String s, int i) {
        while (i < s.length() && Character.isWhitespace(s.charAt(i))) {
            i++;
        }
        return i;
    }

    /** 从 {@code i} 起连续跳过若干 {@code @Name} / {@code @Name(...)} 注解，返回停下的下标。 */
    private static int skipAnnotations(String s, int i) {
        while (true) {
            int j = skipWhitespace(s, i);
            if (j >= s.length() || s.charAt(j) != '@') {
                return j;
            }
            j++; // '@'
            while (j < s.length() && (Character.isLetterOrDigit(s.charAt(j))
                    || s.charAt(j) == '.' || s.charAt(j) == '_' || s.charAt(j) == '$')) {
                j++;
            }
            int k = skipWhitespace(s, j);
            if (k < s.length() && s.charAt(k) == '(') {
                int close = matchingParen(s, k);
                if (close < 0) {
                    return j;
                }
                i = close + 1;
            } else {
                i = j;
            }
        }
    }

    /** 找到与 {@code openIdx} 处 {@code (} 配对的 {@code )} 的下标；考虑字符串字面量内的括号。 */
    private static int matchingParen(String s, int openIdx) {
        int depth = 0;
        boolean inString = false;
        char quote = 0;
        for (int i = openIdx; i < s.length(); i++) {
            char c = s.charAt(i);
            if (inString) {
                if (c == '\\') {
                    i++;
                } else if (c == quote) {
                    inString = false;
                }
                continue;
            }
            if (c == '"' || c == '\'') {
                inString = true;
                quote = c;
            } else if (c == '(') {
                depth++;
            } else if (c == ')') {
                depth--;
                if (depth == 0) {
                    return i;
                }
            }
        }
        return -1;
    }

    /** 从 {@code @Column} 的参数里取 {@code name = "..."} 的原始值（含引号/反引号）。 */
    private static String extractName(String args) {
        Matcher m = Pattern.compile("(?<![A-Za-z0-9_])name\\s*=\\s*\"([^\"]*)\"").matcher(args);
        return m.find() ? m.group(1) : null;
    }

    private static String stripQuotes(String name) {
        String s = name.trim();
        if (s.length() >= 2) {
            char first = s.charAt(0);
            char last = s.charAt(s.length() - 1);
            if ((first == '`' && last == '`') || (first == '"' && last == '"')) {
                return s.substring(1, s.length() - 1);
            }
        }
        return s;
    }

    /** 取一段声明里最后一个标识符（字段名）。 */
    private static String lastIdentifier(String decl) {
        Matcher m = Pattern.compile("([A-Za-z_$][A-Za-z0-9_$]*)\\s*$").matcher(decl.trim());
        return m.find() ? m.group(1) : null;
    }

    /** 复刻 Spring Boot 默认的 {@code CamelCaseToUnderscoresNamingStrategy}（隐式物理列名）。 */
    private static String camelToSnake(String field) {
        return field.replaceAll("([a-z0-9])([A-Z])", "$1_$2").toLowerCase(Locale.ROOT);
    }

    /** 把 Java 的 {@code //} 行注释与 {@code /* *&#47;} 块注释替换成同长度空白，避免注释内容造成假命中。 */
    private static String maskJavaComments(String text) {
        StringBuilder sb = new StringBuilder(text);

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

        String[] lines = sb.toString().split("\n", -1);
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < lines.length; i++) {
            String line = lines[i];
            int slash = line.indexOf("//");
            if (slash >= 0) {
                line = line.substring(0, slash);
            }
            out.append(line);
            if (i < lines.length - 1) {
                out.append('\n');
            }
        }
        return out.toString();
    }
}
