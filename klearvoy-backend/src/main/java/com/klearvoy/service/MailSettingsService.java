package com.klearvoy.service;

import com.klearvoy.dto.request.MailConfigRequest;
import com.klearvoy.dto.response.MailConfigResponse;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.service.mail.MailRuntimeConfig;
import com.klearvoy.service.mail.MailRuntimeConfig.Values;
import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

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
import java.util.regex.Pattern;

/**
 * 审核邮件里可以热更的那一部分。
 *
 * <p>文件优先于环境变量，和机翻配置同一条理由：密码不能进 {@code system_settings}。
 * 数据库 dump 每次发版都做，而且会上传到 OSS。600 的本机文件只留在这台机器上。
 * 也不写 {@code /etc/klearvoy/env}：那是 root 才能改，应用用户写不了。
 *
 * <p>调度间隔仍只读环境变量。{@code @Scheduled} 在进程启动时就把间隔定死了，
 * 配置文件里的同名键读进来也不会生效，所以这里直接忽略。
 */
@Slf4j
@Service
public class MailSettingsService {

    static final String KEY_ENABLED = "MAIL_ENABLED";
    static final String KEY_HOST = "MAIL_HOST";
    static final String KEY_PORT = "MAIL_PORT";
    static final String KEY_USERNAME = "MAIL_USERNAME";
    static final String KEY_PASSWORD = "MAIL_PASSWORD";
    static final String KEY_FROM = "MAIL_FROM";
    static final String KEY_STARTTLS = "MAIL_STARTTLS";
    static final String KEY_ADMIN_RECIPIENTS = "MAIL_ADMIN_RECIPIENTS";
    static final String KEY_MAX_ATTEMPTS = "MAIL_MAX_ATTEMPTS";
    static final String KEY_BATCH_SIZE = "MAIL_BATCH_SIZE";

    private static final List<String> WRITE_ORDER = List.of(
            KEY_ENABLED, KEY_HOST, KEY_PORT, KEY_USERNAME, KEY_PASSWORD, KEY_FROM,
            KEY_STARTTLS, KEY_ADMIN_RECIPIENTS, KEY_MAX_ATTEMPTS, KEY_BATCH_SIZE);

    private static final Set<String> KNOWN_KEYS = new LinkedHashSet<>(WRITE_ORDER);

    private static final int MAX_HOST = 253;
    private static final int MAX_EMAIL = 255;
    private static final int MAX_USERNAME = 255;
    private static final int MAX_PASSWORD = 512;
    private static final int MAX_RECIPIENTS = 1000;
    private static final int MAX_ATTEMPTS = 20;
    private static final int MAX_BATCH = 100;

    private static final Pattern EMAIL = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");

    private final MailRuntimeConfig config;
    private final OperationLogService logService;
    private final String settingsFile;
    private final Set<String> keysFromFile = new LinkedHashSet<>();

    public MailSettingsService(MailRuntimeConfig config,
                               OperationLogService logService,
                               @Value("${app.mail.settings-file:/opt/klearvoy/config/mail.env}") String settingsFile) {
        this.config = config;
        this.logService = logService;
        this.settingsFile = settingsFile;
    }

    @PostConstruct
    void load() {
        Path path = Path.of(settingsFile);
        Map<String, String> fromFile = readIfPresent(path);
        if (fromFile.isEmpty()) {
            assertReadyToRun(config.get());
            log.info("审核邮件配置：{} 不存在或没有可识别项，使用环境变量"
                            + "（enabled={}, host={}, from={}, hasPassword={}）",
                    path.toAbsolutePath(), config.get().enabled(), config.get().host(),
                    config.get().from(), !config.get().password().isBlank());
            return;
        }
        Values merged = apply(config.get(), fromFile);
        assertReadyToRun(merged);
        config.replace(merged);
        keysFromFile.addAll(fromFile.keySet());
        log.info("审核邮件配置：已从 {} 载入 {} 项（{}），覆盖同名环境变量"
                        + "（enabled={}, host={}, from={}, hasPassword={}）",
                path.toAbsolutePath(), fromFile.size(), String.join(",", fromFile.keySet()),
                merged.enabled(), merged.host(), merged.from(), !merged.password().isBlank());
    }

