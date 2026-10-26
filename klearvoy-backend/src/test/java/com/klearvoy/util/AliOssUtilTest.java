package com.klearvoy.util;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.klearvoy.exception.OssNotConfiguredException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * {@code AliOssUtil} 的桶判定与 fail-closed 行为。
 *
 * <p><b>为什么单独建这个测试类</b>：{@code hasPrivateBucket()} 此前只被 {@code FileServiceTest} 用
 * Mockito 桩间接覆盖——桩掉了就没测，等于"同名时是否 fail-closed"这条安全行为没有任何真实断言。
 * 本类用 {@link ReflectionTestUtils} 直接设 {@code @Value} 字段（{@code AliOssUtil} 是 {@code @Component}，
 * 但这里刻意不起 Spring 上下文：起上下文会把真实的 OSS 客户端初始化带进来，而本类只关心纯函数式的判定）。
 *
 * <p>另一条主结论用 Logback {@code ListAppender} 抓**真实日志事件**（照
 * {@code OssCredentialProductionCheckTest} 的写法）——{@code init()} 里"同名"与"未配置"是两条不同的
 * WARN，只断言"打了 WARN"会把两条混为一谈。
 */
class AliOssUtilTest {

    private static final String PUBLIC_BUCKET = "aliyun.oss.bucket-name";
    private static final String PRIVATE_BUCKET = "aliyun.oss.private-bucket-name";

    /** 造一个只设了桶名字段的 {@code AliOssUtil}（不触发 {@code init()}，不建 OSS 客户端）。 */
    private static AliOssUtil util(String publicBucket, String privateBucket) {
        AliOssUtil util = new AliOssUtil();
        ReflectionTestUtils.setField(util, "bucketName", publicBucket);
        ReflectionTestUtils.setField(util, "privateBucketName", privateBucket);
        return util;
    }

    /**
     * 造一个**凭据缺失**的 util（{@code isConfigured()} 为 false）并按需设置 mock 开关。
     *
     * <p>桶名照常给全，是为了区隔"没配 OSS"与"没配私有桶"两件事——本组用例只关心前者。
     */
    private static AliOssUtil unconfigured(boolean mockEnabled) {
        AliOssUtil util = util("klearvoy", "klearvoy-private");
        ReflectionTestUtils.setField(util, "mockEnabled", mockEnabled);
        return util;
    }

    private static MockMultipartFile png() {
        return new MockMultipartFile("file", "logo.png", "image/png", new byte[]{1, 2, 3});
    }

    @Test
    @DisplayName("私有桶留空 / 全空白 / your- 占位符 → hasPrivateBucket() 为 false")
    void hasPrivateBucket_blankOrPlaceholder_isFalse() {
        // 实现退化成"只判 null"（漏掉空白/占位符）→ 这条红。
        assertFalse(util("klearvoy", null).hasPrivateBucket());
        assertFalse(util("klearvoy", "").hasPrivateBucket());
        assertFalse(util("klearvoy", "   ").hasPrivateBucket());
        assertFalse(util("klearvoy", "your-private-bucket-name").hasPrivateBucket());
    }

    @Test
    @DisplayName("私有桶可用且与公共桶不同 → hasPrivateBucket() 为 true")
    void hasPrivateBucket_distinctUsable_isTrue() {
        assertTrue(util("klearvoy", "klearvoy-private").hasPrivateBucket());
    }

    @Test
    @DisplayName("私有桶可用但与公共桶完全相同 → hasPrivateBucket() 为 false（fail-closed）")
    void hasPrivateBucket_sameAsPublic_isFalse() {
        // 本次改动最关键的一条：把 hasPrivateBucket() 里的 "&& !isSameBucket(...)" 去掉，
        // 同名时它仍会被当成"有私有桶"，敏感文档静默落进公共读桶——这条会红。
        assertFalse(util("klearvoy", "klearvoy").hasPrivateBucket());
    }

    @Test
    @DisplayName("仅大小写不同（Klearvoy / klearvoy）→ hasPrivateBucket() 为 false")
    void hasPrivateBucket_caseOnlyDifferent_isFalse() {
        // 钉住 isSameBucket 用 equalsIgnoreCase：退化成 equals → 这条红。
        assertFalse(util("klearvoy", "Klearvoy").hasPrivateBucket());
        assertFalse(util("Klearvoy", "klearvoy").hasPrivateBucket());
    }

