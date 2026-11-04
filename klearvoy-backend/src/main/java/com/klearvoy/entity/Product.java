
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
@Table(name = "products")
@Getter
@Setter
@ToString
@EqualsAndHashCode(onlyExplicitlyIncluded = true)
@NoArgsConstructor
@AllArgsConstructor
public class Product {

    @Id
    @EqualsAndHashCode.Include
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 乐观锁版本号（OP-49 遗留）：更新请求须回传读取时的值，不一致即 409，防并发编辑互相覆盖。 */
    @Version
    @Column(nullable = false)
    private Long version;

    /**
     * 克莱恩路型号。
     *
     * <p>V24 起，库里的活跃唯一约束不在本列，而在生成列
     * {@code active_company_code = IF(deleted_at IS NULL, company_code, NULL)}
     * （{@code uk_products_active_company_code}）。已软删除的行该列为 NULL，
     * 允许同编码历史共存；未删除行仍唯一。
     *
     * <p>{@code unique = true} 留给测试库：单测用 H2 + {@code ddl-auto=create-drop}、
     * Flyway 关闭，生不成那一列。生产库由 V24 建生成列，{@code ddl-auto=validate}
     * 不要求唯一索引的名字与注解一致。查询仍必须带 {@code deletedAt IS NULL}，
     * 否则会命中已删历史行。
     */
    @Column(name = "company_code", unique = true, nullable = false, length = 50)
    private String companyCode;

    /**
     * 尚宏堂型号（内部检索字段，可空）。与 {@link #companyCode}（克莱恩路型号，对外主键）构成
     * 双型号映射（R1）：供应商/目录对账按尚宏堂型号检索。1:1 为主，故用列而不建独立实体。
     * 来源：2026 对应表 F 列 + 壁挂 sheet，按 company_code join 补齐。
     */
    @Column(name = "sht_model", length = 50)
    private String shtModel;

    // 产品名称与描述已迁到翻译表 product_translations（V7 建表 / V8 搬迁）：
    // 一行 = 一个产品的一种语言，含 name/description/review_status。
    // 这里**不再**保留 name_cn/name_en（删掉后所有旧口径 getNameCn()/p.nameCn 都变成
    // 编译错误，由编译器替我们枚举全部改动点；保留则会形成"名称有两个来源"的静默漂移）。
    // 名称/描述由服务层按语言批量装载后注入 ProductResponse.translations。

    @Column(name = "installation_method", nullable = false, length = 50)
    private String installationMethod;

    /**
     * 遗留单值材质码。列仍在（{@code varchar(50) NOT NULL}），写入只放空串占位。
     * 已入库的 {@code V25__add_contact_version} 只给 {@code contacts} 加 version，不会删本列。
     * 删列草稿在 {@code deliverables/db-migration-V22-V25/}，未进 {@code db/migration/}，不要现在 DROP。
     */
    @Column(nullable = false, length = 50)
    private String material;

    /**
     * 结构系列（可空；2026 导入源无结构系列信息 → NULL）。与风格系列 {@link #style}、
     * 类目 {@link #category} 三者正交。**不新建"其他"占位系列**：缺失即 NULL + {@link #needsReview}，
     * 口径与 category/style 一致（见 V16 迁移放开列约束）。
     */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "series_id")
    private Series series;

    /**
     * 产品类目（可空；对应表缺类的行不阻塞导入）。与结构系列 {@link #series}、
     * 风格系列 {@link #style} **三者正交**。名称在 {@link ProductCategoryTranslation}。
     */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "category_id")
    private ProductCategory category;

    /**
     * 风格系列（可空；缺失置空 + {@link #needsReview}）。**注意与结构系列 {@link #series} 语义不同**
     * （见 {@link ProductStyle}）：series 是拉手结构分类，本字段是营销风格维度。名称在
     * {@link ProductStyleTranslation}。
     */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "style_id")
    private ProductStyle style;

    @Column(name = "subtype", length = 50)
    private String subtype;

    /**
     * **公开面唯一可见的 status 值**（`products.status`，V1 定义取值域 正常 / 测试中 / 停产）。
     *
     * <p>它是"发布态"这个语义的**唯一定义点**：公开列表、公开搜索、公开筛选一律加
     * {@code status = '正常'} 谓词；公开详情（按 id / 公司编码）在服务层用本常量做同一判断。
     * 其余取值对访客**整条记录**不可见（不是只把字段置 null）。
     * 管理端**不筛**——运营必须看得见停用/测试中的记录，否则无法把它们改回正常。
     * 新建/复制记录的默认状态也取本常量（{@code ProductService}），{@code ProductCreateRequest.status}
     * 不设默认值——默认值只留这一处。
     *
     * <p>⚠️ JPQL 里引用不到 Java 常量，故 {@code ProductRepository} 的公开查询写成字面量
     * {@code '正常'}。两边一致性由 {@code ProductStatusVisibilityGuardTest} 的源码守卫钉住
     * （改这里而忘了改那边 → 守卫红，不是公开列表静默变空）。
     */
    public static final String STATUS_PUBLISHED = "正常";

    @Column(nullable = false, length = 20)
    private String status = STATUS_PUBLISHED;

    @Column(nullable = false, length = 50)
    private String creator;

    /**
     * 导入后待人工复核（系列缺失 / 规格解析不确定 / 无图等）。loud 优于 silent：
     * 不确定即标记并进导入报告，不静默跳过。默认 false。
     */
    @Column(name = "needs_review", nullable = false)
    private Boolean needsReview = false;

    @Column(columnDefinition = "TEXT")
    private String remark;

    /**
     * 遗留封面路径。列仍在；图片事实源是 {@code product_images}。
     * 删 {@code image_path} / {@code image_paths} 的草稿未进 {@code db/migration/}
     * （文件名里的 V25 已与 {@code V25__add_contact_version} 撞号），不要现在 DROP。
     */
    @Column(name = "image_path", length = 500)
    private String imagePath;

    /** 遗留图集 JSON。与 {@link #imagePath} 一样仍在库里，删列草稿未入库。 */
    @Column(name = "image_paths", columnDefinition = "JSON")
    private String imagePaths;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    /**
     * 软删除时间（V22）。{@code null} = 未删除。
     *
     * <p><b>为什么不用 {@code @SQLDelete} / {@code @Where}</b>：{@code @Where} 是全局过滤，
     * 会让回收站（按 {@code deleted_at IS NOT NULL} 查）永远查不到已删记录；而删除、恢复、
     * 彻底清除三个动作都必须能读到已删行。过滤写在**各个查询方法**上，口径显式可见。
     *
     * <p>⚠️ 删除不是"把 status 改成停产"：停产的记录仍在列表里（管理端），软删除的记录
     * 对访客和运营**都不可见**，只能从回收站看到。两者语义不同，别合并。
     */
    @Column(name = "deleted_at")
    private LocalDateTime deletedAt;

    /** 是否已软删除。查询侧用 {@code deletedAt IS NULL}，不要用这个方法的取反写 JPQL。 */
    public boolean isDeleted() {
        return deletedAt != null;
    }

    @PrePersist
    protected void onCreate() {
        createdAt = LocalDateTime.now();
    }

    @PreUpdate
    protected void onUpdate() {
        updatedAt = LocalDateTime.now();
    }
}
