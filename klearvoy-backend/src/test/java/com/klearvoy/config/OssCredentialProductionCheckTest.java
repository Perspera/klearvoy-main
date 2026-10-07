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
 * 生产 OSS 凭据自检：只在 {@code prod} 且凭据不是可用值时发一条 ERROR，
 * 其余情况必须**完全静默**（否则开发/CI 每次启动都刷 ERROR，告警很快被当噪声忽略，比不打更坏）。
 *
 * <p>与 {@code DdlAutoProductionCheckTest} 同款：用 Logback 的 {@code ListAppender} 抓**真实日志事件**，
 * 而不是断言某个返回值——这条自检的唯一产物就是日志，只测"决定函数返回了什么"的话，
 * 把 {@code log.error} 写成 {@code log.debug}、或 logger 名写错导致事件被级别过滤掉，测试都照样绿。
 * 反证在前四条用例里——它们断言确实捕获到了事件，所以后面的"静默"不是 appender 没接上造成的空转。
 */
public class OssCredentialProductionCheckTest {

    private static final String ID_PROPERTY = OssCredentialProductionCheck.ACCESS_KEY_ID_PROPERTY;
    private static final String SECRET_PROPERTY = OssCredentialProductionCheck.ACCESS_KEY_SECRET_PROPERTY;
    private static final String BUCKET_PROPERTY = OssCredentialProductionCheck.PRIVATE_BUCKET_PROPERTY;
    private static final String PUBLIC_BUCKET_PROPERTY = OssCredentialProductionCheck.PUBLIC_BUCKET_PROPERTY;

    /**
     * 一个"可用"的私有桶名。
     *
     * <p>凭据类用例都要显式带上它，否则那条独立的 WARN 会混进断言、把"凭据缺了"这条主结论淹掉。
     * 反过来，"私有桶缺了"必须由专门的用例覆盖——不能靠"别的用例恰好没传桶"来间接验证。
     */
    private static final String USABLE_BUCKET = "klearvoy-private";

    private Logger logger;
    private ListAppender<ILoggingEvent> appender;

