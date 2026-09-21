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
 * 新闻多语言内容（标题 + 摘要 + 正文），一行 = 一条新闻的一种语言。
 *
 * <p><b>为什么只持 {@code @ManyToOne NewsEntity}、NewsEntity 侧不加集合</b>：与
 * {@link ProductTranslation} / {@link SeriesTranslation} 同一理由——本仓库列表查询挂
 * {@code @EntityGraph} + 分页，父级一旦带集合关联并 fetch，Hibernate 会退化成**内存分页**。
 * 翻译由服务层按 {@code findByNewsIdIn(本页 ids)} 批量查询后注入响应。
 *
 * <p>唯一键 {@code (news_id, lang)} 在 {@link Table#uniqueConstraints} 上显式声明：生产库由 V7 的
 * DDL 建立，而测试用 {@code ddl-auto=create-drop} 不会照 DDL 生成，只有实体上声明才能让唯一性在
 * 测试库也生效（prod/test 行为一致）。外键 {@code ON DELETE CASCADE}（DDL），但服务层仍**显式删除**
 * 翻译行——测试用 ddl-auto 不生成 CASCADE。
 *
 * <p><b>news 有 3 个可译字段（title / summary / content）</b>，字段集与产品（name/description）、
 * 系列不同，故各自独立定义，不塞进通用 value 列（否决 EAV 的理由见设计文档 §3.1）。
 */
@Entity
@Table(name = "news_translations",
        uniqueConstraints = @UniqueConstraint(
                name = "uk_news_translations_news_lang",
                columnNames = {"news_id", "lang"}))
@Getter
@Setter
@ToString
@EqualsAndHashCode(onlyExplicitlyIncluded = true)
@NoArgsConstructor
@AllArgsConstructor
public class NewsTranslation {

    @Id
    @EqualsAndHashCode.Include
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 所属新闻。LAZY + 只取 id 不会触发额外查询（代理的标识符可直接读）。 */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "news_id", nullable = false)
    private NewsEntity news;

    /** 语言代码，仅限 {@code SupportedLangs} 的 10 个 2 字母码。 */
    @Column(nullable = false, length = 10)
    private String lang;

    /** 标题（该语言）。NOT NULL——"存在一行 = 该语言有标题"。 */
    @Column(nullable = false, length = 200)
    private String title;

    /** 摘要（该语言）。可空——空摘要表示"没有摘要"，前端不渲染摘要段。 */
    @Column(columnDefinition = "TEXT")
    private String summary;

    /** 正文（该语言）。可空。 */
    @Column(columnDefinition = "TEXT")
    private String content;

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
