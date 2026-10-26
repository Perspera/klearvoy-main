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
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * R-02：**发布态字面量守卫**——{@code Product.STATUS_PUBLISHED} 与仓储层 JPQL 里的
 * {@code p.status = '正常'} 必须始终是同一个值，且这个值在主干代码里**只有一处定义**。
 *
 * <p><b>为什么需要一条扫源码的守卫</b>：JPQL 里引用不到 Java 常量，故公开查询只能写字面量
 * {@code '正常'}。于是"发布态"这个语义在物理上就有两个副本：Java 常量 + 六处 JPQL 字面量。
 * 两者不一致的后果不是编译错误，也不是异常，而是**公开列表静默变空**——最糟的一类失败：
 * 站点看起来正常，只是没有产品。（真出现时排查方向会先怀疑数据、索引、缓存，而不是这行谓词。）
 *
 * <p><b>为什么不能只靠端到端测试</b>：{@code ProductVisibilityIntegrationTest} 断言的是"停用 /
 * 测试中不出现"，它证明**当前**谓词有效；但把常量改名/改值后，那组用例仍然全绿（数据里的
 * status 与谓词都还是旧值一致）。本守卫钉的是"两个副本一致"这条**关系**，与数据无关。
 *
 * <p><b>扫不到源码时故意报错而不是跳过</b>：静默跳过等于守卫失效，而失效的守卫比没有守卫更危险
 * ——它给出虚假的安全感（同 {@code PaginationSortConventionTest} 的约定）。
 *
 * <p><b>不覆盖什么</b>：① "管理端不能筛 status" 由 {@code ProductVisibilityIntegrationTest}
 * 的正向断言覆盖（管理端列表/搜索必须仍含停用记录）；② 新增一条公开查询却忘了带谓词，
 * 该集成测试里逐入口点名的用例会红。本守卫只管字面量一致性。
 */
@DisplayName("发布态字面量守卫：Product.STATUS_PUBLISHED 与 JPQL '正常' 必须一致")
class ProductStatusVisibilityGuardTest {

    /** 仓储层公开查询里 {@code p.status = '...'} 出现次数的下限——防止扫描逻辑失效后本守卫空转。 */
    private static final int MIN_EXPECTED_PREDICATES = 6;

    private static final Pattern CONSTANT_DEF =
            Pattern.compile("STATUS_PUBLISHED\\s*=\\s*\"([^\"]*)\"");

    /** 实体字段的初始值必须是常量引用，不能是新的字面量。 */
    private static final Pattern FIELD_INIT =
            Pattern.compile("private\\s+String\\s+status\\s*=\\s*STATUS_PUBLISHED\\s*;");

    @Test
    @DisplayName("仓储层每条 p.status 谓词的值都等于 Product.STATUS_PUBLISHED")
    void everyStatusPredicateMatchesTheConstant() throws IOException {
        Path root = mainSourceRoot();
        String expected = publishedStatus(root);
        String repository = maskComments(read(root.resolve(repositoryPath())));

        List<String> literals = statusPredicateLiterals(repository);

        assertTrue(literals.size() >= MIN_EXPECTED_PREDICATES,
                "只扫到 " + literals.size() + " 处 p.status 谓词，低于下限 " + MIN_EXPECTED_PREDICATES
                        + "——说明扫描逻辑（注释剥离 / 字面量提取）已经失效，本守卫在空转");
        List<String> mismatched = literals.stream().filter(v -> !expected.equals(v)).toList();
        assertTrue(mismatched.isEmpty(),
                "ProductRepository 里的发布态谓词与 Product.STATUS_PUBLISHED（=「" + expected
                        + "」）不一致：" + mismatched
                        + "。这不会编译失败，只会让公开列表静默变空——改常量时必须同步 JPQL。");
    }

    @Test
    @DisplayName("「正常」在主干代码里只有一处双引号字面量：就是常量定义本身")
    void statusLiteralIsDefinedOnlyOnce() throws IOException {
        Path root = mainSourceRoot();
        String expected = publishedStatus(root);
        List<String> offenders = new ArrayList<>();

        try (Stream<Path> files = Files.walk(root)) {
            for (Path file : files.filter(p -> p.toString().endsWith(".java")).toList()) {
                String masked = maskComments(Files.readString(file, StandardCharsets.UTF_8));
                if (masked.contains("\"" + expected + "\"")) {
                    // 允许的唯一位置：常量定义所在文件，且该行必须有 STATUS_PUBLISHED。
                    boolean isDefinition = file.getFileName().toString().equals("Product.java")
                            && lineContaining(masked, "\"" + expected + "\"").contains("STATUS_PUBLISHED");
                    if (!isDefinition) {
                        offenders.add(root.relativize(file) + ":" + whereLiteral(masked, "\"" + expected + "\""));
                    }
                }
            }
        }

        assertTrue(offenders.isEmpty(),
                "状态字面量「" + expected + "」在常量定义之外还有副本：" + offenders
                        + "。每一份副本都会在口径变更时各自漂移——请改用 Product.STATUS_PUBLISHED。");
    }