    public MailConfigResponse snapshot() {
        Values current = config.get();
        Path path = Path.of(settingsFile).toAbsolutePath();
        String password = current.password();
        return MailConfigResponse.builder()
                .enabled(current.enabled())
                .host(current.host())
                .port(current.port())
                .username(current.username())
                .hasPassword(!password.isBlank())
                .passwordMasked(password.isBlank() ? "" : "********")
                .passwordSource(passwordSource(password))
                .from(current.from())
                .starttls(current.starttls())
                .adminRecipients(current.adminRecipients())
                .maxAttempts(current.maxAttempts())
                .batchSize(current.batchSize())
                .dispatchIntervalMs(config.dispatchIntervalMs())
                .dispatchInitialDelayMs(config.dispatchInitialDelayMs())
                .settingsFile(path.toString())
                .settingsFileExists(Files.exists(path))
                .settingsFileWritable(canWrite(path))
                .build();
    }

    public synchronized MailConfigResponse update(MailConfigRequest request) {
        if (request == null) {
            throw new BusinessException("缺少请求体");
        }
        Values current = config.get();
        boolean enabled = request.getEnabled() != null ? request.getEnabled() : current.enabled();
        String host = request.getHost() != null ? request.getHost().strip() : current.host();
        int port = request.getPort() != null ? request.getPort() : current.port();
        String username = request.getUsername() != null ? request.getUsername().strip() : current.username();
        String from = request.getFrom() != null ? request.getFrom().strip() : current.from();
        boolean starttls = request.getStarttls() != null ? request.getStarttls() : current.starttls();
        String recipients = request.getAdminRecipients() != null
                ? request.getAdminRecipients().strip() : current.adminRecipients();
        int maxAttempts = request.getMaxAttempts() != null ? request.getMaxAttempts() : current.maxAttempts();
        int batchSize = request.getBatchSize() != null ? request.getBatchSize() : current.batchSize();

        boolean clearPassword = Boolean.TRUE.equals(request.getClearPassword());
        boolean passwordChanged = false;
        String password = current.password();
        if (clearPassword) {
            passwordChanged = !password.isEmpty();
            password = "";
        } else if (request.getPassword() != null && !request.getPassword().isBlank()) {
            password = request.getPassword();
            passwordChanged = !password.equals(current.password());
        }

        validate(enabled, host, port, username, password, from, recipients, maxAttempts, batchSize);
        Values next = new Values(enabled, from, host, port, username, password, starttls,
                recipients, maxAttempts, batchSize);
        writeSettingsFile(next);
        config.replace(next);
        keysFromFile.addAll(KNOWN_KEYS);
        logService.log("UPDATE", "MAIL_CONFIG", null, null, describe(current, next, passwordChanged, clearPassword));
        log.info("审核邮件配置已更新并进入内存：enabled={}, host={}, from={}, hasPassword={}（写入 {}）",
                enabled, host, from, !password.isBlank(), settingsFile);
        return snapshot();
    }

    private void assertReadyToRun(Values values) {
        if (values.enabled() && (values.host().isBlank() || values.from().isBlank())) {
            throw new IllegalStateException(
                    "MAIL_ENABLED=true 但 MAIL_HOST 或 MAIL_FROM 为空。审核邮件不会静默丢弃："
                            + "补上 SMTP 主机和发件地址（环境变量或 " + settingsFile + "），"
                            + "或把 MAIL_ENABLED 设回 false。");
        }
    }

    private Values apply(Values base, Map<String, String> file) {
        boolean enabled = base.enabled();
        String host = base.host();
        int port = base.port();
        String username = base.username();
        String password = base.password();
        String from = base.from();
        boolean starttls = base.starttls();
        String recipients = base.adminRecipients();
        int maxAttempts = base.maxAttempts();
        int batchSize = base.batchSize();
        for (Map.Entry<String, String> entry : file.entrySet()) {
            String value = entry.getValue();
            switch (entry.getKey()) {
                case KEY_ENABLED -> enabled = strictBoolean(KEY_ENABLED, value);
                case KEY_HOST -> host = value.strip();
                case KEY_PORT -> port = strictInt(KEY_PORT, value);
                case KEY_USERNAME -> username = value.strip();
                case KEY_PASSWORD -> password = value;
                case KEY_FROM -> from = value.strip();
                case KEY_STARTTLS -> starttls = strictBoolean(KEY_STARTTLS, value);
                case KEY_ADMIN_RECIPIENTS -> recipients = value.strip();
                case KEY_MAX_ATTEMPTS -> maxAttempts = strictInt(KEY_MAX_ATTEMPTS, value);
                case KEY_BATCH_SIZE -> batchSize = strictInt(KEY_BATCH_SIZE, value);
                default -> {
                    // 调度间隔等未知键在读取时已经丢掉
                }
            }
        }
        try {
            validate(enabled, host, port, username, password, from, recipients, maxAttempts, batchSize);
        } catch (BusinessException ex) {
            throw new IllegalStateException("审核邮件配置文件无效，拒绝启动：" + ex.getMessage(), ex);
        }
        return new Values(enabled, from, host, port, username, password, starttls, recipients, maxAttempts, batchSize);
    }

