package com.klearvoy.entity;

import jakarta.persistence.Column;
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
import jakarta.persistence.Version;
import lombok.AllArgsConstructor;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import lombok.ToString;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * 产品变体 / SKU 层（SPU = {@link Product}，SKU = 本表）。
 *
 * <p><b>维度边界</b>：SKU 维度 = 规格/尺寸 × 安装方式；材质/表面处理**不下沉**到 SKU，
 * 保持 SPU 级多对多（{@link ProductMaterial} / {@link ProductFinish}）——源数据没有
 * "哪些规格×颜色是有效组合"的信息，强行笛卡尔展开等于造数据。
 *
 * <p>每个产品至少 1 个变体：无规格分化时 = 1 个 {@code isDefault=true} 的默认变体。
 * 规格解析不确定（如带括注）时原样记 {@code sizeText} 并置 {@code needsReview=true}（loud）。
 *
 * <p>唯一键 {@code (product_id, size_text)}；只持 {@code @ManyToOne Product}，父级侧不加集合。
 */
@Entity
@Table(name = "product_variants",
        uniqueConstraints = @UniqueConstraint(
                name = "uk_product_variants_product_size",
                columnNames = {"product_id", "size_text"}))
@Getter
@Setter
@ToString
@EqualsAndHashCode(onlyExplicitlyIncluded = true)
@NoArgsConstructor
@AllArgsConstructor
public class ProductVariant {

    @Id
    @EqualsAndHashCode.Include
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 乐观锁版本号：更新请求须回传读取时的值，不一致即 409。 */
    @Version
    @Column(nullable = false)
    private Long version;

    /** 所属产品（SPU）。LAZY + 只取 id 不触发额外查询。 */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "product_id", nullable = false)
    private Product product;

    /** SKU 编码。源数据无 → 可空，待业务确认生成规则（OQ6）。 */
    @Column(name = "variant_code", length = 80)
    private String variantCode;

    /** 规格原文（如 {@code 2.4M} / {@code 199*52*13MM}）。可空。 */
    @Column(name = "size_text", length = 200)
    private String sizeText;

    /** 长度(mm，解析值)。可空。 */
    @Column(name = "length_mm", precision = 10, scale = 2)
    private BigDecimal lengthMm;

    /** 宽度(mm，解析值)。可空。 */
    @Column(name = "width_mm", precision = 10, scale = 2)
    private BigDecimal widthMm;

    /** 高度(mm，解析值)。可空。 */
    @Column(name = "height_mm", precision = 10, scale = 2)
    private BigDecimal heightMm;

    /** 厚度(mm，解析值)。可空。 */
    @Column(name = "thickness_mm", precision = 10, scale = 2)
    private BigDecimal thicknessMm;

    /** 安装方式代码（变体维度之一）。可空。 */
    @Column(name = "install_method_code", length = 50)
    private String installMethodCode;

    /** 是否默认变体（无规格分化时的唯一变体）。 */
    @Column(name = "is_default", nullable = false)
    private Boolean isDefault = false;

    /** 规格解析不确定/需人工复核。 */
    @Column(name = "needs_review", nullable = false)
    private Boolean needsReview = false;

    /** 展示顺序（源数据出现次序）。 */
    @Column(name = "sort_order", nullable = false)
    private Integer sortOrder = 0;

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
