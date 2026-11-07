package com.klearvoy.service.mail;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.JavaMailSenderImpl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

class SmtpMailNotifierTest {

    @Test
    @DisplayName("真发送器把 from/to/主题/正文交给 JavaMailSender")
    void send_buildsMessage() {
        JavaMailSender sender = mock(JavaMailSender.class);
        SmtpMailNotifier notifier = new SmtpMailNotifier(sender, " noreply@klearvoy.com ");

        notifier.send("buyer@example.com", "主题", "正文");

        org.mockito.ArgumentCaptor<SimpleMailMessage> captor =
                org.mockito.ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(sender).send(captor.capture());
        SimpleMailMessage message = captor.getValue();
        assertEquals("noreply@klearvoy.com", message.getFrom());
        assertEquals("buyer@example.com", message.getTo()[0]);
        assertEquals("主题", message.getSubject());
        assertEquals("正文", message.getText());
    }

    @Test
    @DisplayName("发件地址或 SMTP 主机为空时启动失败，而不是发出空信")
    void blankFromOrHost_failsFast() {
        JavaMailSender sender = mock(JavaMailSender.class);
        IllegalStateException from = assertThrows(IllegalStateException.class,
                () -> new SmtpMailNotifier(sender, " "));
        assertTrue(from.getMessage().contains("MAIL_FROM"));

        IllegalStateException host = assertThrows(IllegalStateException.class,
                () -> MailTransports.create("  ", 587, "", "", true));
        assertTrue(host.getMessage().contains("MAIL_HOST"));
        verify(sender, org.mockito.Mockito.never()).send(any(SimpleMailMessage.class));
    }

    @Test
    @DisplayName("发送器使用 UTF-8；没填用户名就不打开 SMTP 认证")
    void transport_usesUtf8AndOptionalAuth() {
        JavaMailSenderImpl sender = (JavaMailSenderImpl) MailTransports.create(
                "smtp.example.com", 2525, "", null, true);
        assertEquals("smtp.example.com", sender.getHost());
        assertEquals(2525, sender.getPort());
        assertEquals("UTF-8", sender.getDefaultEncoding());
        assertEquals("false", sender.getJavaMailProperties().getProperty("mail.smtp.auth"));
        assertEquals("true", sender.getJavaMailProperties().getProperty("mail.smtp.starttls.enable"));

        JavaMailSenderImpl authed = (JavaMailSenderImpl) MailTransports.create(
                "smtp.example.com", 587, "user", "secret", false);
        assertEquals("user", authed.getUsername());
        assertEquals("true", authed.getJavaMailProperties().getProperty("mail.smtp.auth"));
    }

    @Test
    @DisplayName("开关关闭时的兜底实现只记日志，不声称已经发出")
    void loggingNotifier_doesNotClaimDelivery() {
        Logger logger = (Logger) LoggerFactory.getLogger(LoggingMailNotifier.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);
        try {
            new LoggingMailNotifier().send("buyer@example.com", "主题", "正文");
        } finally {
            logger.detachAppender(appender);
        }
        assertEquals(1, appender.list.size());
        String text = appender.list.get(0).getFormattedMessage();
        assertTrue(text.contains("buyer@example.com"));
        assertTrue(text.contains("未真正投递"));
        assertTrue(text.contains("PENDING"));
    }
}
