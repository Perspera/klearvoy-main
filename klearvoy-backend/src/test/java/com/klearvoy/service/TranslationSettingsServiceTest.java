package com.klearvoy.service;

import com.klearvoy.dto.request.TranslationConfigRequest;
import com.klearvoy.dto.response.TranslationConfigResponse;
import com.klearvoy.dto.response.TranslationConfigTestResponse;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.TranslationProviderException;
import com.klearvoy.translation.TranslationProperties;
import com.klearvoy.translation.TranslationProvider;
import com.klearvoy.translation.TranslationRequest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.nio.file.FileSystems;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * {@link TranslationSettingsService} 的单元测试：写盘 / 掩码 / 校验 / 启动加载。
 *
 * <p><b>为什么这些用例重要</b>：这个类同时握着三件危险的事——把密钥写到磁盘、把密钥从接口回显、
 * 以及决定"改完之后到底生不生效"。任何一条出错都是**静默**的：key 没写进去只会表现为
 * "重启后机翻又变回未配置"，掩码写错则会直接把明文吐到浏览器。所以每条都用断言钉住。
 */
class TranslationSettingsServiceTest {

    private static final String KEY = "sk-test-abcdefghijklmnop";

    @TempDir
    Path tempDir;

    private TranslationProperties properties;
    private OperationLogService logService;
    private TranslationProvider provider;
    private Path settingsFile;
    private TranslationSettingsService service;
    private final Map<String, InetAddress[]> scriptedDns = new HashMap<>();
    private final Set<String> unresolvable = new HashSet<>();
    private int dnsLookups;

    @BeforeEach
    void setUp() {
        properties = new TranslationProperties();
        logService = mock(OperationLogService.class);
        provider = mock(TranslationProvider.class);
        when(provider.name()).thenReturn("openai-compatible");
        settingsFile = tempDir.resolve("config").resolve("translation.env");
        scriptedDns.clear();
        unresolvable.clear();
        dnsLookups = 0;
        service = new TranslationSettingsService(properties, provider, logService, settingsFile.toString());
        service.useHostResolver(this::resolveHost);
    }

    /** 默认把任意主机解析到 1.1.1.1，让「保存 DeepSeek 地址」不必访问网络。 */
    private InetAddress[] resolveHost(String host) throws UnknownHostException {
        dnsLookups++;
        if (unresolvable.contains(host)) {
            throw new UnknownHostException(host);
        }
        InetAddress[] scripted = scriptedDns.get(host);
        if (scripted != null) {
            return scripted;
        }
        return new InetAddress[] {InetAddress.getByName("1.1.1.1")};
    }

    private static InetAddress addr(String literal) {
        try {
            return InetAddress.getByName(literal);
        } catch (UnknownHostException e) {
            throw new AssertionError(e);
        }
    }

    // ───────────────────────── 写盘 + 立即生效 ─────────────────────────

    @Test
    @DisplayName("保存后：内存立即生效 + 文件落盘 + 目录自动创建（不需要重启）")
    void updateAppliesImmediatelyAndPersists() throws IOException {
        TranslationConfigResponse response = service.update(
                new TranslationConfigRequest(true, KEY, null, "deepseek-chat", "https://api.deepseek.com/v1"));

        // 内存：下一个请求就能读到
        assertTrue(properties.isEnabled(), "保存后 enabled 应立即为 true");
        assertEquals(KEY, properties.getApiKey());
        assertEquals("deepseek-chat", properties.getModel());

        // 响应：只回掩码
        assertTrue(response.isEnabled());
        assertTrue(response.isHasApiKey());
        assertEquals("sk-tes…mnop", response.getApiKeyMasked());
        assertFalse(response.getApiKeyMasked().contains(KEY), "掩码里不得出现完整 key");

        // 文件：存在且内容正确（重启后还能恢复）
        assertTrue(Files.exists(settingsFile), "配置文件应被创建：" + settingsFile);
        String content = Files.readString(settingsFile, StandardCharsets.UTF_8);
        assertTrue(content.contains("TRANSLATION_ENABLED=true"), content);
        assertTrue(content.contains("TRANSLATION_API_KEY=" + KEY), content);
        assertTrue(content.contains("TRANSLATION_MODEL=deepseek-chat"), content);
        assertTrue(content.contains("TRANSLATION_BASE_URL=https://api.deepseek.com/v1"), content);
    }

