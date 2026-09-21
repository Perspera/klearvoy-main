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
 * 产品多语言内容（名称 + 描述），一行 = 一个产品的一种语言。
 *
 * <p><b>为什么只持 {@code @ManyToOne Product}、Product 侧不加集合</b>：
 * 本仓库所有列表/详情查询都挂 {@code @EntityGraph} + 分页。一旦把翻译做成 Product 上的
 * 集合关联并在分页查询里 fetch，Hibernate 会打印
 * {@code firstResult/maxResults specified with collection fetch; applying in memory}
 * 并**退化成内存分页**——产品量一大就静默出错。因此翻译由服务层按
 * {@code findByProductIdIn(本页 ids)} 批量查询后传入 {@code ProductResponse.fromEntity}，
 * 与既有的 materialMap / installMap 同一套传参风格。
 *
 * <p>唯一键 {@code (product_id, lang)}；外键 {@code ON DELETE CASCADE}（DDL），
 * 但服务层仍**显式删除**翻译行——测试用的 {@code ddl-auto=create-drop} 不生成 CASCADE，
 * 显式删除才能保证 prod/test 行为一致。
 */
@Entity
@Table(name = "product_translations",
        uniqueConstraints = @UniqueConstraint(
                name = "uk_product_translations_product_lang",
                columnNames = {"product_id", "lang"}))
@Getter
@Setter
@ToString
@EqualsAndHashCode(onlyExplicitlyIncluded = true)
@NoArgsConstructor
@AllArgsConstructor
public class ProductTranslation {

    @Id
    @EqualsAndHashCode.Include
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 所属产品。LAZY + 只取 id 不会触发额外查询（代理的标识符可直接读）。 */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "product_id", nullable = false)
    private Product product;

    /** 语言代码，仅限 {@code SupportedLangs} 的 10 个 2 字母码。 */
    @Column(nullable = false, length = 10)
    private String lang;

    /** 产品名称（该语言）。NOT NULL——"存在一行 = 该语言有名称"。 */
    @Column(nullable = false, length = 200)
    private String name;

    /** 产品描述（该语言，对外展示与 SEO）。可空——空描述是合法状态。 */
    @Column(columnDefinition = "TEXT")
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
