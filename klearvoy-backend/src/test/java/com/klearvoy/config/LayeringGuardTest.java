package com.klearvoy.config;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 分层方向守卫：把"哪层能依赖哪层"从口头约定钉成可执行断言。
 *
 * <p><b>为什么需要它</b>：`translation/` 曾同时装着三类东西——纯粹的机翻机制
 * （provider / 校验器 / 值对象）、一个编排服务（要碰仓储）、以及一个跨层传输的
 * 异常类型。于是 `translation → repository` 甚至 `dto → translation` 都成了既成事实，
 * 依赖图里出现反向边，而**没有任何编译错误**（架构评审 A-16）。口头约定拦不住下一次
 * 顺手 import；只有测试能拦。
 *
 * <p>本守卫扫的是**源码文本的 import 行**，不是编译产物。这样：
 * <ul>
 *   <li>不依赖加载类，纯文本可离线判定；</li>
 *   <li>全限定名写进 javadoc 的 {@code {@link com.klearvoy.foo.Bar}} 不算依赖，因为
 *       只匹配行首 {@code import}；</li>
 *   <li>同包引用（无 import）不算——同包本来就不改变依赖方向。</li>
 * </ul>
 *
 * <p><b>本守卫的边界（别把它当全量分层证明）</b>：它只钉几条**曾经真的被违反过**的方向，
 * 不是通用架构 linter。新增方向请在此显式添加，并附上"为什么这条方向值得守"。
 */
public class LayeringGuardTest {

    /** 后端源码根：测试从 {@code target/test-classes} 或模块根启动，两种都要认。 */
    private static final Path MAIN_SOURCES = locateMainSources();

    private static final Pattern IMPORT = Pattern.compile("^\\s*import\\s+(?:static\\s+)?([\\w.]+)\\s*;");

    private static Path locateMainSources() {
        List<Path> candidates = List.of(
                Path.of("src", "main", "java"),
                Path.of("..", "src", "main", "java"));
        for (Path candidate : candidates) {
            if (Files.isDirectory(candidate)) {
                return candidate.toAbsolutePath().normalize();
            }
        }
        throw new IllegalStateException("找不到 src/main/java，本守卫无法工作（工作目录：" + Path.of("").toAbsolutePath() + "）");
    }

    /**
     * 被守卫的方向表：{@code 源包前缀 -> 禁止依赖的包前缀集合}。
     *
     * <p>每条都对应一次真实的层向纠正，别删——删掉就等于把修复退回成约定。
     */
    private static final List<Rule> RULES = List.of(
            // `translation` 是**机制层**：它只该认识值对象与自己的接口。
            // 曾经 TranslationGenerationService（编排、要碰仓储）住在这里，于是
            // translation → repository/service/controller 全部成立，服务层被机制层反向依赖。
            new Rule("com.klearvoy.translation",
                    Set.of("com.klearvoy.repository", "com.klearvoy.service", "com.klearvoy.controller"),
                    "机制层不得依赖仓储/服务/控制器——编排逻辑属于 service/"),
            // dto 是被各层共享的**传输**结构，它依赖别的层会让依赖图处处成环。
            // 曾经 Usage 住在 translation 包，而 TranslationGenerationResponse 用它做字段类型，
            // 于是 dto → translation 成立。
            new Rule("com.klearvoy.dto",
                    Set.of("com.klearvoy.translation", "com.klearvoy.repository", "com.klearvoy.service",
                            "com.klearvoy.controller"),
                    "dto 是被共享的传输结构，不得依赖任何业务层"),
            // repository 是最底层之一，它认识实体与 Spring Data，不认识业务。
            new Rule("com.klearvoy.repository",
                    Set.of("com.klearvoy.service", "com.klearvoy.controller", "com.klearvoy.translation",
                            "com.klearvoy.dto.response", "com.klearvoy.dto.request"),
                    "仓储层不得依赖服务/控制器/机翻/请求响应体"),
            // exception 要能被 GlobalExceptionHandler 按类型映射状态码，故它必须与处理器同侧、
            // 且不能反过来依赖上层（否则处理器 import 它、它 import 上层，绕回同一循环）。
            new Rule("com.klearvoy.exception",
                    Set.of("com.klearvoy.controller", "com.klearvoy.service", "com.klearvoy.repository"),
                    "异常类型必须保持在下层，供全局处理器按类型映射")
    );

    private record Rule(String source, Set<String> forbidden, String why) {
    }

    @Test
    @DisplayName("分层方向：被守卫的包不得 import 禁止方向上的包")
    void guardedPackages_doNotImportUpperLayers() throws IOException {
        List<String> violations = new ArrayList<>();
        for (Rule rule : RULES) {
            Path dir = packageDir(rule.source());
            for (Path file : javaFilesUnder(dir)) {
                for (String imported : importsOf(file)) {
                    for (String forbidden : rule.forbidden()) {
                        if (imported.startsWith(forbidden)) {
                            violations.add(relativize(file) + " → " + imported
                                    + "\n    规则：" + rule.source() + " 不得依赖 " + forbidden
                                    + "\n    原因：" + rule.why());
                        }
                    }
                }
            }
        }
        assertTrue(violations.isEmpty(),
                () -> "发现 " + violations.size() + " 处反向依赖：\n  - " + String.join("\n  - ", violations));
    }

