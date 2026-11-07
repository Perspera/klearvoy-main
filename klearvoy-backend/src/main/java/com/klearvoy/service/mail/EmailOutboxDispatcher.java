package com.klearvoy.service.mail;

import com.klearvoy.common.StableSort;
import com.klearvoy.entity.EmailOutbox;
import com.klearvoy.repository.EmailOutboxRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;

/**
 * 把 {@code email_outbox} 里到期的 PENDING 交给 {@link SmtpMailNotifier}。
 *
 * <p>开关、尝试次数和每轮封数每次调度现读，后台保存后下一轮就生效。
 * 开关关闭时不投递、不把行改成已发送：只在还有待发信时打一条警告。
 * 发信失败只改这一行的次数和下次时间，不抛出去——调度线程挂了，后面的信和别的定时任务一起停。
 */
@Slf4j
@Component
public class EmailOutboxDispatcher {

    private final EmailOutboxRepository repository;
    private final SmtpMailNotifier smtp;
    private final MailRuntimeConfig config;

    public EmailOutboxDispatcher(EmailOutboxRepository repository,
                                 SmtpMailNotifier smtp,
                                 MailRuntimeConfig config) {
        this.repository = repository;
        this.smtp = smtp;
        this.config = config;
    }

    @Scheduled(
            fixedDelayString = "${app.mail.dispatch-interval-ms:60000}",
            initialDelayString = "${app.mail.dispatch-initial-delay-ms:60000}")
    public void dispatch() {
        dispatch(LocalDateTime.now());
    }

    void dispatch(LocalDateTime now) {
        MailRuntimeConfig.Values current = config.get();
        if (!current.enabled()) {
            long waiting = repository.countByStatus(EmailOutbox.PENDING);
            if (waiting > 0) {
                log.warn("有 {} 封审核邮件待投递，但邮件开关是关的。它们会留在队列里，"
                        + "在后台「系统设置 → 邮件」或环境变量里配好 SMTP 并打开开关后补发。", waiting);
            }
            return;
        }
        int batchSize = Math.max(1, current.batchSize());
        List<EmailOutbox> due = repository.findDue(
                EmailOutbox.PENDING,
                now,
                PageRequest.of(0, batchSize, StableSort.by("id", Sort.Direction.ASC)));
        int maxAttempts = Math.max(1, current.maxAttempts());
        for (EmailOutbox row : due) {
            deliver(smtp, row, now, maxAttempts);
        }
    }

    private void deliver(SmtpMailNotifier notifier, EmailOutbox row, LocalDateTime now, int maxAttempts) {
        int attempt = row.getAttempts() + 1;
        row.setAttempts(attempt);
        row.setNextAttemptAt(now.plus(backoff(attempt)));
        try {
            repository.save(row);
        } catch (Exception ex) {
            log.error("审核邮件未能记下第 {} 次尝试（id={}），本轮跳过: {}",
                    attempt, row.getId(), ex.getMessage(), ex);
            return;
        }
        try {
            notifier.send(row.getRecipient(), row.getSubject(), row.getBody());
            row.setStatus(EmailOutbox.SENT);
            row.setSentAt(LocalDateTime.now());
            row.setLastError(null);
            repository.save(row);
        } catch (Exception ex) {
            row.setLastError(truncate(ex.getMessage()));
            if (attempt >= maxAttempts) {
                row.setStatus(EmailOutbox.FAILED);
                log.error("审核邮件投递失败且已达 {} 次上限，不再重试。id={} to={} : {}",
                        maxAttempts, row.getId(), row.getRecipient(), ex.getMessage(), ex);
            } else {
                row.setStatus(EmailOutbox.PENDING);
                log.warn("审核邮件投递失败，将重试（{}/{}）。id={} to={} : {}",
                        attempt, maxAttempts, row.getId(), row.getRecipient(), ex.getMessage());
            }
            try {
                repository.save(row);
            } catch (Exception saveEx) {
                log.error("审核邮件失败状态写回失败 id={}: {}", row.getId(), saveEx.getMessage(), saveEx);
            }
        }
    }

    static Duration backoff(int attempt) {
        return switch (attempt) {
            case 1 -> Duration.ofMinutes(1);
            case 2 -> Duration.ofMinutes(5);
            case 3 -> Duration.ofMinutes(15);
            default -> Duration.ofHours(1);
        };
    }

    private static String truncate(String raw) {
        if (raw == null || raw.isBlank()) {
            return "send failed";
        }
        String oneLine = raw.replace('\r', ' ').replace('\n', ' ').trim();
        return oneLine.length() <= 500 ? oneLine : oneLine.substring(0, 500);
    }
}