    @Test
    @DisplayName("配置文件权限收到 600（POSIX 环境）——密钥不能是组/其他人可读")
    void settingsFileIsOwnerOnly() throws IOException {
        org.junit.jupiter.api.Assumptions.assumeTrue(
                FileSystems.getDefault().supportedFileAttributeViews().contains("posix"),
                "非 POSIX 文件系统，跳过权限断言");

        service.update(new TranslationConfigRequest(true, KEY, null, null, null));

        Set<java.nio.file.attribute.PosixFilePermission> perms =
                Files.getPosixFilePermissions(settingsFile);
        assertEquals(PosixFilePermissions.fromString("rw-------"), perms,
                "配置文件必须是 600，否则同机其它用户可读到密钥");
    }

    @Test
    @DisplayName("部分更新：只改 model 时，enabled / key / baseUrl 保持原值")
    void partialUpdateKeepsOtherFields() {
        service.update(new TranslationConfigRequest(true, KEY, null, "deepseek-chat", "https://api.deepseek.com/v1"));

        service.update(new TranslationConfigRequest(null, null, null, "deepseek-reasoner", null));

        assertTrue(properties.isEnabled(), "只改 model 不应把 enabled 打回 false");
        assertEquals(KEY, properties.getApiKey(), "只改 model 不应清掉 key");
        assertEquals("https://api.deepseek.com/v1", properties.getBaseUrl());
        assertEquals("deepseek-reasoner", properties.getModel());
    }

    @Test
    @DisplayName("baseUrl 末尾斜杠被规范化（避免拼出 //chat/completions）")
    void baseUrlTrailingSlashNormalized() {
        service.update(new TranslationConfigRequest(true, KEY, null, null, "https://api.deepseek.com/v1///"));

        assertEquals("https://api.deepseek.com/v1", properties.getBaseUrl());
    }

    // ───────────────────────── key 的三种语义 ─────────────────────────

    @Test
    @DisplayName("apiKey 传空白 = 不改（运营清空输入框的默认含义是「我不想改」）")
    void blankApiKeyKeepsExisting() {
        service.update(new TranslationConfigRequest(true, KEY, null, null, null));

        service.update(new TranslationConfigRequest(null, "   ", null, null, null));

        assertEquals(KEY, properties.getApiKey(), "空白 apiKey 不应清除已保存的 key");
    }

    @Test
    @DisplayName("clearApiKey=true 且仍启用 → 400，并说明「重启会起不来」")
    void clearKeyWhileEnabledRejected() {
        service.update(new TranslationConfigRequest(true, KEY, null, null, null));

        BusinessException ex = assertThrows(BusinessException.class,
                () -> service.update(new TranslationConfigRequest(null, null, true, null, null)));

        assertTrue(ex.getMessage().contains("先关闭机翻启用"), ex.getMessage());
        assertEquals(KEY, properties.getApiKey(), "被拒绝的请求不得改动内存");
    }

    @Test
    @DisplayName("clearApiKey=true 且已关闭 → 清除成功，且文件里 key 变空")
    void clearKeyWhenDisabledWorks() throws IOException {
        service.update(new TranslationConfigRequest(true, KEY, null, null, null));

        TranslationConfigResponse response =
                service.update(new TranslationConfigRequest(false, null, true, null, null));

        assertFalse(response.isHasApiKey());
        assertEquals("", response.getApiKeyMasked());
        assertEquals("none", response.getApiKeySource());
        assertFalse(Files.readString(settingsFile, StandardCharsets.UTF_8).contains(KEY),
                "清除后文件里不得残留旧 key");
    }

    // ───────────────────────── 校验 ─────────────────────────

    @Test
    @DisplayName("启用但没有任何 key → 400（拦住「保存成功、重启起不来」）")
    void enableWithoutKeyRejected() {
        BusinessException ex = assertThrows(BusinessException.class,
                () -> service.update(new TranslationConfigRequest(true, null, null, null, null)));

        assertTrue(ex.getMessage().contains("API key"), ex.getMessage());
        assertFalse(properties.isEnabled(), "被拒绝时不得改动内存");
        assertFalse(Files.exists(settingsFile), "被拒绝时不得写文件");
    }