    @Test
    @DisplayName("两侧带空白（\" klearvoy \" / \"klearvoy\"）→ hasPrivateBucket() 为 false（trim 生效）")
    void hasPrivateBucket_whitespaceVariants_isFalse() {
        // 钉住 isSameBucket 的 trim：去掉 trim → 这条红（带空白的同一个桶被当成两个桶而放行）。
        assertFalse(util("klearvoy", " klearvoy ").hasPrivateBucket());
    }

    @Test
    @DisplayName("公共桶不可用（占位符/空）+ 私有桶可用 → hasPrivateBucket() 为 true（无冲突）")
    void hasPrivateBucket_publicNotUsable_isTrue() {
        // 钉住"isSameBucket 要求两侧都可用"：实现若把"公共桶没配"也当成冲突（或把判定写成恒 false），
        // 这条红。
        assertTrue(util("your-bucket-name", "klearvoy-private").hasPrivateBucket());
        assertTrue(util(null, "klearvoy-private").hasPrivateBucket());
        assertTrue(util("", "klearvoy-private").hasPrivateBucket());
    }

    @Test
    @DisplayName("resolveBucket(true) + 同名 → 抛 IllegalStateException，文案点名两个属性与'同一个'")
    void resolveBucket_sensitiveSameBucket_throws() {
        IllegalStateException ex = assertThrows(IllegalStateException.class,
                () -> util("klearvoy", "klearvoy").resolveBucket(true));

        String message = ex.getMessage();
        assertTrue(message.contains(PRIVATE_BUCKET), "要点出私有桶配置项：" + message);
        assertTrue(message.contains(PUBLIC_BUCKET), "要点出公共桶配置项（同名这一原因）：" + message);
        assertTrue(message.contains("同一个"), "要说明是'配成同一个'这一否定原因：" + message);
    }

    @Test
    @DisplayName("resolveBucket(true) + 私有桶可用且不同 → 返回私有桶名")
    void resolveBucket_sensitiveDistinct_returnsPrivate() {
        assertEquals("klearvoy-private", util("klearvoy", "klearvoy-private").resolveBucket(true));
    }

    @Test
    @DisplayName("resolveBucket(true) + 私有桶留空 → 抛异常（原有行为，不回归）")
    void resolveBucket_sensitiveNoPrivateBucket_throws() {
        assertThrows(IllegalStateException.class, () -> util("klearvoy", "").resolveBucket(true));
    }

    @Test
    @DisplayName("resolveBucket(false) 恒返回公共桶名（不受私有桶配置影响）")
    void resolveBucket_nonSensitive_returnsPublic() {
        assertEquals("klearvoy", util("klearvoy", "").resolveBucket(false));
        assertEquals("klearvoy", util("klearvoy", "klearvoy").resolveBucket(false));
    }

    @Test
    @DisplayName("isSameBucket：任一侧 null / 空 / 全空白 / 占位符 → false（两侧都必须可用）")
    void isSameBucket_requiresBothUsable() {
        assertFalse(AliOssUtil.isSameBucket(null, "klearvoy"));
        assertFalse(AliOssUtil.isSameBucket("klearvoy", null));
        assertFalse(AliOssUtil.isSameBucket("", ""));
        assertFalse(AliOssUtil.isSameBucket("  ", "  "));
        assertFalse(AliOssUtil.isSameBucket("${OSS_BUCKET_NAME}", "${OSS_BUCKET_NAME}"));
        assertFalse(AliOssUtil.isSameBucket("your-bucket-name", "your-bucket-name"));
        assertTrue(AliOssUtil.isSameBucket("klearvoy", " klearvoy "));
        assertTrue(AliOssUtil.isSameBucket("Klearvoy", "klearvoy"));
        assertFalse(AliOssUtil.isSameBucket("klearvoy", "klearvoy-private"));
    }