    private void validate(boolean enabled, String host, int port, String username, String password,
                          String from, String recipients, int maxAttempts, int batchSize) {
        requireSingleLine("SMTP 主机", host);
        requireSingleLine("用户名", username);
        requireSingleLine("密码", password);
        requireSingleLine("发件地址", from);
        requireSingleLine("管理员收件人", recipients);
        if (host.length() > MAX_HOST) {
            throw new BusinessException("SMTP 主机过长（上限 " + MAX_HOST + "）");
        }
        if (host.contains("://") || host.contains("/") || host.contains(" ") || host.contains(",")) {
            throw new BusinessException("SMTP 主机只能是主机名或 IP，不要带协议或路径");
        }
        if (port < 1 || port > 65535) {
            throw new BusinessException("SMTP 端口必须在 1 到 65535 之间");
        }
        if (username.length() > MAX_USERNAME) {
            throw new BusinessException("SMTP 用户名过长（上限 " + MAX_USERNAME + "）");
        }
        if (password.length() > MAX_PASSWORD) {
            throw new BusinessException("SMTP 密码过长（上限 " + MAX_PASSWORD + "）");
        }
        if (from.length() > MAX_EMAIL) {
            throw new BusinessException("发件地址过长（上限 " + MAX_EMAIL + "）");
        }
        if (!from.isEmpty() && !EMAIL.matcher(from).matches()) {
            throw new BusinessException("发件地址不是邮箱");
        }
        if (recipients.length() > MAX_RECIPIENTS) {
            throw new BusinessException("管理员收件人过长（上限 " + MAX_RECIPIENTS + "）");
        }
        if (!recipients.isEmpty()) {
            for (String part : recipients.split(",")) {
                String email = part.strip();
                if (email.isEmpty() || !EMAIL.matcher(email).matches() || email.length() > MAX_EMAIL) {
                    throw new BusinessException("管理员收件人要写成逗号分隔的邮箱");
                }
            }
        }
        if (maxAttempts < 1 || maxAttempts > MAX_ATTEMPTS) {
            throw new BusinessException("最大尝试次数必须在 1 到 " + MAX_ATTEMPTS + " 之间");
        }
        if (batchSize < 1 || batchSize > MAX_BATCH) {
            throw new BusinessException("每轮封数必须在 1 到 " + MAX_BATCH + " 之间");
        }
        if (enabled && (host.isBlank() || from.isBlank())) {
            throw new BusinessException("启用发信前要同时填写 SMTP 主机和发件地址");
        }
    }

