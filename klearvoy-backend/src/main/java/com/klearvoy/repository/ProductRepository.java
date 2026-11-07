package com.klearvoy.repository;

import com.klearvoy.entity.Product;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

/**
 * OP-49：列表/详情/导出路径的 fromEntity 都会访问 LAZY 的 product.series——
 * 此前靠 OSIV 逐条触发 series 查询（每页 N+1；CSV 导出全表 N+1）。
 * 相关查询统一加 @EntityGraph 联表取回 series，显式消除 N+1。
 *
 * <p>V14 起 products 又多了两个可空 LAZY 关联 {@code category}（类目）与 {@code style}
 * （风格系列），服务层组装响应时会以同样方式访问它们，故一并纳入 @EntityGraph——
 * 否则详情/列表会为每个产品各触发一次类目/风格查询（新的 N+1）。二者都是 ManyToOne
 * （至多一行），不会造成集合 fetch 的内存分页问题。
 */
@Repository
public interface ProductRepository extends JpaRepository<Product, Long> {

    @Override
    @EntityGraph(attributePaths = {"series", "category", "style"})
    Optional<Product> findById(Long id);

    @Override
    @EntityGraph(attributePaths = {"series", "category", "style"})
    List<Product> findAll();

    /** **管理端全量口径**（不筛 status）：产品列表默认口径。公开面请用 {@link #findPublished}。 */
    @Override
    @EntityGraph(attributePaths = {"series", "category", "style"})
    Page<Product> findAll(Pageable pageable);

    /**
     * 按公司编码查未删除的产品。
     *
     * <p>⚠️ <b>V24 之后必须保留 {@code deletedAt IS NULL}</b>：活跃唯一约束在生成列
     * {@code active_company_code} 上，不是 {@code UNIQUE(company_code, deleted_at)}
     * （复合唯一键在 {@code deleted_at IS NULL} 时不防重复，已弃用）。
     * 同一编码可以同时存在「1 条未删 + N 条已删」。去掉这个谓词，返回 {@code Optional}
     * 的方法会抛 {@code NonUniqueResultException}。
     */
    @EntityGraph(attributePaths = {"series", "category", "style"})
    @Query("SELECT p FROM Product p WHERE p.companyCode = :companyCode AND p.deletedAt IS NULL")
    Optional<Product> findByCompanyCode(@Param("companyCode") String companyCode);

    /** 编码是否已被**未删除**的产品占用。软删除的记录不占编码，允许重建同编码产品。 */
    @Query("SELECT COUNT(p) > 0 FROM Product p"
            + " WHERE p.companyCode = :companyCode AND p.deletedAt IS NULL")
    boolean existsByCompanyCode(@Param("companyCode") String companyCode);

    /**
     * 取所有以 {@code prefix} 开头的**未删除**产品编码，供复制产品时一次性本地挑号。
     *
     * <p>过滤条件必须与 {@link #existsByCompanyCode} 一致（{@code deletedAt IS NULL}）：
     * 软删除记录不占编码，若把它们也算作已占用，复制件会白白跳过可用编码。
     *
     * <p>调用方负责用 {@code LikePattern.escape} 转义用户来源的前缀；{@code ESCAPE '!'} 与
     * 仓库其它 LIKE 查询同一口径（见 {@code LikePattern}）。
     */
    @Query("SELECT p.companyCode FROM Product p"
            + " WHERE p.deletedAt IS NULL AND p.companyCode LIKE CONCAT(:prefix, '%') ESCAPE '!'")
    List<String> findActiveCompanyCodesStartingWith(@Param("prefix") String prefix);

    /**
     * **公开列表全量**（R-02）：只含发布态记录（{@code status = '正常'}）。
     *
     * <p><b>为什么是记录级谓词而不是字段级遮蔽</b>：`/api/products` 曾在 DTO 层把 {@code status}
     * 置 null（NON_NULL → 不出现在 JSON），而查询侧**没有任何 status 谓词**——于是运营点"下架"
     * 只是让字段消失，产品**仍在公开列表里卖**。字段遮蔽是对内的纵深防御，不能当可见性本身。
     *
     * <p>与之配对的是继承来的 {@link JpaRepository#findAll(Pageable)}（管理端全量口径，
     * 不筛 status）：运营要能把停用/测试中的记录改回正常，就必须先看得见它们。
     *
     * <p>⚠️ 字面量 {@code '正常'} 必须与 {@link Product#STATUS_PUBLISHED} 一致（关系由
     * {@code ProductStatusVisibilityGuardTest} 钉住；端到端可见性由
     * {@code ProductVisibilityIntegrationTest} 钉住——两者分工：前者防"常量改名后谓词没跟上"，
     * 后者防"谓词在某个入口上漏了"）。
     *
     * <p>为什么零迁移：{@code products.status} 自 V1 起就是 {@code NOT NULL DEFAULT '正常'}
     * （V16 导入的 209 行也显式写 '正常'），故不存在"NULL 记录被谓词整批滤掉"的风险，
     * 不需要 {@code status IS NULL OR ...} 那种兼容写法。
     */
    @EntityGraph(attributePaths = {"series", "category", "style"})
    @Query("SELECT p FROM Product p WHERE p.status = '正常' AND p.deletedAt IS NULL")
    Page<Product> findPublished(Pageable pageable);

