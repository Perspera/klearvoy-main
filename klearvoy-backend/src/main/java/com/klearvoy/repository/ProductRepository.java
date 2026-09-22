package com.klearvoy.repository;

import com.klearvoy.entity.Product;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

/**
 * OP-49：列表/详情/导出路径的 fromEntity 都会访问 LAZY 的 product.series——
 * 此前靠 OSIV 逐条触发 series 查询（每页 N+1；CSV 导出全表 N+1）。
 * 相关查询统一加 @EntityGraph 联表取回 series，显式消除 N+1。
 */
@Repository
public interface ProductRepository extends JpaRepository<Product, Long> {

    @Override
    @EntityGraph(attributePaths = "series")
    Optional<Product> findById(Long id);

    @Override
    @EntityGraph(attributePaths = "series")
    List<Product> findAll();

    @Override
    @EntityGraph(attributePaths = "series")
    Page<Product> findAll(Pageable pageable);

    @EntityGraph(attributePaths = "series")
    Optional<Product> findByCompanyCode(String companyCode);

    boolean existsByCompanyCode(String companyCode);

    @EntityGraph(attributePaths = "series")
    Page<Product> findByStatus(String status, Pageable pageable);

    @EntityGraph(attributePaths = "series")
    Page<Product> findByMaterial(String material, Pageable pageable);

    @EntityGraph(attributePaths = "series")
    Page<Product> findByInstallationMethod(String installationMethod, Pageable pageable);

    /**
     * 关键字搜索（**公开口径**）：命中**所有语言**的**已校对**名称 + 公司编码。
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
     *
     * <p><b>被谁调用</b>：{@code ProductService#searchProducts(..., ProductSearchScope.PUBLIC)}——
     * 公开搜索端点 {@code GET /api/products?search=} 与 {@code GET /api/products/search}。
     *
     * <p><b>管理/运营口径见 {@link #searchByKeywordIncludingDrafts}</b>：后台列表
     * （{@code GET /api/products/admin/list?search=}）与 CSV 导出要**含 draft**，故走那一条。
     * <b>两条不可互换</b>——把管理端换成这一条，运营用 draft 译名搜不到刚生成的产品（复核流程被堵）；
     * 把公开端换成那一条，draft 泄漏成公开结果集的存在性探针（B11 回归）。
     *
     * <p>ESCAPE 配合服务层转义（OP-44）：%/_ 按字面量匹配，防 `%%%` 全表扫描放大。
     * 转义符用 {@code '!'} 而非反斜杠——后者在 H2 上不可用（详见 {@code LikePattern} 类注释）。
     */
    @EntityGraph(attributePaths = "series")
    @Query("SELECT p FROM Product p"
            + " WHERE p.companyCode LIKE CONCAT('%', :keyword, '%') ESCAPE '!'"
            + " OR EXISTS (SELECT 1 FROM ProductTranslation t"
            + "            WHERE t.product = p"
            + "              AND t.name LIKE CONCAT('%', :keyword, '%') ESCAPE '!'"
            + "              AND t.reviewStatus = com.klearvoy.common.ReviewStatus.REVIEWED)")
    Page<Product> searchByKeyword(@Param("keyword") String keyword, Pageable pageable);

    /**
     * 关键字搜索（**管理/运营口径**）：命中**所有语言**的名称 + 公司编码，**含 draft 译文**。
     *
     * <p>与 {@link #searchByKeyword} **逐字相同，只删掉 EXISTS 子查询里那一行
     * {@code AND t.reviewStatus = ...REVIEWED}**——两条查询的差异**必须仅此一行**，
     * 否则"拆分"就悄悄引入了第二个变量（日后改一条忘另一条，正是本次要避免的漂移）。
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
     * <p>{@code companyCode} 那一支同样**不带** reviewStatus 条件：编码不在翻译表里，
     * 没有校对状态可言（与 {@link #searchByKeyword} 一致）。
     *
     * <p>ESCAPE 用法与 {@link #searchByKeyword} 完全一致（{@code '!'}，H2 兼容）。
     */
    @EntityGraph(attributePaths = "series")
    @Query("SELECT p FROM Product p"
            + " WHERE p.companyCode LIKE CONCAT('%', :keyword, '%') ESCAPE '!'"
            + " OR EXISTS (SELECT 1 FROM ProductTranslation t"
            + "            WHERE t.product = p"
            + "              AND t.name LIKE CONCAT('%', :keyword, '%') ESCAPE '!')")
    Page<Product> searchByKeywordIncludingDrafts(@Param("keyword") String keyword, Pageable pageable);

