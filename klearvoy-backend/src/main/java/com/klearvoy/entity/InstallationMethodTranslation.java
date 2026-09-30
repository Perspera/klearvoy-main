package com.klearvoy.entity;

import com.klearvoy.common.ReviewStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import lombok.AllArgsConstructor;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import lombok.ToString;

import java.time.LocalDateTime;

/**
 * 安装方式多语言内容（名称），一行 = 一种安装方式的一种语言。
 *
 * <p>{@code installation_methods} 原表只有单列中文 {@code name}（V1 基线），
 * 故补本翻译表（R8）。父表 {@link InstallationMethod} 的 {@code name} 保留（兼容）。
 *
 * <p>与 {@link ProductTranslation} 同一范式：唯一键 {@code (installation_method_id, lang)}；
 * 公开读只回 {@code reviewed}。
 */
@Entity
@Table(name = "installation_method_translations",
        uniqueConstraints = @UniqueConstraint(
                name = "uk_installation_method_translations_method_lang",
                columnNames = {"installation_method_id", "lang"}))
@Getter
@Setter
@ToString
@EqualsAndHashCode(onlyExplicitlyIncluded = true)
@NoArgsConstructor
@AllArgsConstructor
public class InstallationMethodTranslation {

    @Id
    @EqualsAndHashCode.Include
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 所属安装方式。LAZY + 只取 id 不触发额外查询。 */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "installation_method_id", nullable = false)
    private InstallationMethod method;

    /** 语言代码，仅限 {@code SupportedLangs} 的 10 个 2 字母码。 */
    @Column(nullable = false, length = 10)
    private String lang;

    /** 安装方式名称（该语言）。NOT NULL。 */
    @Column(nullable = false, length = 100)
    private String name;

    /** 校对状态。默认 draft。 */
    @Convert(converter = ReviewStatus.JpaConverter.class)
    @Column(name = "review_status", nullable = false, length = 20)
    private ReviewStatus reviewStatus = ReviewStatus.DRAFT;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    @PrePersist
    protected void onCreate() {
        createdAt = LocalDateTime.now();
    }

    @PreUpdate
    protected void onUpdate() {
        updatedAt = LocalDateTime.now();
    }
}