    /**
     * **管理端主列表**（不筛 status，但**排除已软删除**）：与回收站分离。
     *
     * <p>为什么不直接给 {@code findAll(Pageable)} 加过滤：那是 {@link JpaRepository} 的契约方法，
     * 覆盖它会让「回收站」「彻底清除」这些必须读到已删行的路径失去基础方法。改为新增一个
     * 语义明确的方法，调用点显式可见。
     */
    @EntityGraph(attributePaths = {"series", "category", "style"})
    @Query("SELECT p FROM Product p WHERE p.deletedAt IS NULL")
    Page<Product> findAdminActive(Pageable pageable);

    /** KV-20：仪表盘总数，只算未软删除的产品。 */
    @Query("SELECT COUNT(p) FROM Product p WHERE p.deletedAt IS NULL")
    long countActive();

    /** KV-20：近 N 个月每月新增，按年/月分组（H2 与 MySQL 都支持 YEAR()/MONTH()）。 */
    @Query("SELECT function('year', p.createdAt), function('month', p.createdAt), COUNT(p) FROM Product p"
            + " WHERE p.deletedAt IS NULL AND p.createdAt >= :from"
            + " GROUP BY function('year', p.createdAt), function('month', p.createdAt)")
    List<Object[]> countMonthlyActive(@Param("from") LocalDateTime from);

    /**
     * **回收站**：只看已软删除的记录，按删除时间倒序（最近删的在最前，符合"刚删错了"的使用场景）。
     *
     * <p>⚠️ 这是 {@code deletedAt IS NOT NULL} 的**唯一**入口。不要给它加 status 或其它过滤——
     * 回收站的价值就是"不管它现在什么状态，删过就能找到"。
     */
    @EntityGraph(attributePaths = {"series", "category", "style"})
    @Query("SELECT p FROM Product p WHERE p.deletedAt IS NOT NULL ORDER BY p.deletedAt DESC, p.id DESC")
    Page<Product> findDeleted(Pageable pageable);

    /**
     * 清理任务用：按 **id 游标** 取一批待物理清除的软删除记录（升序）。
     *
     * <p>⚠️ 不能改成 {@code PageRequest} 的 offset 翻页：任务每处理完一批就会删掉这些行，
     * offset 会随删除前移，后面的页会被整段跳过。游标 {@code id > afterId} 与删除互不影响。
     */
    @Query("SELECT p.id FROM Product p"
            + " WHERE p.deletedAt IS NOT NULL AND p.deletedAt < :cutoff AND p.id > :afterId"
            + " ORDER BY p.id ASC")
    List<Long> findDeletedIdsBefore(@Param("cutoff") java.time.LocalDateTime cutoff,
                                    @Param("afterId") Long afterId,
                                    Pageable pageable);

    /**
     * **管理端口径**（不筛 status，排除已软删除）：材质维度单查。公开面请用 {@link #findPublishedByMaterial}。
     *
     * <p><b>V22 起改走 {@code product_materials}（多对多）</b>：此前查 {@code products.material}
     * 单值旧列，而该列只存「排序第一」的材质码（{@code ProductService#replaceMaterials} 的
     * legacyCode）。复合材质产品（如 铝合金+不锈钢）用第二种材质筛选时**查不到**，与
     * {@link #searchByMultiFilters} 走新表的口径分裂。旧列还在（已入库的 V25 不会删它，
     * 删列草稿未进 migration），这里必须继续走新表，不能改回读旧列。
     */
    @EntityGraph(attributePaths = {"series", "category", "style"})
    @Query("SELECT p FROM Product p"
            + " WHERE p.deletedAt IS NULL"
            + "   AND EXISTS (SELECT 1 FROM ProductMaterial pm"
            + "                WHERE pm.product = p AND pm.material.code = :material)")
    Page<Product> findByMaterial(@Param("material") String material, Pageable pageable);

    @EntityGraph(attributePaths = {"series", "category", "style"})
    @Query("SELECT p FROM Product p"
            + " WHERE p.deletedAt IS NULL AND p.installationMethod = :installationMethod")
    Page<Product> findByInstallationMethod(@Param("installationMethod") String installationMethod,
                                           Pageable pageable);

