package com.klearvoy.service.mail;

import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

/**
 * 只记录收件人与主题，不连网络，也不把队列行标成已发送。
 * 调度器在开关关闭时根本不调用它——待发信留在 PENDING。
 * 这个 bean 留给直接注入 {@link MailNotifier} 的测试，以及「始终有一个不发信的实现」这件事本身。
 */
@Slf4j
@Component
public class LoggingMailNotifier implements MailNotifier {

    @Override
    public void send(String to, String subject, String body) {
        log.warn("审核邮件未真正投递（app.mail.enabled=false）。to={} subject={}。"
                + "已入队的信仍是 PENDING，配置 SMTP 并设 MAIL_ENABLED=true 后由调度器补发。", to, subject);
    }
}
