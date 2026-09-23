package com.klearvoy.config;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.slf4j.LoggerFactory;
import org.springframework.mock.env.MockEnvironment;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * {@link DevProfileProductionGuard} 的行为：{@code dev} + 生产 marker → 一条 ERROR；
 * 其余组合必须**完全静默**（否则本地/CI 每次启动都刷 ERROR，告警很快被当噪声忽略，比不打更坏）。
 *
 * <p>与 {@code OssCredentialProductionCheckTest} 同款：用 Logback 的 {@code ListAppender} 抓
 * **真实日志事件**，而不是断言某个返回值——这条自检的唯一产物就是日志。
 * 第 1 条用例（会触发的那条）是**核心**：只测"不触发"的三条路径的话，本守卫就是**空转**
 * （把 {@code log.error} 写成 {@code log.debug}、或路径判据写反，测试都照样绿）。
 *
 * <p>第 4 条用例防的是另一种空转：marker 常量与 systemd 单元的 {@code EnvironmentFile=} 漂移
 * ——改了 systemd 而守卫还在看旧路径，守卫就永远不会响。
 */
public class DevProfileProductionGuardTest {

    private Logger logger;
    private ListAppender<ILoggingEvent> appender;

    @BeforeEach
    void attachAppender() {
        logger = (Logger) LoggerFactory.getLogger(DevProfileProductionGuard.class);
        appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);
    }

    @AfterEach
    void detachAppender() {
        logger.detachAppender(appender);
        appender.stop();
    }

    private static MockEnvironment env(String profile) {
        MockEnvironment environment = new MockEnvironment();
        if (profile != null) {
            environment.setActiveProfiles(profile);
        }
        return environment;
    }

    @Test
    @DisplayName("dev + 生产 marker 存在 → 一条 ERROR，点名四条回落链（核心用例：这条必须真的会响）")
    void devOnProductionHost_logsError(@TempDir Path tmp) throws IOException {
        Path marker = tmp.resolve("env");
        Files.writeString(marker, "DB_USERNAME=klearvoy\n");

        new DevProfileProductionGuard(env("dev"), marker.toString()).run();

        assertEquals(1, appender.list.size(), "应恰好一条告警");
        ILoggingEvent event = appender.list.get(0);
        assertEquals(Level.ERROR, event.getLevel(), "必须是 ERROR（prod 下 ERROR 会另进 error 日志）");
        String message = event.getFormattedMessage();
        assertTrue(message.contains("CORS"), "要点名 CORS 回落：" + message);
        assertTrue(message.contains("allowCredentials"), "要点名 `*`+credentials 的危险组合：" + message);
        assertTrue(message.contains("OSS"), "要点名 OSS 回落：" + message);
        assertTrue(message.contains("ddl-auto"), "要点名 ddl-auto 回落：" + message);
        assertTrue(message.contains("cookie-secure"), "要点名 cookie-secure 回落：" + message);
        assertTrue(message.contains("SPRING_PROFILES_ACTIVE=prod"),
                "要给出可直接照做的修法：" + message);
    }

    @Test
    @DisplayName("dev + 无 marker（本机开发 / CI）→ 静默，不误报")
    void devOnLocalHost_isSilent(@TempDir Path tmp) {
        Path missing = tmp.resolve("does-not-exist");

        new DevProfileProductionGuard(env("dev"), missing.toString()).run();

        assertTrue(appender.list.isEmpty(), "本机/CI 不得告警：" + appender.list);
    }

    @Test
    @DisplayName("prod + marker 存在（走 systemd 的正常路径）→ 静默，不误报")
    void prodOnProductionHost_isSilent(@TempDir Path tmp) throws IOException {
        Path marker = tmp.resolve("env");
        Files.writeString(marker, "DB_USERNAME=klearvoy\n");

        new DevProfileProductionGuard(env("prod"), marker.toString()).run();

        assertTrue(appender.list.isEmpty(), "prod 正常路径不得告警：" + appender.list);
    }

    /**
     * 防空转（第二条）：marker 路径常量必须与 systemd 单元的 {@code EnvironmentFile=} 逐字一致。
     *
     * <p>否则有人把单元里的 {@code EnvironmentFile=} 改到别处，本守卫还在看 {@code /etc/klearvoy/env}
     * —— 那个文件在生产上不再被创建 → 守卫永远不响，变成一条"看起来在保护、其实从不触发"的死代码。
     */
    @Test
    @DisplayName("防空转：marker 常量与 systemd 单元的 EnvironmentFile= 逐字一致")
    void markerPath_matchesSystemdUnit() throws IOException {
        Path unit = repoRoot().resolve("deploy/systemd/klearvoy-backend.service");
        assertTrue(Files.isReadable(unit), "找不到 systemd 单元文件：" + unit);

        String envFileLine = Files.readString(unit).lines()
                .map(String::trim)
                .filter(line -> line.startsWith("EnvironmentFile="))
                .findFirst()
                .orElseThrow(() -> new AssertionError("单元里没有 EnvironmentFile= 行：" + unit));

        assertEquals("EnvironmentFile=" + DevProfileProductionGuard.DEFAULT_PROD_ENV_FILE,
                envFileLine,
                "改了 systemd 的 EnvironmentFile 却忘了改守卫的 marker 路径 → 守卫会空转");
    }

    /** 从当前工作目录向上找仓库根（含 deploy/systemd 的那一级）。 */
    private static Path repoRoot() {
        Path p = Paths.get("").toAbsolutePath();
        while (p != null && !Files.isDirectory(p.resolve("deploy/systemd"))) {
            p = p.getParent();
        }
        assertNotNull(p, "找不到 deploy/systemd —— 本测试须在仓库内运行");
        return p;
    }
}
