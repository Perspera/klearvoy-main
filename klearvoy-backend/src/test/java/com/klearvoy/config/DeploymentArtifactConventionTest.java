package com.klearvoy.config;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 架构评审 A-06：**生产构件不得含 devtools** —— pom 里 {@code spring-boot-devtools}
 * 必须声明 {@code <optional>true</optional>}。
 *
 * <p><b>缺陷形态</b>：只写 {@code <scope>runtime</scope>}、不写 {@code optional}，
 * 而本项目**没有 {@code <profiles>}**、spring-boot-maven-plugin 也**没配
 * {@code excludeDevtools}**——三者同时成立时 devtools 会被打进生产 fat jar。
 * 后果不是"少一个便利工具"，而是生产 classpath 里多出热重载组件（restart 类加载器、
 * 静态资源缓存旁路），属不必要的攻击面与内存开销；而本项目跑在 1GB 单机上，
 * 内存预算本就已越界（见架构评审 A-05）。
 *
 * <p><b>为什么扫 pom 而不是解包 jar</b>：单测阶段 jar 还没生成，
 * {@code unzip -l target/*.jar | grep devtools} 是**发布后**的核对手段（见报告 §6.8 验证方案），
 * 不能作为 CI 门禁。而"optional 有没有写"是**构件的决定因素**，在 pom 层断言即可
 * 把缺陷拦在打包之前，且**无需构建**。
 *
 * <p><b>为什么这条守卫不是空转</b>：它断言的是一个**具体的 XML 结构**（该 artifactId
 * 所在 dependency 块内必须出现 {@code <optional>true</optional>}）。变异验红：
 * 删掉 {@code <optional>true</optional>} 这一行 → 本测试立刻变红。
 *
 * <p><b>与「excludeDevtools 方案」的关系</b>：官方有两条路——{@code optional=true}
 * （推荐，作用在依赖解析层）或插件 {@code <excludeDevtools>true</excludeDevtools>}
 * （作用在打包层）。本守卫**只认前者**：本仓刻意选"一条路"以免两条路互相遮蔽
 * （若两条都写，删掉任意一条都不会有症状，守卫就失去了判别力）。
 * 若将来改用插件方案，需同步改本守卫——改守卫的成本，正是它有效的证明。
 */
@DisplayName("生产构件约定守卫：devtools 必须 optional（不得进生产 fat jar）")
class DeploymentArtifactConventionTest {

    private static final String DEVTOOLS_ARTIFACT_ID = "<artifactId>spring-boot-devtools</artifactId>";

    /** pom 中 devtools 依赖块数的期望下限——钉住它，防扫描逻辑失效后退化成空转。 */
    private static final int MIN_EXPECTED_BLOCKS = 1;

    @Test
    @DisplayName("pom.xml 的 devtools 依赖块必须声明 optional=true")
    void devtoolsMustBeOptional() throws IOException {
        Path pom = pomPath();
        String raw = Files.readString(pom, StandardCharsets.UTF_8);
        // 先剥 XML 注释：pom 里那段解释性注释本身会提到 artifactId，
        // 不剥会把注释里的字样当成依赖块（本仓规矩：源码口径守卫必须先剥注释）。
        String masked = maskXmlComments(raw);

        String[] blocks = splitDependencyBlocks(masked);
        int devtoolsBlocks = 0;

        for (String block : blocks) {
            if (!block.contains(DEVTOOLS_ARTIFACT_ID)) {
                continue;
            }
            devtoolsBlocks++;
            assertTrue(
                    block.contains("<optional>true</optional>"),
                    "pom.xml 的 spring-boot-devtools 依赖块必须声明 <optional>true</optional>，"
                            + "否则 devtools 会被打进生产 fat jar（架构评审 A-06）。"
                            + "实际依赖块：\n" + block.strip());
        }

        assertTrue(
                devtoolsBlocks >= MIN_EXPECTED_BLOCKS,
                "未在 pom.xml 中找到 devtools 依赖块（找到 " + devtoolsBlocks + " 个，期望 >= "
                        + MIN_EXPECTED_BLOCKS + "）。扫描逻辑可能已失效——"
                        + "若 devtools 已被整体移除，请同步更新本守卫而不是让它静默通过。");
    }

    @Test
    @DisplayName("反向守卫：pom 里必须没有 profiles 打开的 devtools（本仓不用 profile 方案）")
    void noProfileBasedDevtools() throws IOException {
        String masked = maskXmlComments(Files.readString(pomPath(), StandardCharsets.UTF_8));
        // 本仓刻意不用 <profiles> 控制 devtools：一旦 profile 存在，
        // "jar 里到底有没有 devtools"就取决于打包时的 profile 激活状态，
        // 而 release.sh 的构建命令不含 -P 参数 → 默认 profile 决定结果，
        // 这种"取决于环境"的构件是不可审计的。这里断言之，防止有人后来加了 profile 方案。
        assertFalse(
                masked.contains("<profiles>"),
                "pom.xml 出现了 <profiles>。本仓刻意用 optional=true 而非 profile 控制 devtools"
                        + "（见 DeploymentArtifactConventionTest 说明）——构件内容必须与打包命令无关。"
                        + "若确实要引入 profile，请同步改造本守卫。");
    }

    // ---------- 工具 ----------

    /** 定位仓库内的 backend pom.xml（测试的工作目录是 backend 模块根）。 */
    private static Path pomPath() {
        Path direct = Paths.get("pom.xml").toAbsolutePath();
        if (Files.exists(direct)) {
            return direct;
        }
        // 兜底：从当前目录向上找
        Path cur = Paths.get("").toAbsolutePath();
        for (int i = 0; i < 4 && cur != null; i++) {
            Path candidate = cur.resolve("pom.xml");
            if (Files.exists(candidate)) {
                return candidate;
            }
            cur = cur.getParent();
        }
        throw new IllegalStateException("找不到 pom.xml（工作目录：" + Paths.get("").toAbsolutePath() + "）");
    }

    /** 把 XML 注释替换成同长度空格，避免"注释里提到"造成假命中。 */
    private static String maskXmlComments(String text) {
        StringBuilder sb = new StringBuilder(text);
        int idx = 0;
        while (true) {
            int start = sb.indexOf("<!--", idx);
            if (start < 0) {
                break;
            }
            int end = sb.indexOf("-->", start);
            if (end < 0) {
                // 注释未闭合：从 start 起全部遮蔽
                for (int i = start; i < sb.length(); i++) {
                    if (sb.charAt(i) != '\n') {
                        sb.setCharAt(i, ' ');
                    }
                }
                break;
            }
            for (int i = start; i < end + 3; i++) {
                if (sb.charAt(i) != '\n') {
                    sb.setCharAt(i, ' ');
                }
            }
            idx = end + 3;
        }
        return sb.toString();
    }

    /** 按 {@code <dependency> ... </dependency>} 切块（不嵌套，pom 的 dependencies 是一层）。 */
    private static String[] splitDependencyBlocks(String masked) {
        String open = "<dependency>";
        String close = "</dependency>";
        java.util.List<String> blocks = new java.util.ArrayList<>();
        int idx = 0;
        while (true) {
            int start = masked.indexOf(open, idx);
            if (start < 0) {
                break;
            }
            int end = masked.indexOf(close, start);
            if (end < 0) {
                break;
            }
            blocks.add(masked.substring(start, end + close.length()));
            idx = end + close.length();
        }
        return blocks.toArray(new String[0]);
    }
}
