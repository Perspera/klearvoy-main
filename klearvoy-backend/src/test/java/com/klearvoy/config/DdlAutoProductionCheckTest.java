package com.klearvoy.config;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.PropertySource;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.io.ClassPathResource;
import org.springframework.mock.env.MockEnvironment;

import java.io.IOException;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 生产 {@code ddl-auto} 自检：只在 {@code prod} 且取值不是 {@code validate} 时发一条 ERROR，
 * 其余情况必须**完全静默**（否则开发/CI 每次启动都刷 ERROR，告警很快会被当噪声忽略，
 * 比不打告警更坏）。
 *
 * <p>用 Logback 的 {@code ListAppender} 抓真实日志事件，而不是断言某个返回值：这条自检的**唯一产物
 * 就是日志**，只测"决定函数返回了什么"的话，把 {@code log.error} 写成 {@code log.debug}、或把 logger
 * 名写错导致事件被级别过滤掉，测试都照样绿。反证在正向前三条用例里——它们断言确实捕获到了事件，
 * 所以后两条的"静默"不是"appender 没接上"造成的空转。
 */
public class DdlAutoProductionCheckTest {

    private static final String PROPERTY = DdlAutoProductionCheck.DDL_AUTO_PROPERTY;

    private Logger logger;
    private ListAppender<ILoggingEvent> appender;

    @BeforeEach
    void attachAppender() {
        logger = (Logger) LoggerFactory.getLogger(DdlAutoProductionCheck.class);
        appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);
    }

    @AfterEach
    void detachAppender() {
        logger.detachAppender(appender);
        appender.stop();
    }

    private static MockEnvironment env(String profile, String ddlAuto) {
        MockEnvironment environment = new MockEnvironment();
        if (profile != null) {
            environment.setActiveProfiles(profile);
        }
        if (ddlAuto != null) {
            environment.setProperty(PROPERTY, ddlAuto);
        }
        return environment;
    }

    private static void runWith(String profile, String ddlAuto) {
        new DdlAutoProductionCheck(env(profile, ddlAuto)).run();
    }

    @Test
    @DisplayName("prod + update → fail-fast 抛出 IllegalStateException，且 ERROR 日志含当前取值与可照做的修复动作")
    void prodWithUpdate_failsFast() {
        IllegalStateException ex = assertThrows(IllegalStateException.class,
                () -> runWith("prod", "update"));
        assertTrue(ex.getMessage().contains("fail-fast"), "异常应点明 fail-fast 中止启动：" + ex.getMessage());

        assertEquals(1, appender.list.size(), "应恰好一条 ERROR 日志");
        ILoggingEvent event = appender.list.get(0);
        assertEquals(Level.ERROR, event.getLevel(), "必须是 ERROR（prod 下 ERROR 会另进 error 日志）");
        String message = event.getFormattedMessage();
        assertTrue(message.contains(PROPERTY), "要点出是哪个配置项：" + message);
        assertTrue(message.contains("update"), "要点出当前取值：" + message);
        assertTrue(message.contains("JPA_DDL_AUTO=validate"), "要给出可直接照做的动作：" + message);
        assertTrue(message.contains("手顺.md"), "要指向切换手顺：" + message);
    }

    @Test
    @DisplayName("prod + create-drop / none → 同样 fail-fast 抛出（none 连校验都不做，漂移会拖到运行时）")
    void prodWithOtherValues_failsFast() {
        assertThrows(IllegalStateException.class, () -> runWith("prod", "create-drop"));
        assertThrows(IllegalStateException.class, () -> runWith("prod", "none"));

        assertEquals(2, appender.list.size(), "两次启动失败各应产生一条 ERROR 日志");
        assertEquals(Level.ERROR, appender.list.get(0).getLevel());
        assertEquals(Level.ERROR, appender.list.get(1).getLevel());
    }

    @Test
    @DisplayName("prod + 该项取不到值 → 也 fail-fast 抛出（拿不到值比拿到 update 更该被看见）")
    void prodWithMissingProperty_failsFast() {
        IllegalStateException ex = assertThrows(IllegalStateException.class,
                () -> runWith("prod", null));
        assertTrue(ex.getMessage().contains("fail-fast"), "异常应点明 fail-fast 中止启动：" + ex.getMessage());

        assertEquals(1, appender.list.size(), "应恰好一条 ERROR 日志");
        assertEquals(Level.ERROR, appender.list.get(0).getLevel());
    }

    @Test
    @DisplayName("prod + validate（含大小写差异）→ 静默")
    void prodWithValidate_isSilent() {
        runWith("prod", "validate");
        runWith("prod", "VALIDATE");

        assertTrue(appender.list.isEmpty(), "已是 validate 不得刷日志：" + appender.list);
    }

    @Test
    @DisplayName("非 prod profile → 静默（dev / CI / 默认 profile 都不该告警）")
    void nonProd_isSilent() {
        runWith("dev", "update");
        runWith(null, "update");

        assertTrue(appender.list.isEmpty(), "dev 与默认 profile 不得告警：" + appender.list);
    }

    /**
     * 键名必须真的能解析出值。
     *
     * <p>这是这条自检最容易**静默失效**的地方：本类其余用例用的都是同一个常量，把
     * {@code spring.jpa.hibernate.ddl-auto} 拼错一位，它们照样全绿，而线上永远收不到告警——
     * 恰好就是这条自检想要消灭的那种失败。所以这里从真实的 {@code application.yml} 加载属性源、
     * 用同一个常量去取值，键名对不上就是 {@code null}。
     *
     * <p>不额外断言"默认值是 update"：那天默认值改成 {@code validate} 时这条仍应保持绿
     * （它只管键名对得上），而"prod 下非 validate 要告警"由上面的行为用例覆盖。
     */
    @Test
    @DisplayName("常量键名与 application.yml 对得上（拼错就会静默失效，必须由真实配置源兜底）")
    void propertyKey_matchesApplicationYml() throws IOException {
        List<PropertySource<?>> sources = new YamlPropertySourceLoader()
                .load("application.yml", new ClassPathResource("application.yml"));
        ConfigurableEnvironment environment = new StandardEnvironment();
        sources.forEach(source -> environment.getPropertySources().addLast(source));

        assertNotNull(environment.getProperty(PROPERTY),
                "application.yml 里取不到 " + PROPERTY + "：常量拼错了，这条自检永远不会响");
    }
}