    /**
     * **公开口径**（R-02）：材质维度单查 + 只含发布态。语义与 {@link #findPublished} 一致，
     * 与该方法的差异**只有**多出的材质条件（同样走 {@code product_materials}，见 {@link #findByMaterial}）。
     */
    @EntityGraph(attributePaths = {"series", "category", "style"})
    @Query("SELECT p FROM Product p"
            + " WHERE p.status = '正常' AND p.deletedAt IS NULL"
            + "   AND EXISTS (SELECT 1 FROM ProductMaterial pm"
            + "                WHERE pm.product = p AND pm.material.code = :material)")
    Page<Product> findPublishedByMaterial(@Param("material") String material, Pageable pageable);

    /**
     * 关键字搜索（**公开口径**）：命中**所有语言**的**已校对**名称 + 公司编码。
     * <b>不</b>按尚宏堂型号 {@code shtModel} 命中——那是内部对账字段，不能当公开检索键。
     *
     * <p>名称已迁到 {@code product_translations}（一个产品每语言一行），故用 EXISTS 子查询
     * 命中任意语言的 {@code name}——访客用任意语言都能搜到产品（主理人拍板：搜索命中所有语言）。
     * {@code product} 是 {@code ProductTranslation} 的 {@code @ManyToOne} 属性，JPQL 里直接导航。
     *
     * <p><b>只命中 {@code review_status='reviewed'} 的译文</b>：与公开读面（响应体已被
     * {@code stripUnreviewedTranslations} 剥掉 draft）口径一致——draft（机翻待校对）对前台
     * 视为"不存在"，**不得影响公开结果集**。否则访客能用只存在于草稿里的词搜出产品，等于把
     * draft 当成了"存在性探针"（B11 回归：EXISTS 缺 reviewStatus 条件）。写法与
     * {@code SeriesRepository#findBySlugOrTranslationName} 保持一致（全限定枚举字面量）。
     *
     * <p>{@code companyCode} 那一支**不带**该条件：编码不在翻译表里，没有校对状态可言。
     * 公开查询不再包含 {@code shtModel}（内部对账字段）。
     *
     * <p><b>被谁调用</b>：{@code ProductService#searchProducts(..., ProductSearchScope.PUBLIC)}——
     * 公开搜索端点 {@code GET /api/products?search=} 与 {@code GET /api/products/search}。
     *
     * <p><b>管理/运营口径见 {@link #searchByKeywordIncludingDrafts}</b>：后台列表
     * （{@code GET /api/products/admin/list?search=}）与 CSV 导出要**含 draft**，故走那一条。
     * <b>两条不可互换</b>——把管理端换成这一条，运营用 draft 译名搜不到刚生成的产品（复核流程被堵）；
     * 把公开端换成那一条，draft 泄漏成公开结果集的存在性探针（B11 回归）。
     *
     * <p><b>发布态（R-02）</b>：公开搜索也加 {@code AND p.status = '正常'}——「已下架的产品搜不到」
     * 必须与「列表里没有」同口径，否则搜索变成绕过发布态的旁路（把停用品名字一搜就出来，
     * 字段虽然被置 null，记录本身仍曝光）。{@code OR} 的两支（编码 / 已校对译文）**整体加括号**再 AND：不加括号
     * 会让 {@code status} 只约束最后一支，编码支照旧命中停用品——这是本条最容易写错的地方。
     *
     * <p><b>与 {@link #searchByKeywordIncludingDrafts} 的差异现在有且只有三处</b>：
     * ① EXISTS 里的 {@code reviewStatus = REVIEWED}；② 本条的 {@code status = '正常'}；
     * ③ 本条<b>没有</b> {@code p.shtModel LIKE}（公开搜索不按供应商型号命中，管理端保留）。
     * 除这三处外必须逐字相同（日后改一条忘另一条，正是要避免的漂移）。
     *
     * <p>ESCAPE 配合服务层转义（OP-44）：%/_ 按字面量匹配，防 `%%%` 全表扫描放大。
     * 转义符用 {@code '!'} 而非反斜杠——后者在 H2 上不可用（详见 {@code LikePattern} 类注释）。
     */
    @EntityGraph(attributePaths = {"series", "category", "style"})
    @Query("SELECT p FROM Product p"
            + " WHERE (p.companyCode LIKE CONCAT('%', :keyword, '%') ESCAPE '!'"
            + " OR EXISTS (SELECT 1 FROM ProductTranslation t"
            + "            WHERE t.product = p"
            + "              AND t.name LIKE CONCAT('%', :keyword, '%') ESCAPE '!'"
            + "              AND t.reviewStatus = com.klearvoy.common.ReviewStatus.REVIEWED))"
            + "   AND p.status = '正常'"
            + "   AND p.deletedAt IS NULL")
    Page<Product> searchByKeyword(@Param("keyword") String keyword, Pageable pageable);

