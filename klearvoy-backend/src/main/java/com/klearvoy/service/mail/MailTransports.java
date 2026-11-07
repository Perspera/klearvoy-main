package com.klearvoy.service.mail;

import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.JavaMailSenderImpl;

import java.nio.charset.StandardCharsets;
import java.util.Properties;

/**
 * 按配置组装一个真的 {@link JavaMailSender}。不走 Boot 的 {@code spring.mail.*} 自动配置：
 * 那条路径在 host 为空时仍可能造出一个发不出去的 bean，调用方分不清「没配」和「配错了」。
 */
final class MailTransports {

    private MailTransports() {
    }

    static JavaMailSender create(String host, int port, String username, String password, boolean starttls) {
        if (host == null || host.isBlank()) {
            throw new IllegalStateException(
                    "app.mail.enabled=true 但 MAIL_HOST 为空。审核邮件不会静默丢弃："
                            + "补上 SMTP 主机，或把 MAIL_ENABLED 设回 false。");
        }
        JavaMailSenderImpl sender = new JavaMailSenderImpl();
        sender.setHost(host.trim());
        sender.setPort(port);
        sender.setDefaultEncoding(StandardCharsets.UTF_8.name());
        boolean auth = username != null && !username.isBlank();
        if (auth) {
            sender.setUsername(username.trim());
            sender.setPassword(password == null ? "" : password);
        }
        Properties props = new Properties();
        props.put("mail.smtp.auth", Boolean.toString(auth));
        props.put("mail.smtp.starttls.enable", Boolean.toString(starttls));
        props.put("mail.smtp.connectiontimeout", "5000");
        props.put("mail.smtp.timeout", "8000");
        props.put("mail.smtp.writetimeout", "8000");
        sender.setJavaMailProperties(props);
        return sender;
    }
}