    private Map<String, String> readIfPresent(Path path) {
        Map<String, String> values = new LinkedHashMap<>();
        if (!Files.exists(path)) {
            return values;
        }
        if (!Files.isReadable(path)) {
            throw new IllegalStateException("审核邮件配置文件存在但当前用户读不出来：" + path.toAbsolutePath());
        }
        List<String> lines;
        try {
            lines = Files.readAllLines(path, StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new IllegalStateException("审核邮件配置文件读取失败：" + path.toAbsolutePath(), e);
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
            String value = line.substring(eq + 1);
            if (KNOWN_KEYS.contains(key)) {
                values.put(key, value);
            }
        }
        return values;
    }

    private void writeSettingsFile(Values values) {
        Path target = Path.of(settingsFile).toAbsolutePath();
        Path dir = target.getParent();
        Path tmp = null;
        try {
            if (dir != null) {
                Files.createDirectories(dir);
            }
            tmp = Files.createTempFile(dir, ".mail-", ".tmp");
            String content = "# Klearvoy 审核邮件配置 —— 由后台「系统设置 → 邮件」写入\n"
                    + "# 写入时间：" + LocalDateTime.now().format(DateTimeFormatter.ISO_LOCAL_DATE_TIME) + "\n"
                    + "# 投递间隔不在本文件。MAIL_DISPATCH_INTERVAL_MS / MAIL_DISPATCH_INITIAL_DELAY_MS 只认环境变量，改完要重启。\n"
                    + KEY_ENABLED + "=" + values.enabled() + "\n"
                    + KEY_HOST + "=" + values.host() + "\n"
                    + KEY_PORT + "=" + values.port() + "\n"
                    + KEY_USERNAME + "=" + values.username() + "\n"
                    + KEY_PASSWORD + "=" + values.password() + "\n"
                    + KEY_FROM + "=" + values.from() + "\n"
                    + KEY_STARTTLS + "=" + values.starttls() + "\n"
                    + KEY_ADMIN_RECIPIENTS + "=" + values.adminRecipients() + "\n"
                    + KEY_MAX_ATTEMPTS + "=" + values.maxAttempts() + "\n"
                    + KEY_BATCH_SIZE + "=" + values.batchSize() + "\n";
            Files.writeString(tmp, content, StandardCharsets.UTF_8, StandardOpenOption.TRUNCATE_EXISTING);
            restrictToOwnerOnly(tmp);
            try {
                Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (AtomicMoveNotSupportedException e) {
                Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING);
            }
            tmp = null;
            restrictToOwnerOnly(target);
        } catch (IOException e) {
            throw new BusinessException("保存审核邮件配置失败（" + target + "）：" + e.getMessage()
                    + "——请检查该目录是否存在且对应用用户可写");
        } finally {
            if (tmp != null) {
                try {
                    Files.deleteIfExists(tmp);
                } catch (IOException ignored) {
                    log.debug("未能删除临时邮件配置 {}", tmp);
                }
            }
        }
    }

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

    private String passwordSource(String password) {
        if (password.isBlank()) {
            return "none";
        }
        if (keysFromFile.contains(KEY_PASSWORD)) {
            return "file";
        }
        return config.envPassword().isBlank() ? "none" : "env";
    }

    private static boolean strictBoolean(String key, String value) {
        if ("true".equalsIgnoreCase(value.strip())) {
            return true;
        }
        if ("false".equalsIgnoreCase(value.strip())) {
            return false;
        }
        throw new IllegalStateException(key + " 只能是 true 或 false");
    }

    private static int strictInt(String key, String value) {
        try {
            return Integer.parseInt(value.strip());
        } catch (NumberFormatException ex) {
            throw new IllegalStateException(key + " 必须是整数");
        }
    }

    private static void requireSingleLine(String label, String value) {
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c == '\n' || c == '\r' || c < 0x20 || c == 0x7f) {
                throw new BusinessException(label + " 不能包含换行或控制字符");
            }
        }
    }

    private static String describe(Values before, Values after, boolean passwordChanged, boolean cleared) {
        List<String> parts = new ArrayList<>();
        if (before.enabled() != after.enabled()) {
            parts.add("启用 " + before.enabled() + " → " + after.enabled());
        }
        if (!before.host().equals(after.host())) {
            parts.add("主机已更新");
        }
        if (before.port() != after.port()) {
            parts.add("端口 " + before.port() + " → " + after.port());
        }
        if (!before.username().equals(after.username())) {
            parts.add("用户名已更新");
        }
        if (passwordChanged) {
            parts.add(cleared ? "密码已清除" : "密码已更新");
        }
        if (!before.from().equals(after.from())) {
            parts.add("发件地址已更新");
        }
        if (before.starttls() != after.starttls()) {
            parts.add("STARTTLS " + before.starttls() + " → " + after.starttls());
        }
        if (!before.adminRecipients().equals(after.adminRecipients())) {
            parts.add("管理员收件人已更新");
        }
        if (before.maxAttempts() != after.maxAttempts()) {
            parts.add("最大尝试 " + before.maxAttempts() + " → " + after.maxAttempts());
        }
        if (before.batchSize() != after.batchSize()) {
            parts.add("每轮封数 " + before.batchSize() + " → " + after.batchSize());
        }
        return parts.isEmpty() ? "审核邮件配置无实质变化" : String.join("；", parts);
    }
}
