package com.klearvoy.util;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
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
}
