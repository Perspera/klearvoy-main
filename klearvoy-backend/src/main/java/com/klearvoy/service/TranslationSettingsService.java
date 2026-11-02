package com.klearvoy.service;

import com.klearvoy.dto.request.TranslationConfigRequest;
import com.klearvoy.dto.response.TranslationConfigResponse;
import com.klearvoy.dto.response.TranslationConfigTestResponse;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.TranslationProviderException;
import com.klearvoy.translation.TranslationBaseUrlPolicy;
import com.klearvoy.translation.TranslationProperties;
import com.klearvoy.translation.TranslationProvider;
import com.klearvoy.translation.TranslationRequest;
import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.nio.file.attribute.PosixFilePermissions;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 机翻配置的**运行时可改**存储（后台「翻译管理 → 机翻服务配置」的落地实现）。
 *
 * <h2>为什么是文件而不是数据库</h2>
 * <p>密钥写进 {@code system_settings} 表会带来一条隐蔽的泄露链：数据库 dump 是**每次发版都做**的，
 * 而且从 2026-10 起会被上传到 OSS（{@code backup/} 前缀）。一旦 key 落库，它就随着每一份备份
 * 散播到对象存储里——删库、改密码都无法回收已经上传的历史对象。放在 {@code 600} 的文件里，
 * 它就只存在于这台机器上，与 {@code /etc/klearvoy/env} 同级别。
 *
 * <h2>为什么是文件而不是 {@code /etc/klearvoy/env}</h2>
 * <p>{@code /etc/klearvoy/env} 是 {@code root:root 600}，后端以 {@code klearvoy} 用户运行，
 * **没有写权限**。要让后台能改它，就得给应用 root 权限或加一个提权 helper——为了改一个 key
 * 而扩大进程权限，得不偿失。所以单独给一个**应用自己可写**的文件。
 *
 * <h2>优先级：文件 &gt; 环境变量 &gt; 默认值</h2>
 * <p>文件是运营在后台的**显式操作结果**，理应覆盖部署时的环境变量。文件里没有的键才回落到
 * 环境变量。启动日志会打印每个来源，不让"到底哪个生效"变成猜谜。
 *
 * <h2>生效方式：改完立即生效，不需要重启</h2>
 * <p>{@link TranslationProperties} 是单例 Bean，本类直接改它的字段；下游
 * （{@code TranslationGenerationService} 的 {@code isEnabled()} 判断、
 * {@code OpenAiCompatibleTranslationProvider} 每次调用读取的 key/model）都是**每次现读**，
 * 所以下一请求就生效。唯一的例外是 base URL——它在 provider 里被烘进了 {@code RestClient}，
 * 那里改成了"base URL 变了就重建客户端"（见 {@code OpenAiCompatibleTranslationProvider#restClient()}）。
 *
 * <h2>安全约束</h2>
 * <ul>
 *   <li>读接口只回**掩码**（{@code sk-abc…wxyz}），永不下发明文；</li>
 *   <li>审计日志只记"key 已更新/已清除"，不记值；</li>
 *   <li>写入前校验单行/无控制字符——否则一个带换行的 key 就能往配置文件里注入任意变量；</li>
 *   <li>{@code baseUrl} 只允许 https。回环、链路本地、内网、云元数据（含 DNS 解析结果里的任意一条）
 *       在保存和真正发请求前拒绝，避免把已保存的 key 送到攻击者指定的内网主机。
 *       启动时不做 DNS，解析故障不能拖垮整站；字面量和危险主机名仍会让启动失败。</li>
 *   <li>{@code provider} **不**允许后台改：{@code mock} 会产出 {@code [MOCK]} 假译文，
 *       必须只能在部署侧显式选择（安全红线，见 {@code TranslationProviderConfig}）。</li>
 * </ul>
 */
@Slf4j
@Component
public class TranslationSettingsService {

    /** 配置文件里的四个键；顺序即写盘顺序（人读友好）。 */
    static final String KEY_ENABLED = "TRANSLATION_ENABLED";
    static final String KEY_API_KEY = "TRANSLATION_API_KEY";
    static final String KEY_BASE_URL = "TRANSLATION_BASE_URL";
    static final String KEY_MODEL = "TRANSLATION_MODEL";

    private static final Set<String> KNOWN_KEYS =
            new LinkedHashSet<>(List.of(KEY_ENABLED, KEY_API_KEY, KEY_BASE_URL, KEY_MODEL));

    /** 密钥长度上限：主流厂商都在 200 以内，512 足够且能挡住误贴整段文本。 */
    private static final int MAX_KEY_LENGTH = 512;
    private static final int MAX_MODEL_LENGTH = 100;
    private static final int MAX_BASE_URL_LENGTH = 300;

    private final TranslationProperties properties;
    private final TranslationProvider translationProvider;
    private final OperationLogService logService;
    private final String settingsFile;

    /**
     * 保存 / 自检时用来判断域名是否落到内网。生产用系统解析器；单测注入，避免解析公网。
     * 包内可见，控制器碰不到。
     */
    private TranslationBaseUrlPolicy.HostResolver hostResolver = TranslationBaseUrlPolicy.SYSTEM;

    /** 启动时环境变量里的 key（用于判断"当前 key 到底来自文件还是环境变量"）。 */
    private String envApiKeyAtStartup = "";

    /** 从文件里读到的键集合。 */
    private final Set<String> keysFromFile = new LinkedHashSet<>();

    public TranslationSettingsService(
            TranslationProperties properties,
            TranslationProvider translationProvider,
            OperationLogService logService,
            @Value("${translation.settings-file:/opt/klearvoy/config/translation.env}") String settingsFile) {
        this.properties = properties;
        this.translationProvider = translationProvider;
        this.logService = logService;
        this.settingsFile = settingsFile;
    }

    /** 仅测试：换成不访问网络的解析器。 */
    void useHostResolver(TranslationBaseUrlPolicy.HostResolver hostResolver) {
        this.hostResolver = hostResolver == null ? TranslationBaseUrlPolicy.SYSTEM : hostResolver;
    }

    // ───────────────────────────── 启动加载 ─────────────────────────────

    /**
     * 启动时把文件配置叠加到环境变量之上，然后做 fail-fast 校验。
     *
     * <p><b>校验为什么从 {@link TranslationProperties} 搬到这里</b>：原来它在 properties 的
     * {@code @PostConstruct} 里跑，那时文件还没加载——若环境变量写了 {@code ENABLED=true}
     * 而 key 只存在于文件里，应用会在"明明配好了"的情况下启动失败。两个 {@code @PostConstruct}
     * 之间的顺序不受声明顺序保证，所以把校验挪到"文件已加载"之后这一个确定的位置。
     * {@code validateOnStartup()} 方法本身保留（行为不变），{@code TranslationPropertiesTest}
     * 仍然直接调它。
     */
    @PostConstruct
    void load() {
        envApiKeyAtStartup = trimToEmpty(properties.getApiKey());
        Path path = Path.of(settingsFile);
        Map<String, String> fromFile = readIfPresent(path);
        if (fromFile.isEmpty()) {
            assertBaseUrlSafeToBoot(properties.getBaseUrl());
            log.info("机翻配置：{} 不存在或没有可识别项，使用环境变量/默认值"
                            + "（enabled={}, hasApiKey={}, model={}, baseUrl={}）",
                    path, properties.isEnabled(), !envApiKeyAtStartup.isBlank(),
                    properties.getModel(), properties.getBaseUrl());
        } else {
            applyToProperties(fromFile);
            assertBaseUrlSafeToBoot(properties.getBaseUrl());
            keysFromFile.addAll(fromFile.keySet());
            log.info("机翻配置：已从 {} 载入 {} 项（{}），覆盖同名环境变量"
                            + "（enabled={}, hasApiKey={}, model={}, baseUrl={}）",
                    path, fromFile.size(), String.join(",", fromFile.keySet()),
                    properties.isEnabled(), !trimToEmpty(properties.getApiKey()).isBlank(),
                    properties.getModel(), properties.getBaseUrl());
        }
        // 与改造前一致：enabled=true 且非 mock 且无 key → 启动失败（不给"上线后按钮静默 500"的机会）
        properties.validateOnStartup();
    }

    // ───────────────────────────── 读 ─────────────────────────────

    /** 脱敏视图（不含明文 key）。 */
    public TranslationConfigResponse snapshot() {
        Path path = Path.of(settingsFile);
        String key = trimToEmpty(properties.getApiKey());
        return TranslationConfigResponse.builder()
                .enabled(properties.isEnabled())
                .provider(properties.getProvider())
                .activeProvider(translationProvider.name())
                .model(properties.getModel())
                .baseUrl(properties.getBaseUrl())
                .hasApiKey(!key.isEmpty())
                .apiKeyMasked(mask(key))
                .apiKeySource(apiKeySource(key))
                .settingsFile(path.toAbsolutePath().toString())
                .settingsFileExists(Files.exists(path))
                .settingsFileWritable(canWrite(path))
                .mockProvider(properties.isMockProvider())
                .build();
    }

    // ───────────────────────────── 写 ─────────────────────────────

    /**
     * 部分更新：只改请求里给出的字段，其余保持原值。
     *
     * <p><b>顺序是刻意的</b>：先校验 → 再写盘 → 最后改内存。写盘失败时内存不动，
     * 于是"保存失败"就等于"什么都没变"——不会出现界面显示已启用、重启后又回滚成关闭。
     *
     * @throws BusinessException 校验不通过，或配置文件不可写
     */
    public synchronized TranslationConfigResponse update(TranslationConfigRequest request) {
        boolean currentEnabled = properties.isEnabled();
        String currentKey = trimToEmpty(properties.getApiKey());
        String currentModel = properties.getModel();
        String currentBaseUrl = properties.getBaseUrl();

        boolean enabled = request.getEnabled() != null ? request.getEnabled() : currentEnabled;

        boolean clearKey = Boolean.TRUE.equals(request.getClearApiKey());
        boolean keyChanged = false;
        String apiKey = currentKey;
        if (clearKey) {
            if (enabled) {
                throw new BusinessException(
                        "清除 API key 前请先关闭机翻启用——启用状态下没有 key，服务下次重启会直接起不来");
            }
            keyChanged = !currentKey.isEmpty();
            apiKey = "";
        } else if (request.getApiKey() != null && !request.getApiKey().isBlank()) {
            String submitted = request.getApiKey().strip();
            keyChanged = !submitted.equals(currentKey);
            apiKey = submitted;
        }

        String model = hasText(request.getModel()) ? request.getModel().strip() : currentModel;
        String baseUrl = normalizeBaseUrl(hasText(request.getBaseUrl()) ? request.getBaseUrl() : currentBaseUrl);

        validateApiKey(apiKey);
        validateModel(model);
        validateBaseUrl(baseUrl);
        if (enabled && apiKey.isEmpty() && !properties.isMockProvider()) {
            throw new BusinessException(
                    "启用机翻前必须先填写 API key：启用但无 key 会让服务在下次重启时直接起不来"
                            + "（loud 优于 silent，所以这里提前拦住）");
        }

        writeSettingsFile(enabled, apiKey, baseUrl, model);

        properties.setEnabled(enabled);
        properties.setApiKey(apiKey);
        properties.setBaseUrl(baseUrl);
        properties.setModel(model);
        keysFromFile.addAll(KNOWN_KEYS);

        logService.log("UPDATE", "TRANSLATION_CONFIG", null, null,
                describeChanges(currentEnabled, currentKey, currentModel, currentBaseUrl,
                        enabled, apiKey, model, baseUrl, keyChanged, clearKey));

        log.info("机翻配置已更新并立即生效：enabled={}, hasApiKey={}, model={}, baseUrl={}（写入 {}）",
                enabled, !apiKey.isEmpty(), model, baseUrl, settingsFile);
        return snapshot();
    }

    // ───────────────────────────── 连通性自检 ─────────────────────────────

    /**
     * 用**当前生效配置**发一次最小请求（1 字段 1 目标语言，约几十 token）。
     *
     * <p>失败不抛异常而是回 {@code ok=false} + 上游原文：这是诊断，不是业务失败，
     * 运维要看到的是"401 key 错"而不是一个 500。
     *
     * <p><b>不计入机翻配额</b>（{@code QuotaService} 的 20 次/分钟是给"生成草稿"的成本闸门）。
     * 但请注意它**确实花钱**——每次几厘，别当免费探针连点。
     */
    public TranslationConfigTestResponse testConnection() {
        if (!properties.isEnabled()) {
            return TranslationConfigTestResponse.builder()
                    .ok(false).latencyMs(0)
                    .message("机翻未启用（enabled=false）——先勾选「启用」并保存，再测试")
                    .build();
        }
        String key = trimToEmpty(properties.getApiKey());
        if (key.isEmpty() && !properties.isMockProvider()) {
            return TranslationConfigTestResponse.builder()
                    .ok(false).latencyMs(0)
                    .message("未配置 API key——先填写 key 并保存，再测试")
                    .build();
        }

        long startNanos = System.nanoTime();
        try {
            // 先于出站拒绝：mock 或尚未重建客户端时，也不能把已存 key 探针打到内网。
            TranslationBaseUrlPolicy.assertAllowed(properties.getBaseUrl(), hostResolver);
            translationProvider.translate(new TranslationRequest(
                    "en", Map.of("name", "Stainless Steel Clamp"), List.of("zh"), "product"));
            long ms = elapsedMs(startNanos);
            return TranslationConfigTestResponse.builder()
                    .ok(true).latencyMs(ms)
                    .message("调用成功（provider=" + translationProvider.name()
                            + "，model=" + properties.getModel() + "）")
                    .build();
        } catch (BusinessException e) {
            long ms = elapsedMs(startNanos);
            log.warn("机翻连通性自检拒绝：{}", e.getMessage());
            return TranslationConfigTestResponse.builder()
                    .ok(false).latencyMs(ms)
                    .message(e.getMessage())
                    .build();
        } catch (TranslationProviderException e) {
            long ms = elapsedMs(startNanos);
            log.warn("机翻连通性自检失败：{}", e.getMessage());
            return TranslationConfigTestResponse.builder()
                    .ok(false).latencyMs(ms)
                    .message(e.getMessage())
                    .build();
        }
    }

    // ───────────────────────────── 文件读写 ─────────────────────────────

    /**
     * 读取配置文件；文件不存在返回空 Map。
     *
     * <p><b>存在但读不出来 → 抛异常</b>（让启动失败），而不是当作"没配"静默回落：
     * 后者会让运维以为配置生效了，实际跑的是环境变量里的旧值。
     */
    private Map<String, String> readIfPresent(Path path) {
        Map<String, String> values = new LinkedHashMap<>();
        if (!Files.exists(path)) {
            return values;
        }
        if (!Files.isReadable(path)) {
            throw new IllegalStateException("机翻配置文件存在但当前用户读不出来：" + path.toAbsolutePath()
                    + "（请检查属主与权限，应为应用用户可读）");
        }
        List<String> lines;
        try {
            lines = Files.readAllLines(path, StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new IllegalStateException("机翻配置文件读取失败：" + path.toAbsolutePath(), e);
        }
        for (String raw : lines) {
            String line = raw.strip();
            if (line.isEmpty() || line.startsWith("#")) {
                continue;
            }
            int eq = line.indexOf('=');
            if (eq <= 0) {
                continue;
            }
            String key = line.substring(0, eq).strip();
            String value = line.substring(eq + 1).strip();
            if (KNOWN_KEYS.contains(key)) {
                values.put(key, value);
            }
        }
        return values;
    }

    private void applyToProperties(Map<String, String> values) {
        for (Map.Entry<String, String> entry : values.entrySet()) {
            String value = entry.getValue();
            switch (entry.getKey()) {
                case KEY_ENABLED -> properties.setEnabled(parseStrictBoolean(value));
                case KEY_API_KEY -> properties.setApiKey(value);
                case KEY_BASE_URL -> properties.setBaseUrl(normalizeBaseUrl(value));
                case KEY_MODEL -> properties.setModel(value);
                default -> {
                    // KNOWN_KEYS 之外不会进来；留空分支只为让 switch 完整
                }
            }
        }
    }

    /** {@code Boolean.parseBoolean} 会把 {@code "yes"}/{@code "1"} 静默当成 false——这里不放过。 */
    private static boolean parseStrictBoolean(String value) {
        if ("true".equalsIgnoreCase(value)) {
            return true;
        }
        if ("false".equalsIgnoreCase(value)) {
            return false;
        }
        throw new IllegalStateException(
                "机翻配置 " + KEY_ENABLED + " 只能是 true/false，当前是：" + value);
    }

    /**
     * 原子写：先写同目录临时文件 → 改 600 → 改名覆盖。
     *
     * <p>为什么要临时文件：直接截断写，进程若在中途被杀就会留下半截文件，
     * 下次启动读到的可能是"ENABLED=true 但 key 那行还没写"——那会让服务起不来。
     * 改名在 POSIX 上是原子的，读到的要么是旧内容、要么是新内容。
     */
    private void writeSettingsFile(boolean enabled, String apiKey, String baseUrl, String model) {
        Path target = Path.of(settingsFile).toAbsolutePath();
        Path dir = target.getParent();
        try {
            if (dir != null) {
                Files.createDirectories(dir);
            }
            Path tmp = Files.createTempFile(dir, ".translation-", ".tmp");
            String content = "# Klearvoy 机翻配置 —— 由后台「翻译管理 → 机翻服务配置」写入，请勿手工编辑\n"
                    + "# 写入时间：" + LocalDateTime.now().format(DateTimeFormatter.ISO_LOCAL_DATE_TIME) + "\n"
                    + KEY_ENABLED + "=" + enabled + "\n"
                    + KEY_API_KEY + "=" + apiKey + "\n"
                    + KEY_BASE_URL + "=" + baseUrl + "\n"
                    + KEY_MODEL + "=" + model + "\n";
            Files.writeString(tmp, content, StandardCharsets.UTF_8,
                    StandardOpenOption.TRUNCATE_EXISTING);
            restrictToOwnerOnly(tmp);
            try {
                Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (AtomicMoveNotSupportedException e) {
                Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING);
            }
            restrictToOwnerOnly(target);
        } catch (IOException e) {
            throw new BusinessException("保存机翻配置失败（" + target + "）：" + e.getMessage()
                    + "——请检查该目录是否存在且对应用用户可写");
        }
    }

    /** 尽力把权限收到 600；Windows/非 POSIX 文件系统上不支持，忽略即可（测试环境）。 */
    private static void restrictToOwnerOnly(Path path) {
        try {
            Files.setPosixFilePermissions(path, PosixFilePermissions.fromString("rw-------"));
        } catch (UnsupportedOperationException | IOException e) {
            log.debug("无法设置 {} 的 POSIX 权限（{}），跳过", path, e.getClass().getSimpleName());
        }
    }

    private boolean canWrite(Path path) {
        Path absolute = path.toAbsolutePath();
        if (Files.exists(absolute)) {
            return Files.isWritable(absolute);
        }
        Path dir = absolute.getParent();
        while (dir != null && !Files.exists(dir)) {
            dir = dir.getParent();
        }
        return dir != null && Files.isWritable(dir);
    }

    // ───────────────────────────── 校验与工具 ─────────────────────────────

    private static void validateApiKey(String value) {
        if (value.length() > MAX_KEY_LENGTH) {
            throw new BusinessException("API key 过长（" + value.length() + " 字符，上限 " + MAX_KEY_LENGTH + "）");
        }
        requireSingleLine("API key", value);
        if (value.chars().anyMatch(Character::isWhitespace)) {
            throw new BusinessException("API key 不能包含空白字符（可能误贴了整段文本）");
        }
    }

    private static void validateModel(String value) {
        requireSingleLine("模型名", value);
        if (value.isEmpty()) {
            throw new BusinessException("模型名不能为空");
        }
        if (value.length() > MAX_MODEL_LENGTH) {
            throw new BusinessException("模型名过长（上限 " + MAX_MODEL_LENGTH + " 字符）");
        }
        if (!value.matches("[A-Za-z0-9._:/-]+")) {
            throw new BusinessException("模型名只能包含字母、数字与 . _ : / -（当前：" + value + "）");
        }
    }

    private void validateBaseUrl(String value) {
        requireSingleLine("baseUrl", value);
        if (value.length() > MAX_BASE_URL_LENGTH) {
            throw new BusinessException("baseUrl 过长（上限 " + MAX_BASE_URL_LENGTH + " 字符）");
        }
        TranslationBaseUrlPolicy.assertAllowed(value, hostResolver);
    }

    /**
     * 启动期只挡一眼就能判定的目标（明文 http、回环、元数据名字、字面量内网）。
     * 不做 DNS：解析器故障不能让整站起不来。发请求前会再做完整检查。
     */
    private static void assertBaseUrlSafeToBoot(String baseUrl) {
        try {
            TranslationBaseUrlPolicy.assertAllowedWithoutDns(normalizeBaseUrl(baseUrl));
        } catch (BusinessException e) {
            throw new IllegalStateException(
                    "机翻 baseUrl 不安全，拒绝启动：" + e.getMessage()
                            + "。请把 TRANSLATION_BASE_URL 改成公网 https（环境变量或配置文件）。",
                    e);
        }
    }

    /**
     * 单行校验：配置文件是 {@code KEY=value} 行格式，一个换行就能注入任意变量
     * （例如把 {@code TRANSLATION_ENABLED} 再写一遍）。这是**唯一的注入面**，必须挡住。
     */
    private static void requireSingleLine(String label, String value) {
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c == '\n' || c == '\r') {
                throw new BusinessException(label + " 不能包含换行");
            }
            if (c < 0x20 || c == 0x7f) {
                throw new BusinessException(label + " 含控制字符（位置 " + i + "）");
            }
        }
    }

    private static String normalizeBaseUrl(String value) {
        String trimmed = value == null ? "" : value.strip();
        if (trimmed.length() >= 8 && trimmed.regionMatches(true, 0, "https://", 0, 8)) {
            trimmed = "https://" + trimmed.substring(8);
        }
        while (trimmed.endsWith("/")) {
            trimmed = trimmed.substring(0, trimmed.length() - 1);
        }
        return trimmed;
    }

    private String apiKeySource(String key) {
        if (key.isEmpty()) {
            return "none";
        }
        if (keysFromFile.contains(KEY_API_KEY)) {
            return "file";
        }
        return envApiKeyAtStartup.isBlank() ? "none" : "env";
    }

    /** 只露前 6 位与后 4 位：够运营确认"是不是这把 key"，不足以还原。 */
    static String mask(String key) {
        if (key == null || key.isBlank()) {
            return "";
        }
        if (key.length() <= 10) {
            return "*".repeat(Math.min(key.length(), 8));
        }
        return key.substring(0, 6) + "…" + key.substring(key.length() - 4);
    }

    private static String describeChanges(boolean oldEnabled, String oldKey, String oldModel, String oldBaseUrl,
                                          boolean newEnabled, String newKey, String newModel, String newBaseUrl,
                                          boolean keyChanged, boolean cleared) {
        List<String> parts = new ArrayList<>();
        if (oldEnabled != newEnabled) {
            parts.add("启用 " + oldEnabled + " → " + newEnabled);
        }
        if (keyChanged) {
            parts.add(cleared ? "API key 已清除" : "API key 已更新");
        }
        if (!oldKey.equals(newKey) && !keyChanged) {
            parts.add("API key 未变更");
        }
        if (!oldModel.equals(newModel)) {
            parts.add("模型 " + oldModel + " → " + newModel);
        }
        if (!oldBaseUrl.equals(newBaseUrl)) {
            parts.add("baseUrl " + oldBaseUrl + " → " + newBaseUrl);
        }
        return parts.isEmpty() ? "机翻配置无实质变化" : String.join("；", parts);
    }

    private static long elapsedMs(long startNanos) {
        return Math.max(0L, (System.nanoTime() - startNanos) / 1_000_000L);
    }

    private static boolean hasText(String value) {
        return value != null && !value.isBlank();
    }

    private static String trimToEmpty(String value) {
        return value == null ? "" : value.strip();
    }
}
