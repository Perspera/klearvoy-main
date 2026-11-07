package com.klearvoy.dto.response;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 审核邮件配置的脱敏视图。没有密码字段，只有「有没有」和来源。
 * 明文密码一旦进响应，就会出现在浏览器开发工具和访问日志里。
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class MailConfigResponse {

    private boolean enabled;
    private String host;
    private int port;
    private String username;
    private boolean hasPassword;
    /** 已设置时固定为 8 个星号，不包含密码的任何字符。未设置时为空串。 */
    private String passwordMasked;
    /** {@code file} / {@code env} / {@code none}。 */
    private String passwordSource;
    private String from;
    private boolean starttls;
    private String adminRecipients;
    private int maxAttempts;
    private int batchSize;
    /** 只读。来自环境变量，改完要重启。 */
    private long dispatchIntervalMs;
    /** 只读。来自环境变量，改完要重启。 */
    private long dispatchInitialDelayMs;
    private String settingsFile;
    private boolean settingsFileExists;
    private boolean settingsFileWritable;
}