    @Test
    @DisplayName("守卫自身有效：确实扫到了每个被守卫包下的源文件与 import")
    void guardActuallySeesSourcesAndImports() throws IOException {
        // 上面那条是"对每个扫到的 import 断言"——扫不到就全绿。这里把覆盖面钉住：
        // 包改名、源码根找错、正则失配，都会让守卫静默变成空转，必须显式确认。
        assertEquals(4, RULES.size(), "被守卫的方向数量变了——新增/删减都要在这里显式确认");
        for (Rule rule : RULES) {
            assertFalse(rule.forbidden().isEmpty(), "规则 " + rule.source() + " 没有禁止项，等于空转");
            Path dir = packageDir(rule.source());
            assertTrue(Files.isDirectory(dir), "包目录不存在，规则空转：" + relativize(dir));
            long files = javaFilesUnder(dir).size();
            assertTrue(files > 0, "包下没有 Java 文件，规则空转：" + relativize(dir));
        }

        // 机翻机制层是本次纠正的核心，单独钉住它既非空包、也确有 import 行被解析出来——
        // 否则"没有反向依赖"可能只是"根本没读到任何 import"。
        Path translationDir = packageDir("com.klearvoy.translation");
        long translationFiles = javaFilesUnder(translationDir).size();
        assertTrue(translationFiles >= 6,
                "机翻机制层文件数异常偏少（" + translationFiles + "）——目录找错或文件被搬走，守卫会假绿");
        long parsedImports = 0;
        for (Path file : javaFilesUnder(translationDir)) {
            parsedImports += importsOf(file).size();
        }
        assertTrue(parsedImports > 0, "机翻机制层一个 import 都没解析出来——正则或读取路径有问题，守卫在假绿");
    }

    @Test
    @DisplayName("已纠正的搬家结果仍成立：编排在 service、机翻异常在 exception、用量 DTO 在 dto")
    void movedTypesStayInTheirNewHomes() {
        // 这三条是 OP-129 的**结论**，不是过程：只要它们被搬回去，上面那条方向断言就会
        // 立刻变红，但红得可能很晚（下一个人 import 时）。这里提前钉住文件位置本身。
        assertTrue(Files.isRegularFile(MAIN_SOURCES.resolve("com/klearvoy/service/TranslationGenerationService.java")),
                "机翻译文的编排服务应在 service/（它要碰仓储，属于业务编排）");
        assertFalse(Files.exists(MAIN_SOURCES.resolve("com/klearvoy/translation/TranslationGenerationService.java")),
                "机翻编排服务不应回到 translation/（那会让机制层反向依赖仓储层）");
        assertTrue(Files.isRegularFile(MAIN_SOURCES.resolve("com/klearvoy/exception/TranslationProviderException.java")),
                "机翻异常应在 exception/（全局处理器要按类型映射状态码，异常须与其同侧）");
        assertFalse(Files.exists(MAIN_SOURCES.resolve("com/klearvoy/translation/TranslationProviderException.java")),
                "机翻异常不应回到 translation/");
        assertTrue(Files.isRegularFile(MAIN_SOURCES.resolve("com/klearvoy/dto/response/TranslationUsage.java")),
                "机翻用量应作为响应 DTO 住在 dto/response/");
        assertFalse(Files.exists(MAIN_SOURCES.resolve("com/klearvoy/translation/Usage.java")),
                "用量不再是 translation 包的值对象——它原样回传前端，就是 DTO");
    }

    private Path packageDir(String packageName) {
        return MAIN_SOURCES.resolve(packageName.replace('.', '/'));
    }

    private List<Path> javaFilesUnder(Path dir) throws IOException {
        if (!Files.isDirectory(dir)) {
            return List.of();
        }
        try (Stream<Path> walk = Files.walk(dir)) {
            return walk.filter(Files::isRegularFile)
                    .filter(p -> p.getFileName().toString().endsWith(".java"))
                    .sorted()
                    .toList();
        }
    }

    /** 只认行首 {@code import}——javadoc 里的全限定名不算依赖。 */
    private Set<String> importsOf(Path file) throws IOException {
        Set<String> imports = new LinkedHashSet<>();
        for (String line : Files.readAllLines(file, StandardCharsets.UTF_8)) {
            Matcher matcher = IMPORT.matcher(line);
            if (matcher.find()) {
                imports.add(matcher.group(1));
            }
        }
        return imports;
    }

    private String relativize(Path path) {
        Path root = Path.of("").toAbsolutePath().normalize();
        Path absolute = path.toAbsolutePath().normalize();
        return absolute.startsWith(root) ? root.relativize(absolute).toString() : absolute.toString();
    }
}
