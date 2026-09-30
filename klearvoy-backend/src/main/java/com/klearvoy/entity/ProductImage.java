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
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import lombok.ToString;

import java.time.LocalDateTime;

/**
 * 产品图片（复活的历史死表 {@code product_images}）。
 *
 * <p><b>为什么复活它</b>：2026 数据表的 208 张图是 xlsx 里的**浮动对象**（非单元格值），
 * 抽取后需落库；旧的 {@code products.image_path} / {@code image_paths}(JSON) 无法排序、
 * 无 alt、无封面/变体归属。该表在 {@code bb35dd4} 随 Product 多图改造被删除，本次重新启用并加列。
 *
 * <p><b>图片归属</b>：本轮为 SPU 级（{@code variant_id} 留空），已预留 {@code variant_id}
 * 供未来挂变体（OQ3）。{@code source_row} 记源 Excel 行号，供人工抽样校验图文一致。
 *
 * <p>⚠️ 该表**没有 version 列**（历史遗留结构），故本实体不带 {@code @Version}；
 * 也**没有 updated_at**（只有 created_at），与 DDL 严格一致（ddl-auto=validate 硬约束）。
 */
@Entity
@Table(name = "product_images")
@Getter
@Setter
@ToString
@EqualsAndHashCode(onlyExplicitlyIncluded = true)
@NoArgsConstructor
@AllArgsConstructor
public class ProductImage {

    @Id
    @EqualsAndHashCode.Include
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 所属产品。LAZY + 只取 id 不触发额外查询。 */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "product_id", nullable = false)
    private Product product;

    /** 关联变体（可空；空 = SPU 级图）。本轮一律为空，列已预留。 */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "variant_id")
    private ProductVariant variant;

    /** 图片路径（OSS URL）。NOT NULL。 */
    @Column(name = "image_path", nullable = false, length = 500)
    private String imagePath;

    /** 图片替代文本（SEO/无障碍，可空）。 */
    @Column(name = "alt_text", length = 200)
    private String altText;

    /** 展示顺序。可空（历史列，DDL 允许 NULL）。 */
    @Column(name = "sort_order")
    private Integer sortOrder;

    /** 是否封面图。 */
    @Column(name = "is_cover", nullable = false)
    private Boolean isCover = false;

    /** 源 Excel 行号（导入溯源，便于人工抽样校验）。可空。 */
    @Column(name = "source_row")
    private Integer sourceRow;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @PrePersist
    protected void onCreate() {
        createdAt = LocalDateTime.now();
    }
}
