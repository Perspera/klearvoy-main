package com.klearvoy.entity;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.Setter;
import lombok.ToString;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Entity
@Table(name = "operation_logs")
@Getter
@Setter
@ToString
@EqualsAndHashCode(onlyExplicitlyIncluded = true)
@NoArgsConstructor
@AllArgsConstructor
public class OperationLog {

    @Id
    @EqualsAndHashCode.Include
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "operator_id")
    private Long operatorId;

    @Column(name = "operator_name", length = 100)
    private String operatorName;

    @Column(nullable = false, length = 20)
    private String action; // CREATE, UPDATE, DELETE, LOGIN, EXPORT

    @Column(name = "target_type", nullable = false, length = 30)
    private String targetType; // PRODUCT, CONTACT, USER, SERIES, MATERIAL, INSTALL_METHOD, FILE, SETTING, CASE, NEWS

    @Column(name = "target_id")
    private Long targetId;

    @Column(name = "target_name", length = 500)
    private String targetName;

    @Column(columnDefinition = "TEXT")
    private String detail; // 中文描述

    @Column(length = 50)
    private String ip;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @PrePersist
    protected void onCreate() {
        this.createdAt = LocalDateTime.now();
    }
}
