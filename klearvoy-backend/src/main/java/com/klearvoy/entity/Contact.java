package com.klearvoy.entity;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.Setter;
import lombok.ToString;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;

@Entity
@Table(name = "contacts")
@Getter
@Setter
@ToString
@EqualsAndHashCode(onlyExplicitlyIncluded = true)
@NoArgsConstructor
@AllArgsConstructor
public class Contact {

    @Id
    @EqualsAndHashCode.Include
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /**
     * 乐观锁版本号（V25）。V6 当初把 contacts 归为"单字段状态流转"而未加版本列，
     * 但状态流转仍是"读-改-写"：两个管理员同时处理同一条留言时，后提交者会覆盖前者的
     * 回复/状态且都显示成功。加版本列后并发写由 Hibernate 在 flush 时报
     * {@code ObjectOptimisticLockingFailureException}，由 GlobalExceptionHandler 映射 409。
     *
     * <p>⚠️ 存量行由迁移脚本显式置 0（{@code @Version} 为包装类型，NULL 会被 Hibernate
     * 当成"未持久化"）。
     */
    @Version
    @Column(nullable = false)
    private Long version;

    /**
     * 回复人用户 ID（V22）。此前只有 {@code admin_reply} 一个 text 列，回答不了
     * "谁在什么时候回的"——换人接手时没有交接依据，也无法追责。
     *
     * <p>不加外键：用户被删除后历史回复仍应可读，级联删除会抹掉审计线索。
     */
    @Column(name = "replied_by")
    private Long repliedBy;

    /** 回复时间（V22）。与 {@link #repliedBy} 同时写入。 */
    @Column(name = "replied_at")
    private LocalDateTime repliedAt;

    @Column(nullable = false, length = 100)
    private String name;

    @Column(nullable = false, length = 255)
    private String email;

    @Column(length = 50)
    private String phone;

    @Column(length = 255)
    private String company;

    @Column(length = 500)
    private String subject;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String message;

    @Column(length = 20)
    private String status = "PENDING";

    @Column(columnDefinition = "TEXT")
    private String adminReply;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
