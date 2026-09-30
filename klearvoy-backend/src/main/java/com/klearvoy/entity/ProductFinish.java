package com.klearvoy.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import lombok.AllArgsConstructor;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import lombok.ToString;

/**
 * 产品 ↔ 表面处理/颜色 多对多关联（多值拆分后的每一条）。
 *
 * <p>源数据 113/208 行为多值（{@code 青铜色/白色/铁灰}），按 {@code / ； 、 换行} 拆分；
 * {@code +} 不拆（双色属同一种表面处理）。原词记在 {@code source_token} 供人工复核。
 *
 * <p>唯一键 {@code (product_id, finish_id)}。只持两个 {@code @ManyToOne}，Product 侧不加集合。
 */
@Entity
@Table(name = "product_finishes",
        uniqueConstraints = @UniqueConstraint(
                name = "uk_product_finishes_product_finish",
                columnNames = {"product_id", "finish_id"}))
@Getter
@Setter
@ToString
@EqualsAndHashCode(onlyExplicitlyIncluded = true)
@NoArgsConstructor
@AllArgsConstructor
public class ProductFinish {

    @Id
    @EqualsAndHashCode.Include
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 所属产品。LAZY + 只取 id 不触发额外查询。 */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "product_id", nullable = false)
    private Product product;

    /** 表面处理/颜色。 */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "finish_id", nullable = false)
    private SurfaceFinish finish;

    /** 展示顺序（源数据出现次序）。 */
    @Column(name = "sort_order", nullable = false)
    private Integer sortOrder = 0;

    /** 源数据原始词（如 {@code 罗马灰}），供人工复核，可空。 */
    @Column(name = "source_token", length = 100)
    private String sourceToken;
}
