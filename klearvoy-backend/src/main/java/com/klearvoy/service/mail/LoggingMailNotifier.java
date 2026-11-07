package com.klearvoy.service.mail;

import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * 邮件开关关闭时的兜底实现。只记录收件人与主题，不连网络，也不把队列行标成已发送。
 * 调度器在开关关闭时根本不调用它——待发信留在 PENDING，打开 SMTP 后补发。
 * 这个 bean 留给直接注入 {@link MailNotifier} 的测试，以及「开关关了仍有一个实现」这件事本身。
 */
@Slf4j
@Component
@ConditionalOnProperty(prefix = "app.mail", name = "enabled", havingValue = "false", matchIfMissing = true)
public class LoggingMailNotifier implements MailNotifier {

    @Override
    public void send(String to, String subject, String body) {
        log.warn("审核邮件未真正投递（app.mail.enabled=false）。to={} subject={}。"
                + "已入队的信仍是 PENDING，配置 SMTP 并设 MAIL_ENABLED=true 后由调度器补发。", to, subject);
    }
}
