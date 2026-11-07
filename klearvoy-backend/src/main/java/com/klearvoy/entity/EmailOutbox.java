package com.klearvoy.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import lombok.ToString;

import java.time.LocalDateTime;

/**
 * 审核邮件队列中的一封信（OP-127 / V26）。
 *
 * <p>状态只有三档：{@link #PENDING} 待投递、{@link #SENT} 已交给 SMTP、{@link #FAILED}
 * 达到重试上限。开关关闭时行停在 PENDING，不改成「已记日志」——否则事后打开 SMTP 也补不回来。
 */
@Entity
@Table(name = "email_outbox")
@Getter
@Setter
@ToString
@EqualsAndHashCode(onlyExplicitlyIncluded = true)
@NoArgsConstructor
public class EmailOutbox {

    public static final String PENDING = "PENDING";
    public static final String SENT = "SENT";
    public static final String FAILED = "FAILED";

    public static final String KIND_PENDING_REVIEW = "PENDING_REVIEW";
    public static final String KIND_ACCOUNT_ENABLED = "ACCOUNT_ENABLED";
    public static final String KIND_ACCOUNT_DISABLED = "ACCOUNT_DISABLED";

    @Id
    @EqualsAndHashCode.Include
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "dedupe_key", nullable = false, length = 64, unique = true)
    private String dedupeKey;

    @Column(nullable = false, length = 32)
    private String kind;

    @Column(nullable = false, length = 255)
    private String recipient;

    @Column(nullable = false, length = 255)
    private String subject;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String body;

    @Column(nullable = false, length = 16)
    private String status;

    @Column(nullable = false)
    private int attempts;

    @Column(name = "last_error", length = 500)
    private String lastError;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @Column(name = "sent_at")
    private LocalDateTime sentAt;

    @Column(name = "next_attempt_at", nullable = false)
    private LocalDateTime nextAttemptAt;
}