    /**
     * 关键字搜索（**管理/运营口径**）：命中**所有语言**的名称 + 公司编码 + 尚宏堂型号，**含 draft 译文**。
     *
     * <p>与 {@link #searchByKeyword} 的差异**必须仅有这三处**：① 本条没有 EXISTS 里的
     * {@code AND t.reviewStatus = ...REVIEWED}（含 draft）；② 本条没有 {@code AND p.status = '正常'}
     * （含停用/测试中记录——运营要把它们改回正常，就得先搜得到）；③ 本条<b>保留</b>
     * {@code p.shtModel LIKE}（管理端/导出仍可按供应商型号检索）。除此之外逐字相同。
     *
     * <p>软删除<b>不是</b>这三处差异之一：两条都带 {@code AND p.deletedAt IS NULL}。
     * 已删记录只从回收站进入，不从后台搜索或 CSV 导出回来。OR 的三支必须整体加括号，
     * 否则 {@code deletedAt} 只约束最后一支，按编码或型号搜索仍会命中已删行。
     *
     * <p><b>被谁调用</b>：{@code ProductService#searchProducts(..., ProductSearchScope.ADMIN)}
     * （服务后台列表 {@code GET /api/products/admin/list?search=}）与
     * {@code ProductService#exportProductsCsv}（CSV 导出，控制器 {@code @PreAuthorize} ADMIN）。
     * 运营的复核流程是"机翻生成 draft → 在后台搜到该条 → 校对"，故管理端搜索**必须**能命中 draft。
     *
     * <p><b>为什么不能与 {@link #searchByKeyword} 互换</b>：互换 = 公开搜索命中 draft →
     * 访客能用只存在于草稿里的词搜出产品，draft 变成公开结果集的"存在性探针"（B11 回归）。
     * 两条 javadoc 互相指认，就是为了让"改错一条"在 code review 时可见。
     *
     * <p>{@code companyCode} 与 {@code shtModel} 那一支同样**不带** reviewStatus 条件：编码/型号
     * 不在翻译表里，没有校对状态可言（与 {@link #searchByKeyword} 一致）。
     *
     * <p>ESCAPE 用法与 {@link #searchByKeyword} 完全一致（{@code '!'}，H2 兼容）。
     */
    @EntityGraph(attributePaths = {"series", "category", "style"})
    @Query("SELECT p FROM Product p"
            + " WHERE (p.companyCode LIKE CONCAT('%', :keyword, '%') ESCAPE '!'"
            + " OR p.shtModel LIKE CONCAT('%', :keyword, '%') ESCAPE '!'"
            + " OR EXISTS (SELECT 1 FROM ProductTranslation t"
            + "            WHERE t.product = p"
            + "              AND t.name LIKE CONCAT('%', :keyword, '%') ESCAPE '!'))"
            + "   AND p.deletedAt IS NULL")
    Page<Product> searchByKeywordIncludingDrafts(@Param("keyword") String keyword, Pageable pageable);

    /**
     * ⚠️ <b>生产代码禁止使用</b>：按系列查产品一律走同文件的分页重载
     * {@link #findBySeriesId(Long, Pageable)}（配合 {@code StableSort} 全序）。
     *
     * <p><b>为什么还留着它</b>：这是「按系列查产品必须分页」这条约束的编译期锚点——
     * {@code ProductServiceTest} 用 {@code verify(...).never()).findBySeriesId(seriesId)}
     * 钉住"不许退回拉全量"。没有这个方法，那条断言就写不出来，而拉全量在系列产品超过
     * 500 条时会让详情页"相关产品"**静默变少**（OP-71 的真实回归形态，不报错、只是少了）。
     *
     * <p>也就是说：它是给守卫测试用的，任何业务调用一旦出现在这里都说明分页约束被绕开了。
     */
    @EntityGraph(attributePaths = {"series", "category", "style"})
    @Query("SELECT p FROM Product p WHERE p.series.id = :seriesId AND p.deletedAt IS NULL")
    List<Product> findBySeriesId(@Param("seriesId") Long seriesId);

    /**
     * 类目 / 风格系列的引用计数（删除字典前的守卫）。
     *
     * <p>为什么需要：这两列的外键是 {@code ON DELETE SET NULL}（V14），删字典不报错，
     * 只会静默清空产品的归类。**含软删除行**：物理删字典仍会改动已删产品的历史行。
     */
    long countByCategoryId(Long categoryId);

    long countByStyleId(Long styleId);

    /**
     * 产品级安装方式引用数（含软删除行）。安装方式没有外键（V14 只给译文表建了 FK），
     * 删除字典不会报错、只会让产品里的 code 变成孤值，故删除前必须显式计数（KV-33）。
     */
    long countByInstallationMethod(String installationMethod);

