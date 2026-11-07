package com.klearvoy.service.mail;

/**
 * 把一封已经落库的审核邮件交给某个投递通道（OP-127）。
 *
 * <p>{@link SmtpMailNotifier} 按当前配置真发，{@link LoggingMailNotifier} 只记日志。
 * 调度器在开关关闭时不调用任何一个，行保持 PENDING。开关可以在后台热更，不再二选一创建 bean。
 */
public interface MailNotifier {

    void send(String to, String subject, String body);
}
