package com.klearvoy.service.mail;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Component;

/**
 * 用当前生效的 SMTP 配置发信。后台改配置后下一封就走新主机，不用重启。
 *
 * <p>不再按启动时的 {@code app.mail.enabled} 决定这个 bean 在不在。
 * 开关关掉时调度器根本不调用它；开关打开但主机或发件地址为空，则在真正发送时失败，
 * 由调度器把这一行留在队列里。启动期的「启用却没配齐」由 {@code MailSettingsService#load()} 拦住。
 */
@Component
public class SmtpMailNotifier implements MailNotifier {

    private final MailRuntimeConfig config;
    private final JavaMailSender fixedSender;
    private final String fixedFrom;
    private final Object lock = new Object();
    private String fingerprint = "";
    private JavaMailSender cached;

    @Autowired
    public SmtpMailNotifier(MailRuntimeConfig config) {
        this.config = config;
        this.fixedSender = null;
        this.fixedFrom = null;
    }

    /** 测试：固定一条通道，不读运行时配置。 */
    SmtpMailNotifier(JavaMailSender sender, String from) {
        if (from == null || from.isBlank()) {
            throw new IllegalStateException(
                    "发件地址为空。审核邮件不会静默丢弃：补上 MAIL_FROM，或保持 MAIL_ENABLED=false。");
        }
        this.config = null;
        this.fixedSender = sender;
        this.fixedFrom = from.trim();
    }

    @Override
    public void send(String to, String subject, String body) {
        JavaMailSender sender;
        String from;
        if (fixedSender != null) {
            sender = fixedSender;
            from = fixedFrom;
        } else {
            MailRuntimeConfig.Values current = config.get();
            if (current.from() == null || current.from().isBlank()) {
                throw new IllegalStateException(
                        "MAIL_FROM 为空。审核邮件不会静默丢弃：补上发件地址，或把 MAIL_ENABLED 设回 false。");
            }
            sender = senderFor(current);
            from = current.from().trim();
        }
        SimpleMailMessage message = new SimpleMailMessage();
        message.setFrom(from);
        message.setTo(to);
        message.setSubject(subject);
        message.setText(body);
        sender.send(message);
    }

    private JavaMailSender senderFor(MailRuntimeConfig.Values current) {
        String next = current.host() + "\n" + current.port() + "\n" + current.username()
                + "\n" + current.password() + "\n" + current.starttls();
        synchronized (lock) {
            if (cached != null && next.equals(fingerprint)) {
                return cached;
            }
            cached = MailTransports.create(current.host(), current.port(), current.username(),
                    current.password(), current.starttls());
            fingerprint = next;
            return cached;
        }
    }
}