    @Test
    @DisplayName("实体字段默认值引用常量而不是重复字面量")
    void entityFieldDefaultsToConstant() throws IOException {
        Path root = mainSourceRoot();
        String maskedEntity = maskComments(read(root.resolve(entityPath())));
        assertTrue(FIELD_INIT.matcher(maskedEntity).find(),
                "Product.status 的默认值必须是 STATUS_PUBLISHED（不是新的 \"正常\" 字面量）——"
                        + "否则新建记录的状态与公开可见性判据会各自独立地漂移。");
    }

    @Test
    @DisplayName("变异自测：把谓词值改掉，扫描逻辑必须报出来（否则上面三条都是空转）")
    void scanLogicDetectsMismatch() {
        // 刻意造一段"改了一处、漏了另一处"的 JPQL：注释里的示例也必须被剥离，不能误报。
        String mutated = "@Query(\"SELECT p FROM Product p WHERE p.status = '正常'\")\n"
                + "    // 注释里的 p.status = '停用' 不该被当成真实谓词\n"
                + "    @Query(\"SELECT p FROM Product p WHERE p.status = '已发布' AND p.material = :material\")\n";
        List<String> literals = statusPredicateLiterals(maskComments(mutated));
        assertEquals(List.of("正常", "已发布"), literals, "扫描逻辑没按预期提取两处谓词");

        List<String> mismatched = literals.stream().filter(v -> !"正常".equals(v)).toList();
        assertFalse(mismatched.isEmpty(), "变异后的不一致没有被识别——本守卫是在空转");
        assertEquals(List.of("已发布"), mismatched);
    }

    // ==================== 扫描实现 ====================

    /** 从实体源码里取常量值——守卫的"期望值"不写死在测试里，否则常量改了守卫会跟着错。 */
    private static String publishedStatus(Path root) throws IOException {
        String entity = maskComments(read(root.resolve(entityPath())));
        Matcher m = CONSTANT_DEF.matcher(entity);
        assertTrue(m.find(), "在 Product.java 里找不到 STATUS_PUBLISHED 的定义——守卫无法确定期望值");
        return m.group(1);
    }

    /** 提取 {@code p.status = 'X'} 里的 X（按出现顺序）。 */
    private static List<String> statusPredicateLiterals(String masked) {
        List<String> literals = new ArrayList<>();
        String needle = "p.status = '";
        int from = 0;
        while (true) {
            int at = masked.indexOf(needle, from);
            if (at < 0) {
                return literals;
            }
            int start = at + needle.length();
            int end = masked.indexOf('\'', start);
            if (end < 0) {
                return literals;
            }
            literals.add(masked.substring(start, end));
            from = end + 1;
        }
    }

    private static String lineContaining(String text, String needle) {
        int at = text.indexOf(needle);
        if (at < 0) {
            return "";
        }
        int lineStart = text.lastIndexOf('\n', at) + 1;
        int lineEnd = text.indexOf('\n', at);
        return text.substring(lineStart, lineEnd < 0 ? text.length() : lineEnd);
    }

    private static String whereLiteral(String text, String needle) {
        int at = text.indexOf(needle);
        int line = 1;
        for (int i = 0; i < at; i++) {
            if (text.charAt(i) == '\n') {
                line++;
            }
        }
        return "line " + line;
    }

    private static String entityPath() {
        return Paths.get("com", "klearvoy", "entity", "Product.java").toString();
    }

    private static String repositoryPath() {
        return Paths.get("com", "klearvoy", "repository", "ProductRepository.java").toString();
    }

    private static String read(Path file) throws IOException {
        return Files.readString(file, StandardCharsets.UTF_8);
    }

    /**
     * 把注释内容替换成空格：**保留换行、总长度不变**（行号还能算）。
     *
     * <p><b>为什么必须做</b>：{@code ProductRepository} 的 javadoc 里成篇写着
     * {@code AND p.status = '正常'} 作为说明；不剥离注释就会把说明当成真实谓词，
     * 于是一改常量就报一堆假警——会误报的守卫迟早被关掉，那还不如不写。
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
            Path classes = Paths.get(ProductStatusVisibilityGuardTest.class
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
        throw new AssertionError("找不到 src/main/java，发布态字面量扫描无法执行。候选路径：" + candidates);
    }
}
