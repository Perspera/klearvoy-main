package com.klearvoy.service.mail;

/**
 * 把一封已经落库的审核邮件交给某个投递通道（OP-127）。
 *
 * <p>实现只有两个，由 {@code app.mail.enabled} 二选一：{@link SmtpMailNotifier} 真发，
 * {@link LoggingMailNotifier} 只记日志。调度器在开关关闭时不调用任何一个，行保持 PENDING。
 */
public interface MailNotifier {

    void send(String to, String subject, String body);
}