    @Test
    @DisplayName("key 里带换行 → 400（否则可往配置文件注入任意变量）")
    void newlineInKeyRejected() {
        BusinessException ex = assertThrows(BusinessException.class,
                () -> service.update(new TranslationConfigRequest(
                        true, "sk-ok\nTRANSLATION_ENABLED=false", null, null, null)));

        assertTrue(ex.getMessage().contains("换行"), ex.getMessage());
    }

    @Test
    @DisplayName("baseUrl 不是 https 开头 → 400，且不改内存、不写文件")
    void baseUrlWithoutSchemeRejected() {
        BusinessException ex = assertThrows(BusinessException.class,
                () -> service.update(new TranslationConfigRequest(
                        true, KEY, null, null, "api.deepseek.com/v1")));

        assertTrue(ex.getMessage().contains("https"), ex.getMessage());
        assertFalse(properties.isEnabled(), "被拒绝时不得改动内存");
        assertFalse(Files.exists(settingsFile), "被拒绝时不得写文件");
    }

    @Test
    @DisplayName("明文 http、回环、元数据、内网字面量不能保存")
    void privateAndHttpBaseUrlsRejectedOnSave() {
        assertBaseUrlRejected("http://127.0.0.1");
        assertBaseUrlRejected("http://169.254.169.254/latest/meta-data");
        assertBaseUrlRejected("https://127.0.0.1/v1");
        assertBaseUrlRejected("https://169.254.169.254/latest/meta-data");
        assertBaseUrlRejected("https://10.0.0.8/v1");
        assertBaseUrlRejected("https://192.168.1.1/v1");
        assertBaseUrlRejected("https://100.100.100.200/latest/meta-data");
        assertBaseUrlRejected("https://[::1]/v1");
        assertBaseUrlRejected("https://metadata.google.internal/computeMetadata/v1");
        assertEquals(0, dnsLookups, "字面量和危险名字不应触发 DNS");
    }

    @Test
    @DisplayName("域名解析到元数据地址时不能保存，文件与内存都保持原样")
    void hostnameResolvingToMetadataRejectedOnSave() {
        scriptedDns.put("rebind.example", new InetAddress[] {addr("169.254.169.254")});

        BusinessException ex = assertThrows(BusinessException.class,
                () -> service.update(new TranslationConfigRequest(
                        true, KEY, null, "deepseek-chat", "https://rebind.example/v1")));

        assertTrue(ex.getMessage().contains("169.254.169.254"), ex.getMessage());
        assertEquals("https://api.deepseek.com/v1", properties.getBaseUrl());
        assertFalse(properties.isEnabled());
        assertFalse(Files.exists(settingsFile));
    }

    @Test
    @DisplayName("明文 http 在解析之前拒绝，即使这个名字会解析到公网")
    void plainHttpRejectedBeforeDns() {
        BusinessException ex = assertThrows(BusinessException.class,
                () -> service.update(new TranslationConfigRequest(
                        true, KEY, null, null, "http://api.deepseek.com/v1")));

        assertTrue(ex.getMessage().contains("https"), ex.getMessage());
        assertEquals(0, dnsLookups);
        assertFalse(Files.exists(settingsFile));
    }

    @Test
    @DisplayName("HTTPS 大写协议会被规范成 https，末尾斜杠仍去掉")
    void httpsSchemeCanonicalized() {
        service.update(new TranslationConfigRequest(true, KEY, null, null, "HTTPS://api.deepseek.com/v1///"));

        assertEquals("https://api.deepseek.com/v1", properties.getBaseUrl());
    }

    @Test
    @DisplayName("自检：已启用但 baseUrl 指向回环或元数据 → 不调用 provider")
    void testConnectionDoesNotCallProviderForPrivateBaseUrl() {
        properties.setEnabled(true);
        properties.setApiKey(KEY);
        properties.setBaseUrl("https://169.254.169.254/latest/meta-data");

        TranslationConfigTestResponse response = service.testConnection();

        assertFalse(response.isOk());
        assertTrue(response.getMessage().contains("已拒绝"), response.getMessage());
        verify(provider, never()).translate(any());
    }