    @Test
    @DisplayName("init() 两桶同名 → 打的是点明同名的 WARN，不是'未配置'那条")
    void init_sameBucket_warnsSameNameNotUnconfigured() {
        // 防"顺手把同名并回 else 分支"：实现若删掉同名分支，同名会掉进"未配置"分支，
        // 本用例的文案断言（须含桶名与'同一个'，且不得含'未配置私有 bucket'）会红。
        AliOssUtil util = new AliOssUtil();
        ReflectionTestUtils.setField(util, "endpoint", "oss-cn-guangzhou.aliyuncs.com");
        ReflectionTestUtils.setField(util, "bucketName", "klearvoy");
        ReflectionTestUtils.setField(util, "privateBucketName", "klearvoy");
        ReflectionTestUtils.setField(util, "accessKeyId", "LTAI0exampleKeyId00");
        ReflectionTestUtils.setField(util, "accessKeySecret", "exampleSecret000000000000000000");

        Logger logger = (Logger) LoggerFactory.getLogger(AliOssUtil.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);
        try {
            util.init();
        } finally {
            logger.detachAppender(appender);
            appender.stop();
            util.destroy();
        }

        List<ILoggingEvent> warns = appender.list.stream()
                .filter(event -> event.getLevel() == Level.WARN)
                .toList();
        assertEquals(1, warns.size(), "应恰好一条 WARN：" + appender.list);
        String message = warns.get(0).getFormattedMessage();
        assertTrue(message.contains("klearvoy"), "要点名是哪个桶同名：" + message);
        assertTrue(message.contains("同一个"), "要说明是'配成同一个'：" + message);
        assertFalse(message.contains("未配置私有 bucket"),
                "同名不是'未配置'，不能落进那条分支：" + message);
    }

    // ============ 未配置 OSS 时：mock 必须显式开启，否则拒绝（R-06） ============

    @Test
    @DisplayName("未配置 OSS 且未开 mock → 五个方法各自拒绝，getOperation() 点名是哪一步")
    void unconfigured_mockDisabled_eachOperationRejected() {
        // 这是本次加严的核心。此前这五处**静默返回假结果**：
        //   · upload   → 假 URL 被 FileService 当真落进 files.file_url（站点上的图永远是裂的，
        //                且无从追溯是哪一次上传坏的）；
        //   · delete   → 假装成功（真身永不被删，存储只增不减）；
        //   · exists   → 恒 false（对账把在库对象当孤儿）；
        //   · getFileSize → 恒 0；
        //   · generatePresignedDownloadUrl → 签出一个不存在的地址。
        // 把 requireMockEnabled(...) 从任一方法里删掉 → 对应那一条红。
        AliOssUtil util = unconfigured(false);

        OssNotConfiguredException upload = assertThrows(OssNotConfiguredException.class,
                () -> util.upload(png(), "products", false));
        assertEquals("upload", upload.getOperation());

        OssNotConfiguredException delete = assertThrows(OssNotConfiguredException.class,
                () -> util.delete("images/products/a.png", false));
        assertEquals("delete", delete.getOperation());

        OssNotConfiguredException exists = assertThrows(OssNotConfiguredException.class,
                () -> util.exists("images/products/a.png", false));
        assertEquals("exists", exists.getOperation());

        OssNotConfiguredException size = assertThrows(OssNotConfiguredException.class,
                () -> util.getFileSize("images/products/a.png", false));
        assertEquals("getFileSize", size.getOperation());

        OssNotConfiguredException presigned = assertThrows(OssNotConfiguredException.class,
                () -> util.generatePresignedDownloadUrl("files/document/a.pdf", true, 600L));
        assertEquals("generatePresignedDownloadUrl", presigned.getOperation());
    }

    @Test
    @DisplayName("拒绝的文案要可执行：点名开关、两个凭据变量、被拒的那一步、以及此前的假结果")
    void unconfigured_exceptionMessageIsActionable() {
        // 这条异常刻意**没有** @ExceptionHandler —— 它会落到兜底 500 + log.error，日志是唯一出口。
        // 所以文案必须自己说清"怎么修"：只说"OSS 未配置"等于让运维去翻代码，而它每次调用都必然发生。
        AliOssUtil util = unconfigured(false);

        String message = assertThrows(OssNotConfiguredException.class,
                () -> util.delete("images/products/a.png", false)).getMessage();

        assertTrue(message.contains("app.oss.mock-enabled"), "要点名开关：" + message);
        assertTrue(message.contains("OSS_ACCESS_KEY_ID"), "要点名凭据变量：" + message);
        assertTrue(message.contains("OSS_ACCESS_KEY_SECRET"), "要点名凭据变量：" + message);
        assertTrue(message.contains("delete"), "要点名被拒的操作：" + message);
        assertTrue(message.contains("mock-oss.example.com"),
                "要说明此前返回的是什么假结果，否则读者不知道这条加严改掉了什么：" + message);
    }

