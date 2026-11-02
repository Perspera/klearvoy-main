package com.klearvoy.translation;

import com.klearvoy.exception.BusinessException;
import com.klearvoy.translation.TranslationBaseUrlPolicy.HostResolver;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 机翻 baseUrl 的目标约束。字面量用 {@link InetAddress#getByName} 即可，不访问网络；
 * 域名用注入的解析器，避免单测去解析公网。
 */
class TranslationBaseUrlPolicyTest {

    /** 字面量和危险名字不应触发 DNS。一旦触发，测试直接失败。 */
    private static final HostResolver BOOM = host -> {
        throw new AssertionError("不应解析：" + host);
    };

    private static final HostResolver PUBLIC = host -> new InetAddress[] {addr("1.1.1.1")};

    private static InetAddress addr(String literal) {
        try {
            return InetAddress.getByName(literal);
        } catch (UnknownHostException e) {
            throw new AssertionError(e);
        }
    }

    @ParameterizedTest(name = "公网 https 可以保存：{0}")
    @ValueSource(strings = {
            "https://api.deepseek.com/v1",
            "https://api.openai.com/v1",
            "https://dashscope.aliyuncs.com/compatible-mode/v1",
            "https://api.deepseek.com:443/v1",
            "HTTPS://api.deepseek.com/v1/",
            "https://api.internal.example.com/v1"
    })
    void allowsPublicHttpsProviders(String url) {
        assertDoesNotThrow(() -> TranslationBaseUrlPolicy.assertAllowed(url, PUBLIC));
    }

    @ParameterizedTest(name = "公网字面量不查 DNS：{0}")
    @ValueSource(strings = {
            "https://1.1.1.1/v1",
            "https://8.8.8.8/v1",
            "https://172.32.0.1/v1",
            "https://11.0.0.1/v1",
            "https://100.63.255.255/v1",
            "https://100.128.0.1/v1",
            "https://169.253.0.1/v1",
            "https://192.169.0.1/v1",
            "https://128.0.0.1/v1",
            "https://223.0.0.1/v1",
            "https://[2606:4700:4700::1111]/v1"
    })
    void allowsPublicLiteralsWithoutDns(String url) {
        assertDoesNotThrow(() -> TranslationBaseUrlPolicy.assertAllowed(url, BOOM));
    }

    @ParameterizedTest(name = "回环 / 内网 / 元数据字面量拒绝：{0}")
    @ValueSource(strings = {
            "https://127.0.0.1/v1",
            "https://127.0.0.2:8443/v1",
            "https://0.0.0.0/v1",
            "https://0.1.2.3/v1",
            "https://10.0.0.1/v1",
            "https://10.255.255.255/v1",
            "https://172.16.0.1/v1",
            "https://172.31.255.255/v1",
            "https://192.168.1.1/v1",
            "https://169.254.169.254/latest/meta-data",
            "https://169.254.0.1/v1",
            "https://100.64.0.1/v1",
            "https://100.100.100.200/latest/meta-data",
            "https://100.127.255.255/v1",
            "https://192.0.0.1/v1",
            "https://192.0.2.1/v1",
            "https://198.18.0.1/v1",
            "https://198.51.100.1/v1",
            "https://203.0.113.1/v1",
            "https://224.0.0.1/v1",
            "https://240.0.0.1/v1",
            "https://255.255.255.255/v1",
            "https://[::1]/v1",
            "https://[::]/v1",
            "https://[fe80::1]/v1",
            "https://[fd00:ec2::254]/latest/meta-data",
            "https://[fc00::1]/v1",
            "https://[::ffff:127.0.0.1]/v1",
            "https://[::ffff:169.254.169.254]/v1",
            "https://[::ffff:10.0.0.1]/v1",
            "https://[2002:7f00:1::]/v1",
            "https://[2002:a9fe:a9fe::]/v1",
            "https://[2001:0:1234:5678:9abc:def0:1234:5678]/v1",
            "https://[2001:db8::1]/v1",
            "https://[64:ff9b::7f00:1]/v1",
            "https://[64:ff9b:1::1]/v1"
    })
    void rejectsPrivateLoopbackAndMetadataLiterals(String url) {
        BusinessException ex = assertThrows(BusinessException.class,
                () -> TranslationBaseUrlPolicy.assertAllowed(url, BOOM));
        assertTrue(ex.getMessage().contains("已拒绝"), ex.getMessage());
    }

    @ParameterizedTest(name = "歧义数字地址拒绝：{0}")
    @ValueSource(strings = {
            "https://2130706433/v1",
            "https://0177.0.0.1/v1",
            "https://127.1/v1",
            "https://127.0.0.01/v1",
            "https://0x7f.0.0.1/v1",
            "https://0x7f000001/v1"
    })
    void rejectsAmbiguousNumericHosts(String url) {
        BusinessException ex = assertThrows(BusinessException.class,
                () -> TranslationBaseUrlPolicy.assertAllowed(url, BOOM));
        assertTrue(ex.getMessage().contains("已拒绝"), ex.getMessage());
    }

    @ParameterizedTest(name = "危险主机名不查 DNS：{0}")
    @ValueSource(strings = {
            "https://localhost/v1",
            "https://LOCALHOST/v1",
            "https://localhost./v1",
            "https://foo.localhost/v1",
            "https://metadata.google.internal/computeMetadata/v1",
            "https://metadata.google.com/v1",
            "https://metadata.azure.com/v1",
            "https://metadata.tencentyun.com/latest/meta-data",
            "https://printer.local/v1",
            "https://db.internal/v1",
            "https://kubernetes.default.svc/v1",
            "https://nas.home/v1",
            "https://files.corp/v1"
    })
    void rejectsBlockedNamesWithoutDns(String url) {
        BusinessException ex = assertThrows(BusinessException.class,
                () -> TranslationBaseUrlPolicy.assertAllowed(url, BOOM));
        assertTrue(ex.getMessage().contains("已拒绝"), ex.getMessage());
    }

    @Test
    @DisplayName("单标签主机名拒绝（搜索域可能把它补成内网名）")
    void rejectsSingleLabelHostname() {
        BusinessException ex = assertThrows(BusinessException.class,
                () -> TranslationBaseUrlPolicy.assertAllowed("https://deepseek/v1", BOOM));
        assertTrue(ex.getMessage().contains("完整域名"), ex.getMessage());
    }

    @ParameterizedTest(name = "明文或其它协议拒绝：{0}")
    @ValueSource(strings = {
            "http://127.0.0.1/v1",
            "http://169.254.169.254/latest/meta-data",
            "http://api.deepseek.com/v1",
            "HTTP://api.deepseek.com/v1",
            "ftp://api.deepseek.com/v1",
            "api.deepseek.com/v1"
    })
    void rejectsNonHttps(String url) {
        BusinessException ex = assertThrows(BusinessException.class,
                () -> TranslationBaseUrlPolicy.assertAllowed(url, BOOM));
        assertTrue(ex.getMessage().contains("https"), ex.getMessage());
    }

    @ParameterizedTest(name = "结构非法拒绝：{0}")
    @ValueSource(strings = {
            "https://api.deepseek.com/v1?x=1",
            "https://api.deepseek.com/v1#frag",
            "https://api.deepseek.com/%31",
            "https://api..deepseek.com/v1",
            "https://-api.deepseek.com/v1",
            "https://api.deepseek.com:0/v1"
    })
    void rejectsIllegalShape(String url) {
        assertThrows(BusinessException.class,
                () -> TranslationBaseUrlPolicy.assertAllowed(url, BOOM));
    }

    @Test
    @DisplayName("用户信息被拒绝，且错误信息里不回显这段秘密")
    void rejectsUserInfoWithoutEchoingIt() {
        BusinessException ex = assertThrows(BusinessException.class,
                () -> TranslationBaseUrlPolicy.assertAllowed(
                        "https://leakmarker@api.deepseek.com/v1", BOOM));
        assertTrue(ex.getMessage().contains("已拒绝"), ex.getMessage());
        assertFalse(ex.getMessage().contains("leakmarker"), ex.getMessage());
    }

    @Test
    @DisplayName("任一解析结果落在元数据地址上就拒绝（重绑定 / 混合 A+AAAA）")
    void rejectsWhenAnyResolvedAddressIsMetadata() {
        HostResolver resolver = host -> new InetAddress[] {addr("1.1.1.1"), addr("169.254.169.254")};
        BusinessException ex = assertThrows(BusinessException.class,
                () -> TranslationBaseUrlPolicy.assertAllowed("https://rebind.example/v1", resolver));
        assertTrue(ex.getMessage().contains("169.254.169.254"), ex.getMessage());
        assertTrue(ex.getMessage().contains("rebind.example"), ex.getMessage());
    }

    @Test
    @DisplayName("解析到内网地址拒绝")
    void rejectsWhenResolvedAddressIsPrivate() {
        HostResolver resolver = host -> new InetAddress[] {addr("10.1.2.3")};
        assertThrows(BusinessException.class,
                () -> TranslationBaseUrlPolicy.assertAllowed("https://rebind.example/v1", resolver));
    }

    @Test
    @DisplayName("解析失败或空结果：拒绝，不把 key 发往未知主机")
    void rejectsWhenResolutionFails() {
        HostResolver missing = host -> {
            throw new UnknownHostException(host);
        };
        HostResolver empty = host -> new InetAddress[0];
        assertThrows(BusinessException.class,
                () -> TranslationBaseUrlPolicy.assertAllowed("https://missing.example/v1", missing));
        assertThrows(BusinessException.class,
                () -> TranslationBaseUrlPolicy.assertAllowed("https://missing.example/v1", empty));
    }

    @Test
    @DisplayName("两条都是公网地址则放行，并把主机名规范成小写、去掉末尾点再解析")
    void allowsWhenEveryResolvedAddressIsPublic() {
        AtomicReference<String> seen = new AtomicReference<>();
        HostResolver resolver = host -> {
            seen.set(host);
            return new InetAddress[] {addr("1.1.1.1"), addr("8.8.8.8")};
        };
        assertDoesNotThrow(() -> TranslationBaseUrlPolicy.assertAllowed(
                "https://API.DeepSeek.com./v1", resolver));
        assertEquals("api.deepseek.com", seen.get());
    }

    @Test
    @DisplayName("启动路径不解析 DNS：公网名字放行，字面量内网和明文 http 仍拒绝")
    void startupCheckSkipsDnsButKeepsObviousRejections() {
        assertDoesNotThrow(() -> TranslationBaseUrlPolicy.assertAllowedWithoutDns(
                "https://rebind.example/v1"));
        assertThrows(BusinessException.class, () -> TranslationBaseUrlPolicy.assertAllowedWithoutDns(
                "https://169.254.169.254/latest/meta-data"));
        assertThrows(BusinessException.class, () -> TranslationBaseUrlPolicy.assertAllowedWithoutDns(
                "http://api.deepseek.com/v1"));
        assertThrows(BusinessException.class, () -> TranslationBaseUrlPolicy.assertAllowedWithoutDns(
                "https://metadata.google.internal/v1"));
    }
}
