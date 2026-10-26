package com.klearvoy.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import lombok.AllArgsConstructor;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import lombok.ToString;

/**
 * 产品类目字典（8 类：拉手/功能五金/衣柜收纳/衣钩/收纳五金/LED照明五金/客厅收纳/厨房收纳）。
 *
 * <p><b>为什么是独立字典表而不是产品上的自由文本</b>：类目是前端一级筛选维度（US1），
 * 自由文本无法稳定筛选、无法多语言；8 个固定值 + 多语言 → 字典表 + 译文表（与 V7 翻译表同范式）。
 *
 * <p>名称在 {@link ProductCategoryTranslation}（一行 = 一种语言），本表只持
 * {@code code}（语言无关的业务键）与展示顺序。产品通过 {@code products.category_id}
 * （可空 FK，见 V14）关联本表。
 */
@Entity
@Table(name = "product_categories")
@Getter
@Setter
@ToString
@EqualsAndHashCode(onlyExplicitlyIncluded = true)
@NoArgsConstructor
@AllArgsConstructor
public class ProductCategory implements TaxonomyDictEntity {

    @Id
    @EqualsAndHashCode.Include
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 乐观锁版本号：更新请求须回传读取时的值，不一致即 409（与 series/materials 同口径）。 */
    @Version
    @Column(nullable = false)
    private Long version;

    /** 类目代码（HANDLE/FUNCTIONAL/CLOSET_STORAGE/…），语言无关的唯一业务键。 */
    @Column(unique = true, nullable = false, length = 50)
    private String code;

    /** 展示顺序（越小越前）。 */
    @Column(name = "sort_order", nullable = false)
    private Integer sortOrder = 0;
}
