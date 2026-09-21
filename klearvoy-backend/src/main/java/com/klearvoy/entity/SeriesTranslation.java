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
 * 系列多语言内容（名称 + 描述），一行 = 一个系列的一种语言。
 *
 * <p><b>为什么只持 {@code @ManyToOne Series}、Series 侧不加集合</b>：与 {@link ProductTranslation}
 * 同一理由——列表查询挂 {@code @EntityGraph} + 分页，父级一旦带集合关联并 fetch，Hibernate 会
 * 打印 {@code firstResult/maxResults specified with collection fetch; applying in memory} 并
 * **退化成内存分页**。翻译由服务层按 {@code findBySeriesIdIn(本页 ids)} 批量查询后注入响应。
 *
 * <p>唯一键 {@code (series_id, lang)} 在 {@link Table#uniqueConstraints} 上显式声明：
 * 生产库由 V7 的 DDL 建立该唯一键，而测试用 {@code ddl-auto=create-drop} **不会**照 DDL 生成，
 * 只有在实体上声明才能让"唯一性"这条约束在测试库也生效（否则该约束只在生产生效、测试测不到，
 * 正是本仓库一贯在防的 prod/test 行为分叉）。
 *
 * <p>外键 {@code ON DELETE CASCADE}（DDL），但服务层仍**显式删除**翻译行——测试用的
 * {@code ddl-auto=create-drop} 不生成 CASCADE，显式删除才能保证 prod/test 行为一致。
 */
@Entity
@Table(name = "series_translations",
        uniqueConstraints = @UniqueConstraint(
                name = "uk_series_translations_series_lang",
                columnNames = {"series_id", "lang"}))
@Getter
@Setter
@ToString
@EqualsAndHashCode(onlyExplicitlyIncluded = true)
@NoArgsConstructor
@AllArgsConstructor
public class SeriesTranslation {

    @Id
    @EqualsAndHashCode.Include
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 所属系列。LAZY + 只取 id 不会触发额外查询（代理的标识符可直接读）。 */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "series_id", nullable = false)
    private Series series;

    /** 语言代码，仅限 {@code SupportedLangs} 的 10 个 2 字母码。 */
    @Column(nullable = false, length = 10)
    private String lang;

    /** 系列名称（该语言）。NOT NULL——"存在一行 = 该语言有名称"。 */
    @Column(nullable = false, length = 100)
    private String name;

    /** 系列描述（该语言，对外展示与 SEO）。可空——空描述是合法状态。 */
    @Column(length = 500)
    private String description;

    /**
     * 校对状态。默认 {@link ReviewStatus#DRAFT}——"未显式声明"即不可见，是最安全的默认。
     * 用 {@link ReviewStatus.JpaConverter} 落库成小写字符串，与 DDL 默认值/迁移数据一致。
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
