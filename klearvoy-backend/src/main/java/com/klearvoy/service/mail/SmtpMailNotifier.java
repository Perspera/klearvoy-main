package com.klearvoy.service.mail;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Component;

/**
 * 用 JavaMail 把审核信发出去。只在 {@code app.mail.enabled=true} 时存在。
 * host 或 from 为空则构造失败，应用起不来——开关打开却没有发件身份，比启动后全部失败更吵、也更早。
 */
@Component
@ConditionalOnProperty(prefix = "app.mail", name = "enabled", havingValue = "true")
public class SmtpMailNotifier implements MailNotifier {

    private final JavaMailSender sender;
    private final String from;

    public SmtpMailNotifier(
            @Value("${app.mail.host:}") String host,
            @Value("${app.mail.port:587}") int port,
            @Value("${app.mail.username:}") String username,
            @Value("${app.mail.password:}") String password,
            @Value("${app.mail.starttls:true}") boolean starttls,
            @Value("${app.mail.from:}") String from) {
        this(MailTransports.create(host, port, username, password, starttls), from);
    }

    SmtpMailNotifier(JavaMailSender sender, String from) {
        if (from == null || from.isBlank()) {
            throw new IllegalStateException(
                    "app.mail.enabled=true 但 MAIL_FROM 为空。审核邮件不会静默丢弃："
                            + "补上发件地址，或把 MAIL_ENABLED 设回 false。");
        }
        this.sender = sender;
        this.from = from.trim();
    }

    @Override
    public void send(String to, String subject, String body) {
        SimpleMailMessage message = new SimpleMailMessage();
        message.setFrom(from);
        message.setTo(to);
        message.setSubject(subject);
        message.setText(body);
        sender.send(message);
    }
}