    /**
     * **管理端口径**（不筛 status）：seriesId 维度单查。公开面请用 {@link #findPublishedBySeriesId}。
     *
     * <p>OP-71：详情页"相关产品"此前靠 findAll(size=500) 拉全量再内存按 seriesId 过滤——
     * 产品数超 500 后同系列推荐静默变少。改为按 seriesId 分页查询，DB 只返回需要的条数。
     * 同 seriesId 的产品按 createdAt desc 排序（与公开列表默认一致），由调用方传入 Pageable。
     */
    @EntityGraph(attributePaths = {"series", "category", "style"})
    @Query("SELECT p FROM Product p WHERE p.series.id = :seriesId AND p.deletedAt IS NULL")
    Page<Product> findBySeriesId(@Param("seriesId") Long seriesId, Pageable pageable);

    /**
     * **公开口径**（R-02）：seriesId 维度单查 + 只含发布态。语义与 {@link #findPublished} 一致，
     * 与该方法的差异**只有**多出的 {@code AND p.series.id = :seriesId}。
     *
     * <p>被谁调用：公开列表 {@code GET /api/products?seriesId=}（列表页按结构系列筛、系列页
     * {@code /series/[slug]} 拉同系列产品、详情页"相关产品"）。停用/测试中的同系列产品
     * **不该**出现在这几处——否则"下架"只对全量列表生效、对系列页静默失效。
     */
    @EntityGraph(attributePaths = {"series", "category", "style"})
    @Query("SELECT p FROM Product p"
            + " WHERE p.status = '正常' AND p.deletedAt IS NULL AND p.series.id = :seriesId")
    Page<Product> findPublishedBySeriesId(@Param("seriesId") Long seriesId, Pageable pageable);

    /**
     * **组合查询（公开口径）**：{@code search} / {@code material} / {@code seriesId} 三个维度
     * **可同时生效（AND）**，任一为 {@code null} 即忽略该维度。
     *
     * <p><b>为什么需要它</b>：此前 {@code ProductController#queryProducts} 是 if-else 链，
     * 三者只能选一——后出现的维度会**静默盖掉**前一个。而前端列表页的筛选是 series **AND**
     * material 可叠加的（服务端化后必须保住这个语义，否则是功能倒退）。
     *
     * <p><b>与单维度查询的关系</b>：只给一个维度时语义与
     * {@link #findPublishedByMaterial} / {@link #findPublishedBySeriesId} /
     * {@link #searchByKeyword} 等价；编排层仍对单维度走各自的专用查询（零行为变更），
     * 仅"两个及以上维度同时出现"才落到本方法。
     *
     * <p><b>PUBLIC scope 不变量（B11，最危险的错法）</b>：{@code search} 那一支的 EXISTS 子查询
     * 里 {@code t.reviewStatus = ...REVIEWED} 这条**不能丢**——否则访客能用只存在于草稿里的词
     * 搜出产品，draft 变成公开结果集的"存在性探针"。
     *
     * <p>⚠️ <b>但绝不能给整条查询加 {@code EXISTS(reviewed)} 过滤</b>：{@code review_status}
     * 管的是**译文**、不是**产品记录**——公开列表**会**包含"只有 draft 译文"的产品
     * （它没有 reviewed 译文只是取不到名字，整条记录仍应在列表里，由前端走回退链）。给查询
     * 整体加 reviewed 过滤会让这些产品**整条**从列表消失（有意为之的口径，见跟踪表 v2.60 的 ⑨）。
     * 故 reviewed 条件**只**出现在 {@code search} 的 EXISTS 里，{@code material} / {@code seriesId}
     * 两支不带它。
     *
     * <p><b>发布态（R-02）</b>：末尾的 {@code AND p.status = '正常'} 是**记录级**过滤，与上面
     * 那条 reviewed 条件不是一回事——前者筛产品记录（发布态），后者只筛译文。
     *
     * <p>管理/运营口径见 {@link #searchByFiltersIncludingDrafts}：两条的差异**仅有这两处**
     * （① EXISTS 里的 reviewStatus；② 本条末尾的 status），不可互换
     * （互换 = 公开搜索命中 draft / 命中停用品）。
     *
     * <p><b>材质条件走 {@code product_materials}</b>（与 {@link #findPublishedByMaterial} 相同的
     * EXISTS，不读 {@code products.material}）。V22 起遗留列只写空串占位，组合查询若仍用
     * {@code p.material = :material}，关键字和材质同时给出时会把关联表里明明匹配的产品滤成空集；
     * 单维材质走专用查询、看起来又是好的。
     *
     * <p>ESCAPE 用法与 {@link #searchByKeyword} 完全一致（{@code '!'}，H2 兼容）。
     */
    @EntityGraph(attributePaths = {"series", "category", "style"})
    @Query("SELECT p FROM Product p"
            + " WHERE (:search IS NULL"
            + "          OR p.companyCode LIKE CONCAT('%', :search, '%') ESCAPE '!'"
            + "          OR EXISTS (SELECT 1 FROM ProductTranslation t"
            + "                     WHERE t.product = p"
            + "                       AND t.name LIKE CONCAT('%', :search, '%') ESCAPE '!'"
            + "                       AND t.reviewStatus = com.klearvoy.common.ReviewStatus.REVIEWED))"
            + "   AND (:material IS NULL OR EXISTS (SELECT 1 FROM ProductMaterial pm"
            + "                WHERE pm.product = p AND pm.material.code = :material))"
            + "   AND (:seriesId IS NULL OR p.series.id = :seriesId)"
            + "   AND p.status = '正常'"
            + "   AND p.deletedAt IS NULL")
    Page<Product> searchByFilters(@Param("search") String search,
                                  @Param("material") String material,
                                  @Param("seriesId") Long seriesId,
                                  Pageable pageable);

