package com.klearvoy.service.mail;

import com.klearvoy.entity.EmailOutbox;
import com.klearvoy.repository.EmailOutboxRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDateTime;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class EmailOutboxDispatcherTest {

    @Mock
    private EmailOutboxRepository repository;
    @Mock
    private SmtpMailNotifier notifier;

    @Test
    @DisplayName("开关关闭时不投递，待发信保持原样")
    void disabled_leavesRowsPending() {
        when(repository.countByStatus(EmailOutbox.PENDING)).thenReturn(2L);
        dispatcher(false).dispatch(LocalDateTime.now());

        verify(repository, never()).findDue(any(), any(), any());
        verify(notifier, never()).send(any(), any(), any());
    }

    @Test
    @DisplayName("开关关闭且队列为空时连警告计数都不必再往下走")
    void disabled_emptyQueue_doesNotSend() {
        when(repository.countByStatus(EmailOutbox.PENDING)).thenReturn(0L);
        dispatcher(false).dispatch(LocalDateTime.now());
        verify(notifier, never()).send(any(), any(), any());
    }

    @Test
    @DisplayName("投递成功后标 SENT，失败则留下次重试，到上限标 FAILED")
    void send_successThenRetryThenGiveUp() {
        LocalDateTime now = LocalDateTime.of(2026, 11, 7, 8, 0);
        EmailOutbox row = due(now);
        when(repository.findDue(eq(EmailOutbox.PENDING), eq(now), any())).thenReturn(List.of(row));
        when(repository.save(any(EmailOutbox.class))).thenAnswer(inv -> inv.getArgument(0));

        dispatcher(true).dispatch(now);

        assertEquals(EmailOutbox.SENT, row.getStatus());
        assertEquals(1, row.getAttempts());
        assertNotNull(row.getSentAt());
        verify(notifier).send("buyer@example.com", "subject", "body");

        EmailOutbox retry = due(now);
        doThrow(new IllegalStateException("smtp down")).when(notifier).send(any(), any(), any());
        when(repository.findDue(eq(EmailOutbox.PENDING), eq(now), any())).thenReturn(List.of(retry));
        dispatcher(true).dispatch(now);
        assertEquals(EmailOutbox.PENDING, retry.getStatus());
        assertEquals(1, retry.getAttempts());
        assertEquals("smtp down", retry.getLastError());
        assertTrue(retry.getNextAttemptAt().isAfter(now));

        EmailOutbox exhausted = due(now);
        exhausted.setAttempts(4);
        when(repository.findDue(eq(EmailOutbox.PENDING), eq(now), any())).thenReturn(List.of(exhausted));
        dispatcher(true).dispatch(now);
        assertEquals(EmailOutbox.FAILED, exhausted.getStatus());
        assertEquals(5, exhausted.getAttempts());
        assertNull(exhausted.getSentAt());
    }

    @Test
    @DisplayName("后台把开关打开后，下一轮就投递，不用新建调度器")
    void followsRuntimeEnabledFlag() {
        LocalDateTime now = LocalDateTime.of(2026, 11, 7, 9, 0);
        MailRuntimeConfig config = config(false);
        when(repository.countByStatus(EmailOutbox.PENDING)).thenReturn(1L);
        EmailOutboxDispatcher dispatcher = new EmailOutboxDispatcher(repository, notifier, config);
        dispatcher.dispatch(now);
        verify(notifier, never()).send(any(), any(), any());

        config.replace(MailRuntimeConfig.values(true, "noreply@klearvoy.com", "smtp.example.com",
                587, "", "", true, "", 5, 20));
        EmailOutbox row = due(now);
        when(repository.findDue(eq(EmailOutbox.PENDING), eq(now), any())).thenReturn(List.of(row));
        when(repository.save(any(EmailOutbox.class))).thenAnswer(inv -> inv.getArgument(0));
        dispatcher.dispatch(now);
        assertEquals(EmailOutbox.SENT, row.getStatus());
        verify(notifier).send("buyer@example.com", "subject", "body");
    }

    private EmailOutboxDispatcher dispatcher(boolean enabled) {
        return new EmailOutboxDispatcher(repository, notifier, config(enabled));
    }

    private static MailRuntimeConfig config(boolean enabled) {
        return new MailRuntimeConfig(
                MailRuntimeConfig.values(enabled, "noreply@klearvoy.com", "smtp.example.com",
                        587, "", "", true, "", 5, 20),
                "", 60_000, 60_000);
    }

    private static EmailOutbox due(LocalDateTime now) {
        EmailOutbox row = new EmailOutbox();
        row.setId(7L);
        row.setStatus(EmailOutbox.PENDING);
        row.setAttempts(0);
        row.setRecipient("buyer@example.com");
        row.setSubject("subject");
        row.setBody("body");
        row.setNextAttemptAt(now.minusMinutes(1));
        return row;
    }
}
