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
 * 表面处理 / 颜色字典（与颜色合并为同一维度）。
 *
 * <p>源数据里 113/208 行是多值（如 {@code 青铜色/白色/铁灰}），故产品侧走多对多
 * （{@link ProductFinish}），本表是语言无关的 {@code code} 字典，名称在
 * {@link SurfaceFinishTranslation}。{@code +} 不拆（双色属同一种表面处理），
 * 分隔用 {@code / ； 、 换行}（拆分规则见导入脚本 normalize）。
 */
@Entity
@Table(name = "surface_finishes")
@Getter
@Setter
@ToString
@EqualsAndHashCode(onlyExplicitlyIncluded = true)
@NoArgsConstructor
@AllArgsConstructor
public class SurfaceFinish implements TaxonomyDictEntity {

    @Id
    @EqualsAndHashCode.Include
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 乐观锁版本号：更新请求须回传读取时的值，不一致即 409。 */
    @Version
    @Column(nullable = false)
    private Long version;

    /** 表面处理/颜色代码（MATTE_BLACK/GOLD/BRUSHED_BRONZE…），语言无关的唯一业务键。 */
    @Column(unique = true, nullable = false, length = 50)
    private String code;

    /** 展示顺序（越小越前）。 */
    @Column(name = "sort_order", nullable = false)
    private Integer sortOrder = 0;
}