    /**
     * **组合查询（管理/运营口径）**：与 {@link #searchByFilters} 的差异**必须仅有这两处**：
     * ① 本条没有 EXISTS 里的 {@code AND t.reviewStatus = ...REVIEWED}（含 draft）；
     * ② 本条没有末尾的 {@code AND p.status = '正常'}（含停用/测试中记录——运营要把它们改回
     * 正常，就得先在后台列表里看得见）。除此之外逐字相同（日后改一条忘另一条，正是要避免的漂移）。
     * {@code AND p.deletedAt IS NULL} 两条都有：软删除的记录不进后台组合筛选，只进回收站。
     *
     * <p>被谁调用：{@code ProductService#searchProducts(search, material, seriesId, pageable,
     * ProductSearchScope.ADMIN)}（后台列表 {@code GET /api/products/admin/list} 的组合筛选）。
     * 运营的复核流程是"机翻生成 draft → 在后台搜到该条 → 校对"，故管理端搜索**必须**能命中 draft。
     *
     * <p><b>为什么不能与 {@link #searchByFilters} 互换</b>：互换 = 公开组合搜索命中 draft →
     * 访客能用只存在于草稿里的词搜出产品（B11 回归）。两条 javadoc 互相指认，就是为了让
     * "改错一条"在 code review 时可见。
     */
    @EntityGraph(attributePaths = {"series", "category", "style"})
    @Query("SELECT p FROM Product p"
            + " WHERE (:search IS NULL"
            + "          OR p.companyCode LIKE CONCAT('%', :search, '%') ESCAPE '!'"
            + "          OR EXISTS (SELECT 1 FROM ProductTranslation t"
            + "                     WHERE t.product = p"
            + "                       AND t.name LIKE CONCAT('%', :search, '%') ESCAPE '!'))"
            + "   AND (:material IS NULL OR EXISTS (SELECT 1 FROM ProductMaterial pm"
            + "                WHERE pm.product = p AND pm.material.code = :material))"
            + "   AND (:seriesId IS NULL OR p.series.id = :seriesId)"
            + "   AND p.deletedAt IS NULL")
    Page<Product> searchByFiltersIncludingDrafts(@Param("search") String search,
                                                 @Param("material") String material,
                                                 @Param("seriesId") Long seriesId,
                                                 Pageable pageable);

    /**
     * 安装方式这一维，公开查询与管理查询共用。
     *
     * <p>变体 code 非空 → 用变体；空 → 用产品级 {@code installationMethod}
     * （表单空选项的文案是「沿用产品安装方式」）。{@code COALESCE(NULLIF(...))}
     * 把 NULL 和空串都当成「没填」。显式填过的变体不会回落到产品列。
     * 两条 {@code @Query} 引用这一份，避免公开/管理端各写一份之后又分叉。
     */
    String INSTALL_CODES_PREDICATE =
            "   AND (:installCodes IS NULL OR EXISTS (SELECT 1 FROM ProductVariant pv"
                    + "                     WHERE pv.product = p"
                    + "                       AND COALESCE(NULLIF(pv.installMethodCode, ''), p.installationMethod)"
                    + "                           IN :installCodes))";

