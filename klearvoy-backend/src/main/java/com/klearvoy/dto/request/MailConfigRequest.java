package com.klearvoy.dto.request;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 后台修改审核邮件配置（{@code PUT /api/admin/mail/config}）。
 *
 * <p>除密码外，给出的字段都会写入（空串是合法值，例如清空管理员名单）。
 * {@code null} 表示这次不改。密码用空白表示不改；真要删掉必须 {@code clearPassword=true}。
 * 调度间隔不在这里：那两项只认环境变量，改完要重启。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class MailConfigRequest {

    private Boolean enabled;
    private String host;
    private Integer port;
    private String username;
    /** 新密码。空白 = 不改。响应里永远不会把这个值发回去。 */
    private String password;
    private Boolean clearPassword;
    private String from;
    private Boolean starttls;
    private String adminRecipients;
    private Integer maxAttempts;
    private Integer batchSize;
}
