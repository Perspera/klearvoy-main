package com.klearvoy.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.klearvoy.dto.request.MailConfigRequest;
import com.klearvoy.dto.response.MailConfigResponse;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.service.mail.MailRuntimeConfig;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.FileSystems;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

class MailSettingsServiceTest {

    private static final String SECRET = "SuperSecretValue";

    @TempDir
    Path tempDir;

    @Test
    @DisplayName("配置文件盖过环境变量；响应里没有密码的任何字符")
    void fileOverridesEnvAndResponseHidesPassword() throws Exception {
        Path file = tempDir.resolve("mail.env");
        Files.writeString(file, """
                MAIL_ENABLED=true
                MAIL_HOST=smtp.file.example
                MAIL_FROM=from-file@klearvoy.com
                MAIL_PASSWORD=%s
                MAIL_DISPATCH_INTERVAL_MS=1000
                """.formatted(SECRET));
        MailRuntimeConfig config = envConfig();
        MailSettingsService service = service(config, file);
        service.load();

        assertTrue(config.get().enabled());
        assertEquals("smtp.file.example", config.get().host());
        assertEquals("from-file@klearvoy.com", config.get().from());
        assertEquals(SECRET, config.get().password());
        assertEquals(60_000, config.dispatchIntervalMs());

        MailConfigResponse view = service.snapshot();
        String json = new ObjectMapper().writeValueAsString(view);
        assertFalse(json.contains(SECRET));
        assertFalse(json.contains("Super"));
        assertTrue(view.isHasPassword());
        assertEquals("********", view.getPasswordMasked());
        assertEquals("file", view.getPasswordSource());
        assertEquals(60_000, view.getDispatchIntervalMs());
    }

    @Test
    @DisplayName("空白密码表示不改；显式清除才会删掉")
    void blankPasswordKeepsExistingUntilCleared() throws Exception {
        Path file = tempDir.resolve("mail.env");
        MailRuntimeConfig config = envConfig();
        OperationLogService logs = mock(OperationLogService.class);
        MailSettingsService service = new MailSettingsService(config, logs, file.toString());
        service.load();

        MailConfigRequest keep = new MailConfigRequest();
        keep.setEnabled(true);
        keep.setHost("smtp.env.example");
        keep.setFrom("from-env@klearvoy.com");
        keep.setPassword("   ");
        MailConfigResponse kept = service.update(keep);
        assertEquals(SECRET, config.get().password());
        assertEquals("********", kept.getPasswordMasked());
        assertTrue(Files.readString(file).contains("MAIL_PASSWORD=" + SECRET));
        assertFalse(new ObjectMapper().writeValueAsString(kept).contains(SECRET));

        MailConfigRequest clear = new MailConfigRequest();
        clear.setClearPassword(true);
        clear.setEnabled(false);
        MailConfigResponse cleared = service.update(clear);
        assertEquals("", config.get().password());
        assertFalse(cleared.isHasPassword());
        assertEquals("", cleared.getPasswordMasked());
        assertEquals("none", cleared.getPasswordSource());
        verify(logs, org.mockito.Mockito.atLeastOnce()).log(eq("UPDATE"), eq("MAIL_CONFIG"),
                any(), any(), org.mockito.ArgumentMatchers.contains("密码已清除"));
    }

    @Test
    @DisplayName("启用但没有主机时整批不写，内存保持原样")
    void enableWithoutHostDoesNotWrite() {
        Path file = tempDir.resolve("mail.env");
        MailRuntimeConfig config = envConfig();
        MailSettingsService service = service(config, file);
        service.load();
        MailConfigRequest request = new MailConfigRequest();
        request.setEnabled(true);
        request.setHost("  ");
        request.setFrom("");

        BusinessException ex = assertThrows(BusinessException.class, () -> service.update(request));
        assertTrue(ex.getMessage().contains("SMTP 主机"));
        assertFalse(Files.exists(file));
        assertFalse(config.get().enabled());
        assertEquals("smtp.env.example", config.get().host());
    }

    @Test
    @DisplayName("换行不能写进配置文件")
    void newlineIsRejected() {
        Path file = tempDir.resolve("mail.env");
        MailSettingsService service = service(envConfig(), file);
        service.load();
        MailConfigRequest request = new MailConfigRequest();
        request.setPassword("ok\nMAIL_ENABLED=true");

        BusinessException ex = assertThrows(BusinessException.class, () -> service.update(request));
        assertTrue(ex.getMessage().contains("密码"));
        assertFalse(ex.getMessage().contains("MAIL_ENABLED=true"));
        assertFalse(Files.exists(file));
    }

    @Test
    @DisplayName("环境变量启用但主机为空、又没有配置文件时拒绝启动")
    void enabledEnvWithoutHostFailsStartup() {
        MailRuntimeConfig config = new MailRuntimeConfig(
                MailRuntimeConfig.values(true, "", "", 587, "", "", true, "", 5, 20),
                "", 60_000, 60_000);
        MailSettingsService service = service(config, tempDir.resolve("missing.env"));
        IllegalStateException ex = assertThrows(IllegalStateException.class, service::load);
        assertTrue(ex.getMessage().contains("MAIL_HOST"));
        assertTrue(ex.getMessage().contains("MAIL_FROM"));
    }

    @Test
    @DisplayName("保存后的文件只有属主可读写（POSIX 环境）")
    void savedFileIsOwnerOnly() throws Exception {
        org.junit.jupiter.api.Assumptions.assumeTrue(
                FileSystems.getDefault().supportedFileAttributeViews().contains("posix"),
                "非 POSIX 文件系统，跳过权限断言");

        Path file = tempDir.resolve("nested/mail.env");
        MailSettingsService service = service(envConfig(), file);
        service.load();
        MailConfigRequest request = new MailConfigRequest();
        request.setHost("smtp.env.example");
        service.update(request);

        Set<java.nio.file.attribute.PosixFilePermission> perms = Files.getPosixFilePermissions(file);
        assertEquals(PosixFilePermissions.fromString("rw-------"), perms,
                "配置文件必须是 600，否则同机其它用户可读到密码");
    }

    private MailSettingsService service(MailRuntimeConfig config, Path file) {
        return new MailSettingsService(config, mock(OperationLogService.class), file.toString());
    }

    private static MailRuntimeConfig envConfig() {
        return new MailRuntimeConfig(
                MailRuntimeConfig.values(false, "from-env@klearvoy.com", "smtp.env.example",
                        587, "env-user", SECRET, true, "", 5, 20),
                SECRET, 60_000, 60_000);
    }
}