    @Test
    @DisplayName("自检：域名解析到内网 → 不把已存 key 发出去")
    void testConnectionDoesNotCallProviderWhenDnsIsPrivate() {
        properties.setEnabled(true);
        properties.setApiKey(KEY);
        properties.setBaseUrl("https://rebind.example/v1");
        scriptedDns.put("rebind.example", new InetAddress[] {addr("10.2.0.1"), addr("1.1.1.1")});

        TranslationConfigTestResponse response = service.testConnection();

        assertFalse(response.isOk());
        assertTrue(response.getMessage().contains("10.2.0.1"), response.getMessage());
        verify(provider, never()).translate(any());
    }

    private void assertBaseUrlRejected(String baseUrl) {
        BusinessException ex = assertThrows(BusinessException.class,
                () -> service.update(new TranslationConfigRequest(true, KEY, null, null, baseUrl)),
                baseUrl);
        assertTrue(ex.getMessage().contains("已拒绝"), baseUrl + " → " + ex.getMessage());
        assertEquals("https://api.deepseek.com/v1", properties.getBaseUrl(), baseUrl);
        assertFalse(properties.isEnabled(), baseUrl);
        assertFalse(Files.exists(settingsFile), baseUrl);
    }

    @Test
    @DisplayName("模型名含空格/引号 → 400")
    void invalidModelRejected() {
        assertThrows(BusinessException.class, () -> service.update(
                new TranslationConfigRequest(true, KEY, null, "deepseek chat", null)));
    }

    // ───────────────────────── 启动加载 ─────────────────────────

    @Test
    @DisplayName("启动加载：文件值覆盖环境变量值（后台配置优先）")
    void loadAppliesFileOverEnvValues() throws IOException {
        properties.setEnabled(false);
        properties.setApiKey("");
        properties.setModel("env-model");
        Files.createDirectories(settingsFile.getParent());
        Files.writeString(settingsFile, String.join("\n",
                "# 注释行应被忽略",
                "TRANSLATION_ENABLED=true",
                "TRANSLATION_API_KEY=" + KEY,
                "TRANSLATION_MODEL=file-model",
                ""), StandardCharsets.UTF_8);

        service.load();

        assertTrue(properties.isEnabled(), "文件里的 enabled 应覆盖环境变量的 false");
        assertEquals(KEY, properties.getApiKey());
        assertEquals("file-model", properties.getModel());
        assertEquals("file", service.snapshot().getApiKeySource());
    }

    @Test
    @DisplayName("启动加载：文件或环境变量里的回环 / 明文 http / 元数据地址 → 拒绝启动，且不解析 DNS")
    void loadRejectsObviousUnsafeBaseUrlWithoutDns() throws IOException {
        service.useHostResolver(host -> {
            throw new IllegalStateException("启动不应解析 DNS：" + host);
        });
        properties.setEnabled(false);
        properties.setBaseUrl("http://127.0.0.1:11434");

        IllegalStateException fromEnv = assertThrows(IllegalStateException.class, () -> service.load());
        assertTrue(fromEnv.getMessage().contains("已拒绝"), fromEnv.getMessage());

        properties.setBaseUrl("https://api.deepseek.com/v1");
        Files.createDirectories(settingsFile.getParent());
        Files.writeString(settingsFile,
                "TRANSLATION_ENABLED=false\nTRANSLATION_BASE_URL=https://10.0.0.8\n",
                StandardCharsets.UTF_8);

        IllegalStateException fromFile = assertThrows(IllegalStateException.class, () -> service.load());
        assertTrue(fromFile.getMessage().contains("已拒绝"), fromFile.getMessage());
    }

    @Test
    @DisplayName("启动加载：公网 https 名字不查 DNS，直接采用")
    void loadAcceptsPublicHttpsNameWithoutResolving() throws IOException {
        service.useHostResolver(host -> {
            throw new IllegalStateException("启动不应解析 DNS：" + host);
        });
        properties.setEnabled(false);
        Files.createDirectories(settingsFile.getParent());
        Files.writeString(settingsFile,
                "TRANSLATION_ENABLED=false\nTRANSLATION_BASE_URL=https://api.deepseek.com/v1/\n",
                StandardCharsets.UTF_8);

        service.load();

        assertEquals("https://api.deepseek.com/v1", properties.getBaseUrl());
    }

    @Test
    @DisplayName("启动加载：文件不存在 → 保持环境变量值，不报错")
    void loadWithoutFileKeepsEnvValues() {
        properties.setEnabled(false);
        properties.setApiKey("env-key-1234567890");

        service.load();

        assertEquals("env-key-1234567890", properties.getApiKey());
        assertEquals("env", service.snapshot().getApiKeySource());
    }

