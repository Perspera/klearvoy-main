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
 * 案例多语言内容（标题 + 描述），一行 = 一个案例的一种语言。
 *
 * <p><b>为什么只持 {@code @ManyToOne CaseEntity}、CaseEntity 侧不加集合</b>：与
 * {@link ProductTranslation} / {@link SeriesTranslation} / {@link NewsTranslation} 同一理由
 * （@EntityGraph + 分页退化成内存分页）。翻译由服务层按 {@code findByCaseIdIn(本页 ids)} 批量装载。
 *
 * <p>唯一键 {@code (case_id, lang)} 在实体上显式声明，理由同 {@link NewsTranslation}
 * （测试库 ddl-auto 不照 DDL 生成唯一键）。
 *
 * <p>case 有 2 个可译字段（title / description），与 news 的 3 个不同，故各自独立定义。
 */
@Entity
@Table(name = "case_translations",
        uniqueConstraints = @UniqueConstraint(
                name = "uk_case_translations_case_lang",
                columnNames = {"case_id", "lang"}))
@Getter
@Setter
@ToString
@EqualsAndHashCode(onlyExplicitlyIncluded = true)
@NoArgsConstructor
@AllArgsConstructor
public class CaseTranslation {

    @Id
    @EqualsAndHashCode.Include
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 所属案例。LAZY + 只取 id 不会触发额外查询。 */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "case_id", nullable = false)
    private CaseEntity caseEntity;

    /** 语言代码，仅限 {@code SupportedLangs} 的 10 个 2 字母码。 */
    @Column(nullable = false, length = 10)
    private String lang;

    /** 标题（该语言）。NOT NULL——"存在一行 = 该语言有标题"。 */
    @Column(nullable = false, length = 200)
    private String title;

    /** 描述（该语言）。可空。 */
    @Column(columnDefinition = "TEXT")
    private String description;

    /**
     * 校对状态。默认 {@link ReviewStatus#DRAFT}；用 {@link ReviewStatus.JpaConverter} 落库成
     * 小写字符串，与 DDL 默认值/迁移数据一致。
     */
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