    @EntityGraph(attributePaths = "series")
    List<Product> findBySeriesId(Long seriesId);

    /**
     * OP-71：详情页"相关产品"此前靠 findAll(size=500) 拉全量再内存按 seriesId 过滤——
     * 产品数超 500 后同系列推荐静默变少。改为按 seriesId 分页查询，DB 只返回需要的条数。
     * 同 seriesId 的产品按 createdAt desc 排序（与公开列表默认一致），由调用方传入 Pageable。
     */
    @EntityGraph(attributePaths = "series")
    Page<Product> findBySeriesId(Long seriesId, Pageable pageable);

    /**
     * **组合查询（公开口径）**：{@code search} / {@code material} / {@code seriesId} 三个维度
     * **可同时生效（AND）**，任一为 {@code null} 即忽略该维度。
     *
     * <p><b>为什么需要它</b>：此前 {@code ProductController#queryProducts} 是 if-else 链，
     * 三者只能选一——后出现的维度会**静默盖掉**前一个。而前端列表页的筛选是 series **AND**
     * material 可叠加的（服务端化后必须保住这个语义，否则是功能倒退）。
     *
     * <p><b>与单维度查询的关系</b>：只给一个维度时语义与
     * {@link #findByMaterial} / {@link #findBySeriesId} / {@link #searchByKeyword} 等价；
     * 编排层仍对单维度走各自的专用查询（零行为变更），仅"两个及以上维度同时出现"才落到本方法。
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
     * <p>管理/运营口径见 {@link #searchByFiltersIncludingDrafts}：两条**逐字相同，只差 EXISTS
     * 子查询里那一行 {@code AND t.reviewStatus = ...REVIEWED}**，不可互换（互换 = 公开搜索命中 draft）。
     *
     * <p>ESCAPE 用法与 {@link #searchByKeyword} 完全一致（{@code '!'}，H2 兼容）。
     */
    @EntityGraph(attributePaths = "series")
    @Query("SELECT p FROM Product p"
            + " WHERE (:search IS NULL"
            + "          OR p.companyCode LIKE CONCAT('%', :search, '%') ESCAPE '!'"
            + "          OR EXISTS (SELECT 1 FROM ProductTranslation t"
            + "                     WHERE t.product = p"
            + "                       AND t.name LIKE CONCAT('%', :search, '%') ESCAPE '!'"
            + "                       AND t.reviewStatus = com.klearvoy.common.ReviewStatus.REVIEWED))"
            + "   AND (:material IS NULL OR p.material = :material)"
            + "   AND (:seriesId IS NULL OR p.series.id = :seriesId)")
    Page<Product> searchByFilters(@Param("search") String search,
                                  @Param("material") String material,
                                  @Param("seriesId") Long seriesId,
                                  Pageable pageable);

    /**
     * **组合查询（管理/运营口径）**：与 {@link #searchByFilters} **逐字相同，只删掉 EXISTS
     * 子查询里那一行 {@code AND t.reviewStatus = ...REVIEWED}**——两条查询的差异**必须仅此一行**，
     * 否则"拆分"就悄悄引入了第二个变量（日后改一条忘另一条，正是要避免的漂移）。
     *
     * <p>被谁调用：{@code ProductService#searchProducts(search, material, seriesId, pageable,
     * ProductSearchScope.ADMIN)}（后台列表 {@code GET /api/products/admin/list} 的组合筛选）。
     * 运营的复核流程是"机翻生成 draft → 在后台搜到该条 → 校对"，故管理端搜索**必须**能命中 draft。
     *
     * <p><b>为什么不能与 {@link #searchByFilters} 互换</b>：互换 = 公开组合搜索命中 draft →
     * 访客能用只存在于草稿里的词搜出产品（B11 回归）。两条 javadoc 互相指认，就是为了让
     * "改错一条"在 code review 时可见。
     */
    @EntityGraph(attributePaths = "series")
    @Query("SELECT p FROM Product p"
            + " WHERE (:search IS NULL"
            + "          OR p.companyCode LIKE CONCAT('%', :search, '%') ESCAPE '!'"
            + "          OR EXISTS (SELECT 1 FROM ProductTranslation t"
            + "                     WHERE t.product = p"
            + "                       AND t.name LIKE CONCAT('%', :search, '%') ESCAPE '!'))"
            + "   AND (:material IS NULL OR p.material = :material)"
            + "   AND (:seriesId IS NULL OR p.series.id = :seriesId)")
    Page<Product> searchByFiltersIncludingDrafts(@Param("search") String search,
                                                 @Param("material") String material,
                                                 @Param("seriesId") Long seriesId,
                                                 Pageable pageable);
}
