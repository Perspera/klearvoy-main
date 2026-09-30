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
 * 风格系列多语言内容（名称 + 4 个营销属性），一行 = 一个风格的一种语言。
 *
 * <p>4 个属性（风格关键词/目标客户/价格定位/设计特征）来自 2026 对应表右侧 L–P 列，
 * 多语言、可空——源数据只提供中文，英文留空待运营补。
 *
 * <p>与 {@link ProductTranslation} 同一范式：只持 {@code @ManyToOne ProductStyle}、
 * 父级侧不加集合；唯一键 {@code (style_id, lang)}；公开读只回 {@code reviewed}。
 */
@Entity
@Table(name = "product_styles_translations",
        uniqueConstraints = @UniqueConstraint(
                name = "uk_product_styles_translations_style_lang",
                columnNames = {"style_id", "lang"}))
@Getter
@Setter
@ToString
@EqualsAndHashCode(onlyExplicitlyIncluded = true)
@NoArgsConstructor
@AllArgsConstructor
public class ProductStyleTranslation {

    @Id
    @EqualsAndHashCode.Include
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 所属风格系列。LAZY + 只取 id 不触发额外查询。 */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "style_id", nullable = false)
    private ProductStyle style;

    /** 语言代码，仅限 {@code SupportedLangs} 的 10 个 2 字母码。 */
    @Column(nullable = false, length = 10)
    private String lang;

    /** 风格系列名称（该语言）。NOT NULL——存在一行即该语言有名称。 */
    @Column(nullable = false, length = 100)
    private String name;

    /** 风格描述（该语言）。可空。 */
    @Column(length = 500)
    private String description;

    /** 风格关键词（该语言）。可空。 */
    @Column(name = "style_keywords", length = 255)
    private String styleKeywords;

    /** 目标客户（该语言）。可空。 */
    @Column(name = "target_customers", length = 255)
    private String targetCustomers;

    /** 价格定位（该语言）。可空。 */
    @Column(name = "price_positioning", length = 100)
    private String pricePositioning;

    /** 设计特征（该语言）。可空。 */
    @Column(name = "design_features", length = 500)
    private String designFeatures;

    /** 校对状态。默认 draft——"未显式声明"即不可见。 */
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
