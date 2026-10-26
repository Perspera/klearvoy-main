package com.klearvoy.config;

import com.klearvoy.util.AliOssUtil;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.PropertySource;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.io.ClassPathResource;

import java.io.IOException;
import java.io.InputStream;
import java.lang.reflect.Field;
import java.nio.charset.StandardCharsets;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.fail;

/**
 * 守卫「{@code app.oss.mock-enabled} 只能由环境显式打开，**不得**写进共享的
 * {@code application.yml}」这条约定。
 *
 * <p><b>为什么需要一条守卫</b>：{@code AliOssUtil} 加严之后（未配置 OSS 且未开 mock ⇒ 抛
 * {@code OssNotConfiguredException}），最省事的"让测试/CI 变绿"的办法就是把开关写进
 * {@code application.yml} —— 那是所有环境共享的文件，写进去等于"默认全局 mock"，
 * 加严的全部收益（让配置缺失可见）当场归零，而且**没有任何东西会报错**：本地绿、CI 绿、
 * 生产也"绿"，只是上传又在写假 URL。这类"为了过测试而关掉被测行为"的改动必须被机械地挡住。
 *
 * <p><b>防空转</b>（本类三条用例各自防一种走法）：
 * <ul>
 *   <li>键名从 {@link AliOssUtil} 的 {@code @Value} 注解**反查**并比对常量 —— 谁把键改名，
 *       本类立刻红；否则"检查一个已经没人用的旧键"会让守卫永远绿着空转。</li>
 *   <li>{@code application.yml} 用**原文**判断而不是只查属性路径：缩进错了、写到别的父节点下，
 *       属性路径可能取不到值，但"文件里确实有这么一行"仍然成立。</li>
 *   <li>示例文件必须留着这一行 —— 守卫只说"别放主文件"却不给出"该放哪"，下一个人只能猜。</li>
 * </ul>
 *
 * <p>变异验证：把 {@code mock-enabled: true} 加进 {@code application.yml} 的 {@code app.oss} 下 ⇒
 * 第一条用例红；把注解默认值改成 {@code true} ⇒ 第二条红；删掉示例文件里那行 ⇒ 第三条红。
 */
class MockOssFlagGuardTest {

    /** 开关的配置键。改名时本类与 {@code AliOssUtil} 的注解必须同改，第二条用例负责发现漏改。 */
    private static final String MOCK_FLAG_KEY = "app.oss.mock-enabled";

    private static final String SHARED_CONFIG = "application.yml";
    private static final String DEV_EXAMPLE_CONFIG = "application-dev.example.yml";

    @Test
    @DisplayName("共享的 application.yml 里不得出现 mock 开关（出现即「默认全局 mock」）")
    void mockFlag_absentFromSharedApplicationYml() throws IOException {
        String text = resourceText(SHARED_CONFIG);
        assertFalse(text.contains("mock-enabled"),
                SHARED_CONFIG + " 里出现了 mock 开关。它是所有环境共享的，写在这里等于默认全局 mock："
                        + "本地绿、CI 绿、生产也在静默写假 URL —— 加严当场归零。"
                        + "要开 mock 请写进本环境的 application-dev.yml（示例见 " + DEV_EXAMPLE_CONFIG + "）。");

        // 原文检查防「缩进错位」；属性检查防「父节点写错但键名碰巧拼对」。两条查的是不同的错法。
        assertNull(environmentOf(SHARED_CONFIG).getProperty(MOCK_FLAG_KEY),
                SHARED_CONFIG + " 解析后仍取得到 " + MOCK_FLAG_KEY + "：它会作用于所有 profile");
    }

    @Test
    @DisplayName("AliOssUtil 的开关键与默认值钉死：${app.oss.mock-enabled:false}")
    void mockFlag_annotation_usesGuardedKeyAndFailsClosed() throws NoSuchFieldException {
        Field field = AliOssUtil.class.getDeclaredField("mockEnabled");
        Value value = field.getAnnotation(Value.class);
        assertNotNull(value, "mockEnabled 字段没有 @Value：开关读不到，行为会退化成恒 false（本地无从开启）");

        // 键名 + 默认值一条断言钉住：改名 → 本类检查的 MOCK_FLAG_KEY 变成陈旧字符串，必须当场红；
        // 默认值改 true → "配置缺失"重新变成"默认放行"，正是本次加严要消灭的那件事。
        assertEquals("${" + MOCK_FLAG_KEY + ":false}", value.value(),
                "开关的键或默认值被改了。默认值必须是 false（缺失即拒绝）；改名请同步本类的 MOCK_FLAG_KEY。");
    }

    @Test
    @DisplayName("本地示例文件必须真的示范这一行（被注释掉的不算），否则「请显式打开」没有落点")
    void mockFlag_documentedInDevExample() throws IOException {
        // 刻意用**属性解析**而不是 text.contains("mock-enabled: true")：后者连被注释掉的那行都算数
        // （`# mock-enabled: true` 仍然包含这个子串），示例被注释掉时守卫照样绿，而人照着抄不到。
        // —— 这条是本类的变异验证（把示例注释掉）发现的，不是事后补的说明。
        assertEquals("true", environmentOf(DEV_EXAMPLE_CONFIG).getProperty(MOCK_FLAG_KEY),
                DEV_EXAMPLE_CONFIG + " 里没有生效的 " + MOCK_FLAG_KEY + "：注释说「本地开发请显式打开」，"
                        + "却不写清写在哪、写成什么样 —— 下一个人只会去改 " + SHARED_CONFIG + "。");
    }

    private static String resourceText(String path) throws IOException {
        try (InputStream in = new ClassPathResource(path).getInputStream()) {
            String text = new String(in.readAllBytes(), StandardCharsets.UTF_8);
            if (text.isBlank()) {
                fail(path + " 是空文件：守卫会退化成恒真（空转）");
            }
            return text;
        }
    }

    /** 按 Spring Boot 的方式加载某个 yml，得到它贡献的属性视图（用于"这个键到底设没设"的判断）。 */
    private static ConfigurableEnvironment environmentOf(String path) throws IOException {
        List<PropertySource<?>> sources = new YamlPropertySourceLoader()
                .load(path, new ClassPathResource(path));
        ConfigurableEnvironment environment = new StandardEnvironment();
        sources.forEach(source -> environment.getPropertySources().addLast(source));
        return environment;
    }
}