    @Test
    @DisplayName("显式开了 mock → 五个方法仍返回原形状（假 URL / 删除不抛 / exists 假 / size 0）")
    void unconfigured_mockEnabled_keepsOriginalMockShapes() throws Exception {
        // 加严不能把"本地 / CI 想把接口流程跑通"这条正常需求一起掐死——开关就是给这个用的。
        // 若把守卫写成无条件抛（漏判 mockEnabled）→ 这条红。
        AliOssUtil util = unconfigured(true);

        AliOssUtil.UploadResult uploaded = util.upload(png(), "products", false);
        assertTrue(uploaded.objectName().startsWith("images/products/"), uploaded.objectName());
        assertTrue(uploaded.fileUrl().startsWith("https://mock-oss.example.com/klearvoy/images/products/"),
                "mock URL 形状要与此前一致：" + uploaded.fileUrl());

        assertNull(util.upload(png(), "document", true).fileUrl(), "敏感文件即便 mock 也不能给公开地址");

        assertDoesNotThrow(() -> util.delete("images/products/a.png", false));
        assertFalse(util.exists("images/products/a.png", false));
        assertEquals(0L, util.getFileSize("images/products/a.png", false).longValue());

        String presigned = util.generatePresignedDownloadUrl("files/document/a.pdf", true, 600L);
        assertTrue(presigned.startsWith("https://mock-oss.example.com/klearvoy-private/files/document/a.pdf"),
                "mock 下也要如实反映目标桶（敏感 → 私有桶）：" + presigned);
    }

    @Test
    @DisplayName("开关的默认值是 false：没被注入时**默认拒绝**，不是默认放行")
    void mockEnabled_defaultsToFalse() {
        // @Value("${app.oss.mock-enabled:false}") 的冒号后面就是"配置缺失时"的行为。
        // 有人为了本地方便把默认值改成 true → 这条红，且生产漏配会重新变成静默假数据。
        assertThrows(OssNotConfiguredException.class,
                () -> new AliOssUtil().delete("images/products/a.png", false));
    }

    @Test
    @DisplayName("init()：未开 mock → WARN 指向会抛异常；开了 mock → WARN 警示结果不可当真")
    void init_unconfigured_warnsAccordingToMockFlag() {
        // 两条文案对应两种完全不同的修法：没开开关的要查"凭据为什么没注入"，开了的要查
        // "是不是本地 / CI 环境"。合成一句会让人两头跑，所以分两条钉住（同 init_sameBucket 的判据）。
        List<String> disabled = unconfiguredWarns(false);
        assertEquals(1, disabled.size(), "应恰好一条 WARN：" + disabled);
        assertTrue(disabled.get(0).contains("OssNotConfiguredException"),
                "没开 mock 时要说明调用会抛异常：" + disabled.get(0));
        assertFalse(disabled.get(0).contains("不可当真"), "没开 mock 时不该描述 mock 结果：" + disabled.get(0));

        List<String> enabled = unconfiguredWarns(true);
        assertEquals(1, enabled.size(), "应恰好一条 WARN：" + enabled);
        assertTrue(enabled.get(0).contains("app.oss.mock-enabled=true"),
                "要点明是开关打开的：" + enabled.get(0));
        assertTrue(enabled.get(0).contains("不可当真"), "要警示这些结果是假的：" + enabled.get(0));
    }

    /** 跑一次 {@code init()}，收集它打的 WARN 文案（不建客户端：凭据本就缺失）。 */
    private static List<String> unconfiguredWarns(boolean mockEnabled) {
        AliOssUtil util = unconfigured(mockEnabled);
        ReflectionTestUtils.setField(util, "endpoint", "oss-cn-guangzhou.aliyuncs.com");

        Logger logger = (Logger) LoggerFactory.getLogger(AliOssUtil.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);
        try {
            util.init();
        } finally {
            logger.detachAppender(appender);
            appender.stop();
            util.destroy();
        }

        return appender.list.stream()
                .filter(event -> event.getLevel() == Level.WARN)
                .map(ILoggingEvent::getFormattedMessage)
                .toList();
    }
}
