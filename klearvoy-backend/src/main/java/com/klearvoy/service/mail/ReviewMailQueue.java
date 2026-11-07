package com.klearvoy.service.mail;

import com.klearvoy.entity.EmailOutbox;
import com.klearvoy.entity.User;
import com.klearvoy.repository.EmailOutboxRepository;
import com.klearvoy.repository.UserRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.LocalDateTime;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

/**
 * 把审核相关的信放进 {@code email_outbox}。投递不在这里发生。
 *
 * <p>与 {@code OperationLogService#logAfterCommit} 同一形状：业务事务提交之后才写队列；
 * 没有事务（注册的 {@code save} 自己提交）就当场写。任何异常都吞掉并打错误日志，
 * 调用方拿到的仍是注册或审核成功。
 *
 * <p>待审信只在「注册审核开关为开、且真的新建了用户」时入队，收件人是管理员。
 * 通过 / 停用只在启用状态真的变了时入队，收件人是该用户。重复点击审核按钮不会再写一封。
 */
@Slf4j
@Service
public class ReviewMailQueue {

    private final EmailOutboxRepository outboxRepository;
    private final UserRepository userRepository;
    private final String adminRecipients;

    public ReviewMailQueue(EmailOutboxRepository outboxRepository,
                           UserRepository userRepository,
                           @Value("${app.mail.admin-recipients:}") String adminRecipients) {
        this.outboxRepository = outboxRepository;
        this.userRepository = userRepository;
        this.adminRecipients = adminRecipients;
    }

    public void enqueuePendingReviewAfterCommit(User user) {
        if (user == null || user.getId() == null) {
            log.error("待审邮件未入队：新用户没有 id，注册结果本身不受影响");
            return;
        }
        long userId = user.getId();
        String name = user.getName();
        String email = user.getEmail();
        String company = user.getCompany();
        String country = user.getCountry();
        runAfterCommit(() -> insertPendingReview(userId, name, email, company, country));
    }

    public void enqueueStatusChangeAfterCommit(User user, boolean enabled) {
        if (user == null || user.getId() == null) {
            log.error("审核结果邮件未入队：用户没有 id");
            return;
        }
        if (user.getEmail() == null || user.getEmail().isBlank()) {
            log.error("审核结果邮件未入队：用户 {} 没有邮箱", user.getId());
            return;
        }
        long userId = user.getId();
        String name = user.getName();
        String email = user.getEmail();
        String transitionId = UUID.randomUUID().toString();
        runAfterCommit(() -> insertStatusChange(userId, name, email, enabled, transitionId));
    }

    private void insertPendingReview(long userId, String name, String email, String company, String country) {
        User snapshot = snapshot(userId, name, email, company, country);
        List<String> recipients = resolveAdminRecipients();
        if (recipients.isEmpty()) {
            log.error("新用户 {} 已落库待审核，但没有收件人：没有已启用的 ADMIN 邮箱，也没有配置 MAIL_ADMIN_RECIPIENTS",
                    email);
            return;
        }
        for (String to : recipients) {
            insert(ReviewMailMessages.pendingReviewKey(userId, to),
                    EmailOutbox.KIND_PENDING_REVIEW,
                    to,
                    ReviewMailMessages.pendingReviewSubject(snapshot),
                    ReviewMailMessages.pendingReviewBody(snapshot));
        }
    }

    private void insertStatusChange(long userId, String name, String email, boolean enabled, String transitionId) {
        User snapshot = snapshot(userId, name, email, null, null);
        String to = email.trim().toLowerCase(Locale.ROOT);
        if (enabled) {
            insert(ReviewMailMessages.statusKey(userId, true, transitionId),
                    EmailOutbox.KIND_ACCOUNT_ENABLED,
                    to,
                    ReviewMailMessages.enabledSubject(),
                    ReviewMailMessages.enabledBody(snapshot));
        } else {
            insert(ReviewMailMessages.statusKey(userId, false, transitionId),
                    EmailOutbox.KIND_ACCOUNT_DISABLED,
                    to,
                    ReviewMailMessages.disabledSubject(),
                    ReviewMailMessages.disabledBody(snapshot));
        }
    }

    private void insert(String dedupeKey, String kind, String recipient, String subject, String body) {
        try {
            if (outboxRepository.existsByDedupeKey(dedupeKey)) {
                return;
            }
            EmailOutbox row = new EmailOutbox();
            row.setDedupeKey(dedupeKey);
            row.setKind(kind);
            row.setRecipient(recipient);
            row.setSubject(subject);
            row.setBody(body);
            row.setStatus(EmailOutbox.PENDING);
            row.setAttempts(0);
            LocalDateTime now = LocalDateTime.now();
            row.setCreatedAt(now);
            row.setNextAttemptAt(now);
            outboxRepository.save(row);
        } catch (DataIntegrityViolationException ex) {
            log.debug("审核邮件已入队，跳过重复 kind={} to={}", kind, recipient);
        } catch (Exception ex) {
            log.error("审核邮件入队失败（不影响注册落库或审核结果） kind={} to={}: {}",
                    kind, recipient, ex.getMessage(), ex);
        }
    }

    private List<String> resolveAdminRecipients() {
        Set<String> out = new LinkedHashSet<>();
        String configured = adminRecipients == null ? "" : adminRecipients;
        if (!configured.isBlank()) {
            for (String part : configured.split(",")) {
                addRecipient(out, part);
            }
            return List.copyOf(out);
        }
        for (User admin : userRepository.findByRoleAndEnabledTrue("ADMIN")) {
            addRecipient(out, admin.getEmail());
        }
        return List.copyOf(out);
    }

    private static void addRecipient(Set<String> out, String raw) {
        if (raw == null) {
            return;
        }
        String email = raw.trim().toLowerCase(Locale.ROOT);
        if (!email.isBlank()) {
            out.add(email);
        }
    }

    private static User snapshot(long id, String name, String email, String company, String country) {
        User user = new User();
        user.setId(id);
        user.setName(name);
        user.setEmail(email);
        user.setCompany(company);
        user.setCountry(country);
        return user;
    }

    private void runAfterCommit(Runnable action) {
        Runnable safe = () -> {
            try {
                action.run();
            } catch (Exception ex) {
                log.error("审核邮件入队失败（不影响注册落库或审核结果）: {}", ex.getMessage(), ex);
            }
        };
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            safe.run();
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                safe.run();
            }
        });
    }
}
