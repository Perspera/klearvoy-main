package com.klearvoy.common;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.net.URISyntaxException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * OP-95：**排序口径守卫**——分页排序必须来自 {@link StableSort}（或产品侧的 {@code stableSort}）。
 *
 * <p><b>为什么扫源码，而不是再写一条端到端测试</b>：缺陷形态是"某个入口漏了兜底键"，
 * 而入口只会**越加越多**。端到端测试只能覆盖"已经写了测试的那几个入口"；本守卫覆盖的是
 * **规则本身**——新加一个列表页，只要裸写 {@code Sort.by("createdAt").descending()} 进
 * {@code PageRequest.of}，这里立刻变红，不需要有人记得补测试。
 *
 * <p><b>扫描范围</b>：{@code src/main/java} 下所有 {@code PageRequest.of(...)}。判据两条：
 * ①必须传 3 个参数（两参形态 = 无排序 = 顺序不确定）；②第三个实参必须是 {@code StableSort.*}
 * 或 {@code stableSort(...)} 的**字面**调用。
 *
 * <p><b>为什么要求"字面"</b>：若写成 {@code PageRequest.of(page, size, sort)}、{@code sort} 是
 * 局部变量，判断它稳不稳需要数据流分析。本守卫故意不接受这种写法——产品侧为此把
 * {@code stableSort(...)} 内联进了调用（见 {@code ProductController#queryProducts}）。
 *
 * <p><b>不覆盖什么</b>：非分页边界的排序（如 {@code ContactService#getAllContactsForExport}
 * 的整表导出）不扫——没有页边界就没有"重复 / 漏行"，加兜底键只是让导出顺序更确定，
 * 不属本守卫的职责。（产品 CSV 导出原先靠 {@code Pageable.unpaged()} 整表取数，也在此列；
 * 它已改为分块分页，故现在同样受本守卫约束。）
 *
 * <p><b>扫不到源码时故意报错而不是跳过</b>：静默跳过等于守卫失效，而失效的守卫比没有守卫
 * 更危险——它给出虚假的安全感。
 */
@DisplayName("分页排序口径守卫：PageRequest.of 的排序必须来自 StableSort")
class PaginationSortConventionTest {

    /** 合法的排序来源标记（产品侧的白名单包装方法名也在这里）。 */
    private static final List<String> ALLOWED_SORT_SOURCES = List.of("StableSort.", "stableSort(");

    /** 已知分页调用点数量的下限——钉住它，防止扫描逻辑失效后本守卫变成空转。 */
    private static final int MIN_EXPECTED_CALLS = 11;

    @Test
    @DisplayName("src/main/java 里每个 PageRequest.of 都必须显式传入 StableSort 排序")
    void everyPageRequestCarriesStableSort() throws IOException {
        Path sourceRoot = mainSourceRoot();
        List<String> violations = new ArrayList<>();
        int checked = 0;

        try (Stream<Path> files = Files.walk(sourceRoot)) {
            for (Path file : files.filter(p -> p.toString().endsWith(".java")).toList()) {
                String masked = maskComments(Files.readString(file, StandardCharsets.UTF_8));
                for (int[] span : findCalls(masked, "PageRequest.of(")) {
                    String call = masked.substring(span[0], span[1] + 1);
                    String where = sourceRoot.relativize(file) + ":" + lineOf(masked, span[0]);
                    List<String> args = splitTopLevelArgs(
                            call.substring(call.indexOf('(') + 1, call.length() - 1));
                    if (args.size() < 3) {
                        violations.add(where + " → 只传了 " + args.size()
                                + " 个参数（没有排序 = 顺序不确定，翻页可能重复 / 漏行）");
                        continue;
                    }
                    checked++;
                    if (ALLOWED_SORT_SOURCES.stream().noneMatch(args.get(2)::contains)) {
                        violations.add(where + " → " + args.get(2));
                    }
                }
            }
        }

        assertTrue(checked >= MIN_EXPECTED_CALLS,
                "只扫到 " + checked + " 处 PageRequest.of，低于下限 " + MIN_EXPECTED_CALLS
                        + "——说明扫描逻辑（注释剥离 / 括号配对 / 路径解析）已经失效，本守卫在空转");
        assertTrue(violations.isEmpty(),
                "以下分页点的排序没有走 StableSort，并列值会让页边界漂移（翻页重复 / 漏行）：\n  "
                        + String.join("\n  ", violations));
    }

    /** 找到 {@code callee}（含结尾的 {@code '('}）的每次出现，并配对出它的右括号。 */
    private static List<int[]> findCalls(String masked, String callee) {
        List<int[]> spans = new ArrayList<>();
        int from = 0;
        while (true) {
            int at = masked.indexOf(callee, from);
            if (at < 0) {
                return spans;
            }
            int open = at + callee.length() - 1;
            int depth = 0;
            int end = -1;
            for (int i = open; i < masked.length(); i++) {
                char c = masked.charAt(i);
                if (c == '(') {
                    depth++;
                } else if (c == ')') {
                    depth--;
                    if (depth == 0) {
                        end = i;
                        break;
                    }
                }
            }
            if (end < 0) {
                return spans;
            }
            spans.add(new int[] {at, end});
            from = end + 1;
        }
    }

    /** 按顶层逗号切分实参（嵌套括号 / 方括号 / 花括号里的逗号不算分隔符）。 */
    private static List<String> splitTopLevelArgs(String args) {
        List<String> parts = new ArrayList<>();
        int depth = 0;
        int start = 0;
        for (int i = 0; i < args.length(); i++) {
            char c = args.charAt(i);
            if (c == '(' || c == '[' || c == '{') {
                depth++;
            } else if (c == ')' || c == ']' || c == '}') {
                depth--;
            } else if (c == ',' && depth == 0) {
                parts.add(args.substring(start, i).trim());
                start = i + 1;
            }
        }
        parts.add(args.substring(start).trim());
        return parts;
    }

    private static int lineOf(String masked, int index) {
        int line = 1;
        for (int i = 0; i < index; i++) {
            if (masked.charAt(i) == '\n') {
                line++;
            }
        }
        return line;
    }

    /**
     * 把注释内容替换成空格：**保留换行、总长度不变**，故下标与原文一一对应（行号还能算）。
     *
     * <p><b>为什么必须做这一步</b>：{@code QueryGuard} 的 javadoc 里就写着
     * {@code PageRequest.of(QueryGuard.page(page), QueryGuard.size(size), sort)} 这句**示例**。
     * 不剥离注释的话它会被当成真实调用，第三个实参 {@code sort} 直接构成假报警——
     * 一条会误报的守卫迟早被人加 {@code @Disabled} 关掉，那还不如不写。
     */
    private static String maskComments(String source) {
        char[] out = source.toCharArray();
        boolean inLine = false;
        boolean inBlock = false;
        boolean inString = false;
        boolean inChar = false;
        for (int i = 0; i < out.length; i++) {
            char c = source.charAt(i);
            char next = i + 1 < out.length ? source.charAt(i + 1) : '\0';
            if (inLine) {
                if (c == '\n') {
                    inLine = false;
                } else {
                    out[i] = ' ';
                }
            } else if (inBlock) {
                if (c == '*' && next == '/') {
                    out[i] = ' ';
                    out[i + 1] = ' ';
                    inBlock = false;
                    i++;
                } else if (c != '\n') {
                    out[i] = ' ';
                }
            } else if (inString) {
                if (c == '\\') {
                    i++;
                } else if (c == '"') {
                    inString = false;
                }
            } else if (inChar) {
                if (c == '\\') {
                    i++;
                } else if (c == '\'') {
                    inChar = false;
                }
            } else if (c == '/' && next == '/') {
                out[i] = ' ';
                out[i + 1] = ' ';
                inLine = true;
                i++;
            } else if (c == '/' && next == '*') {
                out[i] = ' ';
                out[i + 1] = ' ';
                inBlock = true;
                i++;
            } else if (c == '"') {
                inString = true;
            } else if (c == '\'') {
                inChar = true;
            }
        }
        return new String(out);
    }

    /** 定位 {@code src/main/java}：优先按本测试类的编译产物反推模块根，其次退回工作目录。 */
    private static Path mainSourceRoot() {
        List<Path> candidates = new ArrayList<>();
        try {
            Path classes = Paths.get(PaginationSortConventionTest.class
                    .getProtectionDomain().getCodeSource().getLocation().toURI());
            // .../target/test-classes → 父目录 target → 祖父目录 = 模块根
            candidates.add(classes.getParent().getParent()
                    .resolve("src").resolve("main").resolve("java"));
        } catch (URISyntaxException | RuntimeException ignored) {
            // 落到下面的相对路径兜底
        }
        candidates.add(Paths.get("src", "main", "java"));
        candidates.add(Paths.get("klearvoy-backend", "src", "main", "java"));
        for (Path candidate : candidates) {
            if (Files.isDirectory(candidate)) {
                return candidate;
            }
        }
        throw new AssertionError("找不到 src/main/java，排序口径扫描无法执行。候选路径：" + candidates);
    }
}