    @BeforeEach
    void attachAppender() {
        logger = (Logger) LoggerFactory.getLogger(OssCredentialProductionCheck.class);
        appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);
    }

    @AfterEach
    void detachAppender() {
        logger.detachAppender(appender);
        appender.stop();
    }

    private static MockEnvironment env(String profile, String keyId, String secret, String privateBucket) {
        // 不设公共桶的旧调用：等价于公共桶属性不存在（getProperty 返回 null ⇒ 同名判定为 false）。
        return env(profile, keyId, secret, privateBucket, null);
    }

    private static MockEnvironment env(String profile, String keyId, String secret, String privateBucket,
                                       String publicBucket) {
        MockEnvironment environment = new MockEnvironment();
        if (profile != null) {
            environment.setActiveProfiles(profile);
        }
        if (keyId != null) {
            environment.setProperty(ID_PROPERTY, keyId);
        }
        if (secret != null) {
            environment.setProperty(SECRET_PROPERTY, secret);
        }
        if (privateBucket != null) {
            environment.setProperty(BUCKET_PROPERTY, privateBucket);
        }
        if (publicBucket != null) {
            environment.setProperty(PUBLIC_BUCKET_PROPERTY, publicBucket);
        }
        return environment;
    }

    private static void runWith(String profile, String keyId, String secret, String privateBucket) {
        new OssCredentialProductionCheck(env(profile, keyId, secret, privateBucket)).run();
    }

    private static void runWith(String profile, String keyId, String secret, String privateBucket,
                                String publicBucket) {
        new OssCredentialProductionCheck(env(profile, keyId, secret, privateBucket, publicBucket)).run();
    }

    @Test
    @DisplayName("prod + your- 占位符 → fail-fast 抛出 IllegalStateException，且 ERROR 日志点名配置项与要设的环境变量")
    void prodWithPlaceholders_failsFast() {
        IllegalStateException ex = assertThrows(IllegalStateException.class,
                () -> runWith("prod", "your-access-key-id", "your-access-key-secret", USABLE_BUCKET));
        assertTrue(ex.getMessage().contains("fail-fast"), "异常应点明 fail-fast 中止启动：" + ex.getMessage());

        assertEquals(1, appender.list.size(), "应恰好一条 ERROR（私有桶已配好，不该混进第二条）");
        ILoggingEvent event = appender.list.get(0);
        assertEquals(Level.ERROR, event.getLevel(), "必须是 ERROR（prod 下 ERROR 会另进 error 日志）");
        String message = event.getFormattedMessage();
        assertTrue(message.contains(ID_PROPERTY), "要点出是哪个配置项：" + message);
        assertTrue(message.contains(SECRET_PROPERTY), "要点出是哪个配置项：" + message);
        assertTrue(message.contains("OSS_ACCESS_KEY_ID"), "要给出可直接照做的环境变量名：" + message);
        assertTrue(message.contains("OSS_ACCESS_KEY_SECRET"), "要给出可直接照做的环境变量名：" + message);
    }

    @Test
    @DisplayName("prod + 空串 / 全空白 → 也 fail-fast 抛出（占位符解析成功但值为空，启动照过、缺陷照旧静默）")
    void prodWithEmptyValues_failsFast() {
        assertThrows(IllegalStateException.class,
                () -> runWith("prod", "", "", USABLE_BUCKET));
        assertThrows(IllegalStateException.class,
                () -> runWith("prod", "   ", "   ", USABLE_BUCKET));

        assertEquals(2, appender.list.size(), "两种空值形态各应产生一条 ERROR 日志");
        assertEquals(Level.ERROR, appender.list.get(0).getLevel());
        assertEquals(Level.ERROR, appender.list.get(1).getLevel());
    }

    @Test
    @DisplayName("prod + 未解析的 ${...} → 取值阶段即抛异常，到不了本自检（启动更早就失败了）")
    void prodWithUnresolvedPlaceholder_failsEarlierThanThisCheck() {
        // 这条**不是**在测本自检的行为，而是在钉住它的边界：
        // 未解析的占位符在 Environment 取值时就直接抛，应用会在更早的启动阶段（@Value 绑定）失败，
        // 本自检永远看不到这个形态。写下来是为了防止后来者以为"${...} 由本自检兜着"——
        // 本自检真正兜的是**空串**那一形态（占位符解析成功、值为空，启动照过）。
        MockEnvironment environment = env("prod", "${OSS_ACCESS_KEY_ID}", "${OSS_ACCESS_KEY_SECRET}",
                USABLE_BUCKET);

        assertThrows(IllegalArgumentException.class,
                () -> new OssCredentialProductionCheck(environment).run(),
                "未解析占位符应在取值时即失败；若这里不再抛，说明 Spring 的解析语义变了，本自检的覆盖范围需要重新界定");
    }

    @Test
    @DisplayName("prod + 只缺一项 → fail-fast 抛出，且 ERROR 日志只点名缺的那一项")
    void prodWithOnlySecretMissing_failsFast() {
        IllegalStateException ex = assertThrows(IllegalStateException.class,
                () -> runWith("prod", "LTAI0exampleKeyId00", null, USABLE_BUCKET));
        assertTrue(ex.getMessage().contains("fail-fast"), "异常应点明 fail-fast 中止启动：" + ex.getMessage());

        assertEquals(1, appender.list.size());
        String message = appender.list.get(0).getFormattedMessage();
        assertTrue(message.contains(SECRET_PROPERTY), "缺失项要点名：" + message);
        assertTrue(!message.contains(ID_PROPERTY), "已配置的项不该被点名：" + message);
    }

    @Test
    @DisplayName("prod + 凭据与私有桶都可用 → 静默")
    void prodWithUsableValues_isSilent() {
        runWith("prod", "LTAI0exampleKeyId00", "exampleSecret000000000000000000", USABLE_BUCKET);

        assertTrue(appender.list.isEmpty(), "凭据与私有桶都可用时不得刷日志：" + appender.list);
    }

    @Test
    @DisplayName("prod + 凭据可用但私有桶未接线 → 恰好一条 WARN，且**不是** ERROR")
    void prodWithUsableCredentialsButNoPrivateBucket_warnsNotErrors() {
        // 这条钉住"WARN 而不是 ERROR"这个判断本身：级别写错（比如顺手写成 log.error）
        // 会让 prod 每次启动都往 error 日志里塞一条，把真正的静默失效淹掉。
        runWith("prod", "LTAI0exampleKeyId00", "exampleSecret000000000000000000", null);

        assertEquals(1, appender.list.size(), "应恰好一条告警：" + appender.list);
        ILoggingEvent event = appender.list.get(0);
        assertEquals(Level.WARN, event.getLevel(),
                "私有桶缺失是 fail-closed（上传被 400 明确拒绝），不是静默降级 ⇒ 必须是 WARN 而非 ERROR");
        String message = event.getFormattedMessage();
        assertTrue(message.contains(BUCKET_PROPERTY), "要点出是哪个配置项：" + message);
        assertTrue(message.contains("OSS_PRIVATE_BUCKET_NAME"), "要给出可直接照做的环境变量名：" + message);
    }

    @Test
    @DisplayName("prod + 私有桶是 your- 占位符 → 同样按未接线处理（占位符不算可用值）")
    void prodWithPlaceholderPrivateBucket_warns() {
        runWith("prod", "LTAI0exampleKeyId00", "exampleSecret000000000000000000", "your-private-bucket-name");

        assertEquals(1, appender.list.size(), "应恰好一条告警：" + appender.list);
        assertEquals(Level.WARN, appender.list.get(0).getLevel());
    }

    @Test
    @DisplayName("prod + 凭据与私有桶同时缺失 → fail-fast 抛出，且 ERROR 与 WARN 各一条（不许早退把第二条藏起来）")
    void prodWithBadCredentialsAndNoPrivateBucket_failsFast() {
        IllegalStateException ex = assertThrows(IllegalStateException.class,
                () -> runWith("prod", "", "", null));
        assertTrue(ex.getMessage().contains("fail-fast"), "异常应点明 fail-fast 中止启动：" + ex.getMessage());

        assertEquals(2, appender.list.size(), "两个独立缺陷各应有一条，早退会把第二条藏起来：" + appender.list);
        assertEquals(Level.ERROR, appender.list.get(0).getLevel());
        assertEquals(Level.WARN, appender.list.get(1).getLevel());
    }

    @Test
    @DisplayName("非 prod profile → 静默（dev / CI / 默认 profile 都不该告警，dev mock 是特性）")
    void nonProd_isSilent() {
        runWith("dev", "your-access-key-id", "your-access-key-secret", null);
        runWith(null, "", "", null);

        assertTrue(appender.list.isEmpty(), "dev 与默认 profile 不得告警：" + appender.list);
    }

    @Test
    @DisplayName("prod + 私有桶与公共桶同名 → fail-fast 抛出，且恰好一条 ERROR（不是 WARN），点名两个属性与两个环境变量")
    void prodWithSameBucket_failsFast() {
        // 钉住"两桶同名必须是 ERROR"这个判断本身：实现退化成 WARN → 级别断言红；
        // 漏掉这条分支 → 数量断言（应恰好一条）红；文案漏字段 → contains 断言红。
        IllegalStateException ex = assertThrows(IllegalStateException.class,
                () -> runWith("prod", "LTAI0exampleKeyId00", "exampleSecret000000000000000000",
                        "klearvoy", "klearvoy"));
        assertTrue(ex.getMessage().contains("fail-fast"), "异常应点明 fail-fast 中止启动：" + ex.getMessage());

        assertEquals(1, appender.list.size(), "应恰好一条 ERROR：" + appender.list);
        ILoggingEvent event = appender.list.get(0);
        assertEquals(Level.ERROR, event.getLevel(),
                "两桶同名是静默降级（全站产品图 403）⇒ 必须是 ERROR 且 fail-fast");
        String message = event.getFormattedMessage();
        assertTrue(message.contains(PUBLIC_BUCKET_PROPERTY), "要点出公共桶配置项：" + message);
        assertTrue(message.contains(BUCKET_PROPERTY), "要点出私有桶配置项：" + message);
        assertTrue(message.contains("OSS_BUCKET_NAME"), "要给出公共桶环境变量名：" + message);
        assertTrue(message.contains("OSS_PRIVATE_BUCKET_NAME"), "要给出私有桶环境变量名：" + message);
    }

    @Test
    @DisplayName("prod + 两桶仅大小写不同 → 同样 fail-fast 抛出（OSS 桶名只允许小写，大小写差异不可能对应两个桶）")
    void prodWithCaseOnlyDifferentBuckets_failsFast() {
        // 钉住 equalsIgnoreCase 而非 equals：实现退化成 equals → 这条红
        // （Klearvoy / klearvoy 是同一个桶，却被当成两个不同桶而放行）。
        assertThrows(IllegalStateException.class,
                () -> runWith("prod", "LTAI0exampleKeyId00", "exampleSecret000000000000000000",
                        "Klearvoy", "klearvoy"));

        assertEquals(1, appender.list.size(), "应恰好一条 ERROR：" + appender.list);
        assertEquals(Level.ERROR, appender.list.get(0).getLevel(),
                "大小写不同仍是同一个桶 ⇒ 必须 ERROR 且 fail-fast");
    }

    @Test
    @DisplayName("prod + 两桶不同名 → 静默（正常配置不该刷日志）")
    void prodWithDistinctBuckets_isSilent() {
        // 钉住"不误报"：正常配置（公共 klearvoy / 私有 klearvoy-private）不得产生任何日志，
        // 否则一条常驻 ERROR 会被当成噪声忽略。实现把判定写成"总是 true" → 这条红。
        runWith("prod", "LTAI0exampleKeyId00", "exampleSecret000000000000000000",
                "klearvoy-private", "klearvoy");

        assertTrue(appender.list.isEmpty(), "两桶不同名时不得刷日志：" + appender.list);
    }

    @Test
    @DisplayName("非 prod + 两桶同名 → 静默（dev / CI 不该刷日志）")
    void nonProdWithSameBucket_isSilent() {
        // 钉住 profile 闸门在"两桶同名"分支之前仍然生效：dev / 默认 profile 下即使配错也不告警
        // （dev mock 是特性）。实现把同名分支挪到 profile 判断之前 → 这条红。
        runWith("dev", "LTAI0exampleKeyId00", "exampleSecret000000000000000000",
                "klearvoy", "klearvoy");
        runWith(null, "LTAI0exampleKeyId00", "exampleSecret000000000000000000",
                "klearvoy", "klearvoy");

        assertTrue(appender.list.isEmpty(), "非 prod 不得因两桶同名而告警：" + appender.list);
    }

    @Test
    @DisplayName("prod + 两桶同名且凭据不可用 → fail-fast 抛出，且两条 ERROR 都落盘（不许早退把第二条藏起来）")
    void prodWithBadCredentialsAndSameBucket_failsFast() {
        // 钉住"不早退"：凭据 ERROR 与同名 ERROR 是两个独立缺陷，都要被看见后再抛。
        IllegalStateException ex = assertThrows(IllegalStateException.class,
                () -> runWith("prod", "", "", "klearvoy", "klearvoy"));
        assertTrue(ex.getMessage().contains("fail-fast"), "异常应点明 fail-fast 中止启动：" + ex.getMessage());

        assertEquals(2, appender.list.size(), "两个独立缺陷各应有一条 ERROR：" + appender.list);
        assertEquals(Level.ERROR, appender.list.get(0).getLevel());
        assertEquals(Level.ERROR, appender.list.get(1).getLevel());
    }

    /**
     * 键名必须真的能解析出值。
     *
     * <p>这是这条自检最容易**静默失效**的地方：本类其余用例用的都是同一批常量，把
     * {@code aliyun.oss.access-key-id} 拼错一位，它们照样全绿，而线上永远收不到告警——
     * 恰好就是这条自检想消灭的那种失败。所以这里从真实的 {@code application.yml} 加载属性源、
     * 用同一批常量去取值，键名对不上就是 {@code null}。
     *
     * <p>不断言"默认值是 your- 占位符"：那天默认值换成真实形态时这条仍应保持绿（它只管键名对得上），
     * "prod 下占位符要告警"由上面的行为用例覆盖。
     */
    @Test
    @DisplayName("常量键名与 application.yml 对得上（拼错就会静默失效，必须由真实配置源兜底）")
    void propertyKeys_matchApplicationYml() throws IOException {
        List<PropertySource<?>> sources = new YamlPropertySourceLoader()
                .load("application.yml", new ClassPathResource("application.yml"));
        ConfigurableEnvironment environment = new StandardEnvironment();
        sources.forEach(source -> environment.getPropertySources().addLast(source));

        assertNotNull(environment.getProperty(ID_PROPERTY),
                "application.yml 里取不到 " + ID_PROPERTY + "：常量拼错了，这条自检永远不会响");
        assertNotNull(environment.getProperty(SECRET_PROPERTY),
                "application.yml 里取不到 " + SECRET_PROPERTY + "：常量拼错了，这条自检永远不会响");
        // 私有桶键同受此守卫：常量拼错 → 取值恒为 null → WARN 每次启动都误报
        // （比"不响"更难察觉——一条永远在响的告警会被当成噪声忽略）。
        assertNotNull(environment.getProperty(BUCKET_PROPERTY),
                "application.yml 里取不到 " + BUCKET_PROPERTY + "：常量拼错了，这条自检会变成常驻噪声");
        // 公共桶键同受此守卫：常量拼错 → 取值恒为 null → "两桶同名"的判定永远不响
        // （application.yml:72 有 bucket-name: your-bucket-name，键名对得上）。
        assertNotNull(environment.getProperty(PUBLIC_BUCKET_PROPERTY),
                "application.yml 里取不到 " + PUBLIC_BUCKET_PROPERTY + "：常量拼错了，两桶同名这条守卫永远不会响");
    }
}
