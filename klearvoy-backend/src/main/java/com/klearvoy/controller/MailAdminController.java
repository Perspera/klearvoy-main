package com.klearvoy.controller;

import com.klearvoy.dto.request.MailConfigRequest;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.MailConfigResponse;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.service.MailSettingsService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 后台「系统设置 → 邮件」。路径已经落在 {@code /api/admin/**} 的管理员规则下，
 * 这里再写一层 {@code @PreAuthorize}，跟机翻配置一样。
 *
 * <p>响应不含密码。调度间隔只读，改环境变量后要重启。
 */
@RestController
@RequestMapping("/api/admin/mail")
@PreAuthorize("hasRole('ADMIN')")
public class MailAdminController {

    private final MailSettingsService settings;

    public MailAdminController(MailSettingsService settings) {
        this.settings = settings;
    }

    @GetMapping("/config")
    public ResponseEntity<ApiResponse<MailConfigResponse>> getMailConfig() {
        return ResponseEntity.ok(ApiResponse.success("查询成功", settings.snapshot()));
    }

    @PutMapping("/config")
    public ResponseEntity<ApiResponse<MailConfigResponse>> updateMailConfig(
            @RequestBody(required = false) MailConfigRequest body) {
        if (body == null) {
            throw new BusinessException("缺少请求体：至少给出要改的邮件配置项");
        }
        return ResponseEntity.ok(ApiResponse.success("已保存并生效", settings.update(body)));
    }
}
