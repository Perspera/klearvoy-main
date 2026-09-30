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
 * 产品 ↔ 材质 多对多关联（复合材质按 {@code +} 拆分后的每一条）。
 *
 * <p>源数据复合材质（{@code 铝合金+钢}、{@code 锌合金+钢+塑料}）若不拆，按材质筛选会漏
 * （筛"锌合金"命中不到含锌合金的复合产品）。不同源词各建独立 code、不静默合并，
 * 原词记在 {@code source_token} 供人工复核。
 *
 * <p>唯一键 {@code (product_id, material_id)}——同一产品不会重复挂同一材质。
 * 只持两个 {@code @ManyToOne}，Product 侧不加集合（列表/详情由服务层按 id 批量装载，避免 N+1）。
 */
@Entity
@Table(name = "product_materials",
        uniqueConstraints = @UniqueConstraint(
                name = "uk_product_materials_product_material",
                columnNames = {"product_id", "material_id"}))
@Getter
@Setter
@ToString
@EqualsAndHashCode(onlyExplicitlyIncluded = true)
@NoArgsConstructor
@AllArgsConstructor
public class ProductMaterial {

    @Id
    @EqualsAndHashCode.Include
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 所属产品。LAZY + 只取 id 不触发额外查询。 */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "product_id", nullable = false)
    private Product product;

    /** 材质。 */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "material_id", nullable = false)
    private Material material;

    /** 展示顺序（源数据出现次序）。 */
    @Column(name = "sort_order", nullable = false)
    private Integer sortOrder = 0;

    /** 源数据原始词（如 {@code 压铸实心铝合金}），供人工复核，可空。 */
    @Column(name = "source_token", length = 100)
    private String sourceToken;
}
