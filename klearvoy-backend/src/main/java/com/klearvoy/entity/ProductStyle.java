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
 * 产品风格系列字典（8 个：现代简约/轻奢高端/工业风/北欧自然/古典复古/儿童趣味/功能特殊/工程定制）。
 *
 * <p><b>与现有 {@link Series} 的区别（务必不要混）</b>：现有 {@code series} 是
 * <b>结构系列</b>（拉手结构分类：1条形/2条形/Gola C型/旋钮/嵌入式/隐藏式），只对拉手有意义；
 * 本表是 <b>风格系列</b>（营销风格维度）。二者语义正交——混入同表会让前端「系列」筛选同时
 * 出现「1条形」与「现代简约」。故本表独立，产品通过 {@code products.style_id}（可空 FK）关联。
 *
 * <p>名称与 4 个营销属性（风格关键词/目标客户/价格定位/设计特征）在
 * {@link ProductStyleTranslation}（一行 = 一种语言）。
 */
@Entity
@Table(name = "product_styles")
@Getter
@Setter
@ToString
@EqualsAndHashCode(onlyExplicitlyIncluded = true)
@NoArgsConstructor
@AllArgsConstructor
public class ProductStyle implements TaxonomyDictEntity {

    @Id
    @EqualsAndHashCode.Include
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 乐观锁版本号：更新请求须回传读取时的值，不一致即 409。 */
    @Version
    @Column(nullable = false)
    private Long version;

    /** 风格代码（MODERN_MINIMAL/LIGHT_LUXURY/INDUSTRIAL/…），语言无关的唯一业务键。 */
    @Column(unique = true, nullable = false, length = 50)
    private String code;

    /** 展示顺序（越小越前）。 */
    @Column(name = "sort_order", nullable = false)
    private Integer sortOrder = 0;
}