    /**
     * **多维筛选（公开口径）**：类目 / 风格系列 / 结构系列 / 材质 / 表面处理 / 安装方式 /
     * 尺寸区间 七个维度**可同时生效（AND）**，任一为 {@code null}（或空集合）即忽略该维度。
     *
     * <p><b>为什么用 EXISTS 而不是 JOIN</b>：材质/表面处理/变体都是"一产品多行"的集合关联，
     * 若直接 JOIN 会把一个产品摊成多行 → {@code Page} 的 {@code totalElements} 与每页条数都错，
     * Hibernate 还会打印 {@code firstResult/maxResults specified with collection fetch; applying
     * in memory} 退化成内存分页。EXISTS 子查询把"是否存在匹配的关联行"表达成布尔条件，
     * 结果集仍是一产品一行 → **分页稳定在 DB 完成**（H4）。各维度列都有索引
     * （{@code products.category_id/style_id/series_id}、{@code product_materials.material_id}、
     * {@code product_finishes.finish_id}、{@code product_variants.length_mm}）。
     *
     * <p><b>PUBLIC scope 不变量（B11）</b>：{@code search} 那一支的 EXISTS 必须带
     * {@code t.reviewStatus = ...REVIEWED}（否则 draft 成为公开结果集的存在性探针）；
     * 但**不能**给整条查询加 reviewed 过滤（只有 draft 译文的记录仍应出现在列表里）。
     *
     * <p><b>发布态（R-02）</b>：末尾的 {@code AND p.status = '正常'} 是**记录级**过滤——
     * 停用 / 测试中的产品对访客整条不可见，不是只把 status 字段置 null（见 {@code ProductController}
     * 的置 null，那是第二层）。与 reviewed 条件不是一回事：reviewed 管"这条译文能不能用"，
     * status 管"这条产品能不能出现"。
     *
     * <p>管理/运营口径见 {@link #searchByMultiFiltersIncludingDrafts}：两条的差异<b>仅有这三处</b>
     * ——① 本条 EXISTS 里的 {@code AND t.reviewStatus = ...REVIEWED}；
     * ② 本条末尾的 {@code AND p.status = '正常'}；③ 本条<b>没有</b> {@code p.shtModel LIKE}
     * （公开搜索不按供应商型号命中）。不可互换。
     *
     * <p>{@code materialCodes} / {@code finishCodes} / {@code installCodes} 传 {@code null}
     * 表示不按该维度过滤（传空集合语义由调用方保证为"不过滤"，即传 null）；{@code sizeMin} /
     * {@code sizeMax} 按变体的 {@code length_mm}（mm）过滤。
     *
     * <p><b>安装方式</b>：变体 {@code installMethodCode} 有值时以变体为准；空（NULL 或空串）
     * 表示表单上的「沿用产品安装方式」，回落到 {@code products.installationMethod}。
     * 详情读的是产品列上的 {@code installationMethodName}。若筛选只看变体列，只填了产品级
     * 下拉的产品会从列表里消失。公开查询与管理查询必须用同一段
     * {@link #INSTALL_CODES_PREDICATE}，不能只改一边。
     *
     * <p><b>尺寸区间的口径是"同一个变体"</b>（前端筛选条写的也是"按变体长度"）：区间两端必须
     * 由**同一个** {@code ProductVariant} 同时满足，故只用一个 EXISTS 子查询。拆成两个独立
     * EXISTS 会让"有个变体 ≥ min"与"有个变体 ≤ max"来自不同变体，把"最长的比 min 长、最短的比
     * max 短、但没有一个落在区间内"的产品误判为命中（实测误报率约 91%）。只给一端时该端仍生效
     * （内层两个 OR 分别短路），两端都不给时该维度整体不生效。
     */
    @EntityGraph(attributePaths = {"series", "category", "style"})
    @Query("SELECT p FROM Product p"
            + " WHERE (:search IS NULL"
            + "          OR p.companyCode LIKE CONCAT('%', :search, '%') ESCAPE '!'"
            + "          OR EXISTS (SELECT 1 FROM ProductTranslation t"
            + "                     WHERE t.product = p"
            + "                       AND t.name LIKE CONCAT('%', :search, '%') ESCAPE '!'"
            + "                       AND t.reviewStatus = com.klearvoy.common.ReviewStatus.REVIEWED))"
            + "   AND (:categoryId IS NULL OR p.category.id = :categoryId)"
            + "   AND (:styleId IS NULL OR p.style.id = :styleId)"
            + "   AND (:seriesId IS NULL OR p.series.id = :seriesId)"
            + "   AND (:materialCodes IS NULL OR EXISTS (SELECT 1 FROM ProductMaterial pm"
            + "                     WHERE pm.product = p AND pm.material.code IN :materialCodes))"
            + "   AND (:finishCodes IS NULL OR EXISTS (SELECT 1 FROM ProductFinish pf"
            + "                     WHERE pf.product = p AND pf.finish.code IN :finishCodes))"
            + INSTALL_CODES_PREDICATE
            // 尺寸区间必须落在**同一个变体**上，故只有一个 EXISTS。
            // 不能拆成两个 EXISTS（一个 >= sizeMin、一个 <= sizeMax）：那样"有个变体 ≥100"
            // 与"有个变体 ≤200"可以是**不同**的变体，两端各自被满足就命中——实测把 12mm/564mm
            // 的产品误判为落在 [100,200] 内（前端注释写明口径是"按变体长度"，即同一变体 BETWEEN）。
            // 外层 `(:sizeMin IS NULL AND :sizeMax IS NULL)` 保住"该维度整体不生效"的语义；
            // 两个内层 OR 保住"只给一端"的语义。**别写成 (:sizeMin IS NULL OR :sizeMax IS NULL OR ...)**
            // ——那样只给 sizeMin 时会被 sizeMax 的 NULL 短路掉，筛选静默失效（假绿）。
            + "   AND ((:sizeMin IS NULL AND :sizeMax IS NULL)"
            + "        OR EXISTS (SELECT 1 FROM ProductVariant pvSize"
            + "                     WHERE pvSize.product = p"
            + "                       AND (:sizeMin IS NULL OR pvSize.lengthMm >= :sizeMin)"
            + "                       AND (:sizeMax IS NULL OR pvSize.lengthMm <= :sizeMax)))"
            + "   AND p.status = '正常'"
            + "   AND p.deletedAt IS NULL")
    Page<Product> searchByMultiFilters(@Param("search") String search,
                                       @Param("categoryId") Long categoryId,
                                       @Param("styleId") Long styleId,
                                       @Param("seriesId") Long seriesId,
                                       @Param("materialCodes") Collection<String> materialCodes,
                                       @Param("finishCodes") Collection<String> finishCodes,
                                       @Param("installCodes") Collection<String> installCodes,
                                       @Param("sizeMin") BigDecimal sizeMin,
                                       @Param("sizeMax") BigDecimal sizeMax,
                                       Pageable pageable);

