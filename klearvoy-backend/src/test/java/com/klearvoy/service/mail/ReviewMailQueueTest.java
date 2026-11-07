package com.klearvoy.service.mail;

import com.klearvoy.entity.EmailOutbox;
import com.klearvoy.entity.User;
import com.klearvoy.repository.EmailOutboxRepository;
import com.klearvoy.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ReviewMailQueueTest {

    @Mock
    private EmailOutboxRepository outboxRepository;
    @Mock
    private UserRepository userRepository;

    @AfterEach
    void clearTransaction() {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.clearSynchronization();
        }
    }

    @Test
    @DisplayName("配置了收件人名单时只发给名单，不查管理员表")
    void configuredRecipients_skipAdminQuery() {
        when(outboxRepository.existsByDedupeKey(any())).thenReturn(false);
        when(outboxRepository.save(any(EmailOutbox.class))).thenAnswer(inv -> inv.getArgument(0));
        ReviewMailQueue queue = queue(" Ops@Klearvoy.com , , buyer@x.com ,ops@klearvoy.com ");

        queue.enqueuePendingReviewAfterCommit(applicant());

        ArgumentCaptor<EmailOutbox> rows = ArgumentCaptor.forClass(EmailOutbox.class);
        verify(outboxRepository, times(2)).save(rows.capture());
        assertEquals(List.of("ops@klearvoy.com", "buyer@x.com"),
                rows.getAllValues().stream().map(EmailOutbox::getRecipient).toList());
        assertEquals(EmailOutbox.KIND_PENDING_REVIEW, rows.getValue().getKind());
        assertEquals(EmailOutbox.PENDING, rows.getValue().getStatus());
        assertFalse(rows.getValue().getBody().contains("encoded-secret"));
        verify(userRepository, never()).findByRoleAndEnabledTrue(any());
    }

    @Test
    @DisplayName("名单为空时发给已启用的 ADMIN，入队失败不抛出")
    void fallbackAdmins_andSaveFailureDoesNotEscape() {
        User admin = new User();
        admin.setEmail("admin@klearvoy.com");
        admin.setRole("ADMIN");
        admin.setEnabled(true);
        when(userRepository.findByRoleAndEnabledTrue("ADMIN")).thenReturn(List.of(admin));
        when(outboxRepository.existsByDedupeKey(any())).thenReturn(false);
        when(outboxRepository.save(any(EmailOutbox.class)))
                .thenThrow(new RuntimeException("db down"));
        ReviewMailQueue queue = queue("");

        assertDoesNotThrow(() -> queue.enqueuePendingReviewAfterCommit(applicant()));
        verify(outboxRepository).save(any(EmailOutbox.class));
    }

    @Test
    @DisplayName("唯一键冲突视为已经入过队")
    void duplicateKey_isSwallowed() {
        when(outboxRepository.existsByDedupeKey(any())).thenReturn(false);
        when(outboxRepository.save(any(EmailOutbox.class)))
                .thenThrow(new DataIntegrityViolationException("dup"));
        ReviewMailQueue queue = queue("admin@klearvoy.com");

        assertDoesNotThrow(() -> queue.enqueueStatusChangeAfterCommit(applicant(), true));

        ArgumentCaptor<EmailOutbox> row = ArgumentCaptor.forClass(EmailOutbox.class);
        verify(outboxRepository).save(row.capture());
        assertEquals(EmailOutbox.KIND_ACCOUNT_ENABLED, row.getValue().getKind());
        assertEquals("buyer@example.com", row.getValue().getRecipient());
        assertTrue(row.getValue().getBody().contains("approved"));
    }

    @Test
    @DisplayName("停用信走 ACCOUNT_DISABLED，没有拒绝原因")
    void disable_enqueuesDisabledNotice() {
        when(outboxRepository.existsByDedupeKey(any())).thenReturn(false);
        when(outboxRepository.save(any(EmailOutbox.class))).thenAnswer(inv -> inv.getArgument(0));
        ReviewMailQueue queue = queue("");

        queue.enqueueStatusChangeAfterCommit(applicant(), false);

        ArgumentCaptor<EmailOutbox> row = ArgumentCaptor.forClass(EmailOutbox.class);
        verify(outboxRepository).save(row.capture());
        assertEquals(EmailOutbox.KIND_ACCOUNT_DISABLED, row.getValue().getKind());
        assertTrue(row.getValue().getBody().contains("disabled"));
        assertFalse(row.getValue().getBody().contains("原因"));
        verify(userRepository, never()).findByRoleAndEnabledTrue(any());
    }

    @Test
    @DisplayName("事务未提交前不写队列，回滚则一封都不留")
    void waitsForCommit() {
        when(outboxRepository.existsByDedupeKey(any())).thenReturn(false);
        when(outboxRepository.save(any(EmailOutbox.class))).thenAnswer(inv -> inv.getArgument(0));
        ReviewMailQueue queue = queue("admin@klearvoy.com");
        TransactionSynchronizationManager.initSynchronization();

        queue.enqueuePendingReviewAfterCommit(applicant());
        verify(outboxRepository, never()).save(any());

        TransactionSynchronizationManager.getSynchronizations()
                .forEach(TransactionSynchronization::afterCommit);
        verify(outboxRepository).save(any(EmailOutbox.class));
    }

    @Test
    @DisplayName("没有 id 的用户不入队")
    void missingId_skips() {
        ReviewMailQueue queue = queue("admin@klearvoy.com");
        User user = applicant();
        user.setId(null);

        queue.enqueuePendingReviewAfterCommit(user);

        verify(outboxRepository, never()).save(any());
    }

    private ReviewMailQueue queue(String recipients) {
        MailRuntimeConfig config = new MailRuntimeConfig(
                MailRuntimeConfig.values(false, "", "", 587, "", "", true, recipients, 5, 20),
                "", 60_000, 60_000);
        return new ReviewMailQueue(outboxRepository, userRepository, config);
    }

    private static User applicant() {
        User user = new User();
        user.setId(9L);
        user.setName("采购商");
        user.setEmail("Buyer@Example.com");
        user.setPassword("encoded-secret");
        user.setCompany("Acme");
        return user;
    }
}
