package com.klearvoy.service.mail;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.concurrent.atomic.AtomicReference;

/**
 * 审核邮件的当前生效值。环境变量在构造时读入；{@link MailSettingsService}
 * 启动时再把配置文件叠上去，后台保存后直接 {@link #replace(Values)}。
 *
 * <p>调度间隔不在 {@link Values} 里：{@code @Scheduled} 在启动时就把间隔烘进调度器，
 * 改 {@code MAIL_DISPATCH_INTERVAL_MS} / {@code MAIL_DISPATCH_INITIAL_DELAY_MS} 必须重启。
 */
@Component
public class MailRuntimeConfig {

    private final AtomicReference<Values> current;
    private final String envPassword;
    private final long dispatchIntervalMs;
    private final long dispatchInitialDelayMs;

    @Autowired
    public MailRuntimeConfig(
            @Value("${app.mail.enabled:false}") boolean enabled,
            @Value("${app.mail.from:}") String from,
            @Value("${app.mail.host:}") String host,
            @Value("${app.mail.port:587}") int port,
            @Value("${app.mail.username:}") String username,
            @Value("${app.mail.password:}") String password,
            @Value("${app.mail.starttls:true}") boolean starttls,
            @Value("${app.mail.admin-recipients:}") String adminRecipients,
            @Value("${app.mail.max-attempts:5}") int maxAttempts,
            @Value("${app.mail.batch-size:20}") int batchSize,
            @Value("${app.mail.dispatch-interval-ms:60000}") long dispatchIntervalMs,
            @Value("${app.mail.dispatch-initial-delay-ms:60000}") long dispatchInitialDelayMs) {
        this(values(enabled, from, host, port, username, password, starttls, adminRecipients,
                        maxAttempts, batchSize),
                password == null ? "" : password,
                dispatchIntervalMs,
                dispatchInitialDelayMs);
    }

    public MailRuntimeConfig(Values initial, String envPassword,
                             long dispatchIntervalMs, long dispatchInitialDelayMs) {
        this.current = new AtomicReference<>(initial);
        this.envPassword = envPassword == null ? "" : envPassword;
        this.dispatchIntervalMs = dispatchIntervalMs;
        this.dispatchInitialDelayMs = dispatchInitialDelayMs;
    }

    public Values get() {
        return current.get();
    }

    public void replace(Values next) {
        current.set(next);
    }

    public String envPassword() {
        return envPassword;
    }

    public long dispatchIntervalMs() {
        return dispatchIntervalMs;
    }

    public long dispatchInitialDelayMs() {
        return dispatchInitialDelayMs;
    }

    public static Values values(boolean enabled, String from, String host, int port,
                                String username, String password, boolean starttls,
                                String adminRecipients, int maxAttempts, int batchSize) {
        return new Values(enabled, empty(from), empty(host), port, empty(username), empty(password),
                starttls, empty(adminRecipients), maxAttempts, batchSize);
    }

    private static String empty(String value) {
        return value == null ? "" : value;
    }

    public record Values(
            boolean enabled,
            String from,
            String host,
            int port,
            String username,
            String password,
            boolean starttls,
            String adminRecipients,
            int maxAttempts,
            int batchSize) {
    }
}