    /**
     * **多维筛选（管理/运营口径）**：与 {@link #searchByMultiFilters} 的差异<b>仅有这三处</b>
     * ——① 本条 EXISTS 里**没有** {@code AND t.reviewStatus = ...REVIEWED}；
     * ② 本条**没有**末尾的 {@code AND p.status = '正常'}（含停用 / 测试中的记录：运营要把它们
     * 改回正常，就得先在后台列表里看得见）；③ 本条<b>保留</b> {@code p.shtModel LIKE}
     * （管理端仍可按供应商型号筛选）。除此之外逐字相同。
     * {@code AND p.deletedAt IS NULL} 两条都有。
     *
     * <p><b>为什么不能与 {@link #searchByMultiFilters} 互换</b>：互换 = 公开多维筛选命中 draft →
     * 访客能用只存在于草稿里的词搜出产品（B11 回归）；同时访客会看到停用 / 测试中的产品（R-02
     * 要修的缺陷）。两条 javadoc 互相指认，便于 code review。
     */
    @EntityGraph(attributePaths = {"series", "category", "style"})
    @Query("SELECT p FROM Product p"
            + " WHERE (:search IS NULL"
            + "          OR p.companyCode LIKE CONCAT('%', :search, '%') ESCAPE '!'"
            + "          OR p.shtModel LIKE CONCAT('%', :search, '%') ESCAPE '!'"
            + "          OR EXISTS (SELECT 1 FROM ProductTranslation t"
            + "                     WHERE t.product = p"
            + "                       AND t.name LIKE CONCAT('%', :search, '%') ESCAPE '!'))"
            + "   AND (:categoryId IS NULL OR p.category.id = :categoryId)"
            + "   AND (:styleId IS NULL OR p.style.id = :styleId)"
            + "   AND (:seriesId IS NULL OR p.series.id = :seriesId)"
            + "   AND (:materialCodes IS NULL OR EXISTS (SELECT 1 FROM ProductMaterial pm"
            + "                     WHERE pm.product = p AND pm.material.code IN :materialCodes))"
            + "   AND (:finishCodes IS NULL OR EXISTS (SELECT 1 FROM ProductFinish pf"
            + "                     WHERE pf.product = p AND pf.finish.code IN :finishCodes))"
            + INSTALL_CODES_PREDICATE
            // 尺寸区间：与 searchByMultiFilters 逐字相同——同一变体 BETWEEN，不拆两个 EXISTS
            // （拆开会让"有个变体 ≥min"与"有个变体 ≤max"落在不同变体上，产生跨变体误命中）。
            + "   AND ((:sizeMin IS NULL AND :sizeMax IS NULL)"
            + "        OR EXISTS (SELECT 1 FROM ProductVariant pvSize"
            + "                     WHERE pvSize.product = p"
            + "                       AND (:sizeMin IS NULL OR pvSize.lengthMm >= :sizeMin)"
            + "                       AND (:sizeMax IS NULL OR pvSize.lengthMm <= :sizeMax)))"
            + "   AND (:status IS NULL OR p.status = :status)"
            + "   AND p.deletedAt IS NULL")
    Page<Product> searchByMultiFiltersIncludingDrafts(@Param("search") String search,
                                                      @Param("categoryId") Long categoryId,
                                                      @Param("styleId") Long styleId,
                                                      @Param("seriesId") Long seriesId,
                                                      @Param("materialCodes") Collection<String> materialCodes,
                                                      @Param("finishCodes") Collection<String> finishCodes,
                                                      @Param("installCodes") Collection<String> installCodes,
                                                      @Param("sizeMin") BigDecimal sizeMin,
                                                      @Param("sizeMax") BigDecimal sizeMax,
                                                      @Param("status") String status,
                                                      Pageable pageable);
}