    @Test
    @DisplayName("启动加载：文件说 enabled=true 但没有 key → 启动失败（fail-fast 行为未退化）")
    void loadFailsFastWhenEnabledWithoutKey() throws IOException {
        Files.createDirectories(settingsFile.getParent());
        Files.writeString(settingsFile, "TRANSLATION_ENABLED=true\nTRANSLATION_API_KEY=\n",
                StandardCharsets.UTF_8);

        IllegalStateException ex = assertThrows(IllegalStateException.class, () -> service.load());
        assertTrue(ex.getMessage().contains("TRANSLATION_API_KEY"), ex.getMessage());
    }

    @Test
    @DisplayName("启动加载：ENABLED 写成 yes 之类的非布尔值 → 启动失败（不静默当 false）")
    void loadRejectsNonBooleanEnabled() throws IOException {
        Files.createDirectories(settingsFile.getParent());
        Files.writeString(settingsFile, "TRANSLATION_ENABLED=yes\n", StandardCharsets.UTF_8);

        assertThrows(IllegalStateException.class, () -> service.load());
    }

    // ───────────────────────── 掩码 ─────────────────────────

    @Test
    @DisplayName("掩码：长 key 只露前 6 后 4；短 key 全遮；空 key 返回空串")
    void maskHidesMostOfKey() {
        assertEquals("sk-abc…mnop", TranslationSettingsService.mask("sk-abcdefghijklmnop"));
        assertEquals("********", TranslationSettingsService.mask("sk-short"));
        assertEquals("", TranslationSettingsService.mask(""));
        assertEquals("", TranslationSettingsService.mask(null));
        assertFalse(TranslationSettingsService.mask(KEY).contains(KEY));
    }

    // ───────────────────────── 连通性自检 ─────────────────────────

    @Test
    @DisplayName("自检：未启用 → ok=false 且提示先启用（不发请求、不花钱）")
    void testConnectionShortCircuitsWhenDisabled() {
        TranslationConfigTestResponse response = service.testConnection();

        assertFalse(response.isOk());
        assertTrue(response.getMessage().contains("未启用"), response.getMessage());
        verify(provider, never()).translate(any());
    }

    @Test
    @DisplayName("自检：上游 401 → ok=false 且把上游原文透出（运维据此判「key 错」）")
    void testConnectionSurfacesUpstreamMessage() {
        service.update(new TranslationConfigRequest(true, KEY, null, null, null));
        when(provider.translate(any(TranslationRequest.class)))
                .thenThrow(new TranslationProviderException("翻译服务返回错误 401：Invalid API key", 401));

        TranslationConfigTestResponse response = service.testConnection();

        assertFalse(response.isOk());
        assertTrue(response.getMessage().contains("401"), response.getMessage());
        assertTrue(response.getMessage().contains("Invalid API key"), response.getMessage());
    }

    @Test
    @DisplayName("自检：成功 → ok=true，且真的用当前配置发了一次请求")
    void testConnectionSucceeds() {
        service.update(new TranslationConfigRequest(true, KEY, null, null, null));
        when(provider.translate(any(TranslationRequest.class)))
                .thenReturn(new com.klearvoy.translation.TranslationResult(
                        java.util.Map.of("zh", java.util.Map.<String, Object>of("name", "卡箍")),
                        com.klearvoy.dto.response.TranslationUsage.empty("openai-compatible")));

        TranslationConfigTestResponse response = service.testConnection();

        assertTrue(response.isOk(), response.getMessage());
        verify(provider).translate(any(TranslationRequest.class));
    }

    // ───────────────────────── 审计 ─────────────────────────

    @Test
    @DisplayName("审计日志：记录了变更，但**不含**密钥值")
    void auditLogNeverContainsKey() {
        service.update(new TranslationConfigRequest(true, KEY, null, null, null));

        org.mockito.ArgumentCaptor<String> detail = org.mockito.ArgumentCaptor.forClass(String.class);
        verify(logService).log(anyString(), anyString(), any(), any(), detail.capture());
        assertFalse(detail.getValue().contains(KEY),
                "审计日志里出现了明文密钥：" + detail.getValue());
        assertTrue(detail.getValue().contains("API key 已更新"), detail.getValue());
    }
}
