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
@Table(name = "news_articles")
@Getter
@Setter
@ToString
@EqualsAndHashCode(onlyExplicitlyIncluded = true)
@NoArgsConstructor
@AllArgsConstructor
public class NewsEntity {

    @Id
    @EqualsAndHashCode.Include
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 乐观锁版本号（OP-49 遗留）：更新请求须回传读取时的值，不一致即 409，防并发编辑互相覆盖。 */
    @Version
    @Column(nullable = false)
    private Long version;

    // 标题 / 摘要 / 正文（中英各一套）已迁到翻译表 news_translations（V7 建表 / V10 搬迁）：
    // 一行 = 一条新闻的一种语言，含 title/summary/content/review_status。
    // 这里**不再**保留 title/title_en/summary/summary_en/content/content_en（删掉后所有旧口径
    // getTitle()/getContentEn() 等变成编译错误，由编译器替我们枚举全部改动点；保留则会形成
    // "可译内容有两个来源"的静默漂移）。

    @Column(nullable = false, length = 50)
    private String category; // product, exhibition, company, industry

    @Column(length = 500)
    private String image;

    @Column(nullable = false, length = 20)
    private String status = "PUBLISHED"; // PUBLISHED, DRAFT

    @Column(nullable = false)
    private Boolean featured = false;

    @Column(name = "sort_order", nullable = false)
    private Integer sortOrder = 0;

    @Column(name = "published_at")
    private LocalDateTime publishedAt;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    /** 软删除时间（V22）。{@code null} = 未删除。语义与 {@link Product#getDeletedAt()} 一致。 */
    @Column(name = "deleted_at")
    private LocalDateTime deletedAt;

    @PrePersist
    protected void onCreate() {
        createdAt = LocalDateTime.now();
        updatedAt = LocalDateTime.now();
    }

    @PreUpdate
    protected void onUpdate() {
        updatedAt = LocalDateTime.now();
    }
}
