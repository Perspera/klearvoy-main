package com.klearvoy.repository;

import com.klearvoy.entity.NewsEntity;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface NewsRepository extends JpaRepository<NewsEntity, Long> {

    /**
     * 管理端列表：按展示序，**排除已软删除**（V22）。排序仍由调用方的 {@code StableSort} 传入。
     */
    @Query("SELECT n FROM NewsEntity n WHERE n.deletedAt IS NULL")
    Page<NewsEntity> findAllByDeletedAtIsNull(Pageable pageable);

    /** KV-17：按已校对标题搜索（任一语言命中即可，EXISTS 避免多语言重复行）。 */
    @Query("SELECT n FROM NewsEntity n WHERE n.deletedAt IS NULL AND EXISTS ("
            + "SELECT 1 FROM NewsTranslation t WHERE t.news = n"
            + " AND t.reviewStatus = com.klearvoy.common.ReviewStatus.REVIEWED"
            + " AND LOWER(t.title) LIKE :keyword ESCAPE '!')")
    Page<NewsEntity> searchByReviewedTitle(@Param("keyword") String keyword, Pageable pageable);

    /** 已删除列表的关键字搜索（口径同上，只是换成 deletedAt IS NOT NULL）。 */
    @Query("SELECT n FROM NewsEntity n WHERE n.deletedAt IS NOT NULL AND EXISTS ("
            + "SELECT 1 FROM NewsTranslation t WHERE t.news = n"
            + " AND t.reviewStatus = com.klearvoy.common.ReviewStatus.REVIEWED"
            + " AND LOWER(t.title) LIKE :keyword ESCAPE '!')")
    Page<NewsEntity> searchDeletedByReviewedTitle(@Param("keyword") String keyword, Pageable pageable);

    /**
     * 管理端「已删除」列表：只含已软删除的记录。排序由调用方的 {@code StableSort} 传入。
     *
     * <p>不要加 status 或其它过滤——已删除视图要能找到任何状态的已删行。
     */
    @Query("SELECT n FROM NewsEntity n WHERE n.deletedAt IS NOT NULL")
    Page<NewsEntity> findAllByDeletedAtIsNotNull(Pageable pageable);

    /**
     * 公开读分页（B13）：已发布新闻，按"展示序"翻页。
     *
     * <p><b>排序口径</b>由调用方经 {@code StableSort} 传入：{@code sort_order ASC} →
     * {@code published_at DESC} → {@code created_at DESC} → {@code id}。与旧列表版同一条
     * "页面展示的是 publishedAt，所以按它排"的口径（OP-14），只是多了 id 兜底以保分页确定。
     *
     * <p><b>为什么方法名里不写 {@code OrderBy}</b>：口径守卫 {@code PaginationSortConventionTest}
     * 要求分页排序只能来自 {@code StableSort}——写进方法名会绕过它并丢掉 id 兜底。
     */
    @Query("SELECT n FROM NewsEntity n WHERE n.status = :status AND n.deletedAt IS NULL")
    Page<NewsEntity> findByStatus(@Param("status") String status, Pageable pageable);

    /** 公开读分页 + 分类筛选（{@code category} 为空时走上面那个）。同样排除已软删除。 */
    @Query("SELECT n FROM NewsEntity n"
            + " WHERE n.status = :status AND n.category = :category AND n.deletedAt IS NULL")
    Page<NewsEntity> findByStatusAndCategory(@Param("status") String status,
                                             @Param("category") String category,
                                             Pageable pageable);

    /**
     * 已发布新闻里出现过的**分类去重值**（供前台筛选条取选项）。
     *
     * <p>理由同 {@code CaseRepository#findDistinctSectors}：服务端分页后前端拿不到全量数据，
     * 筛选项必须由服务端给，否则后台新增分类会从筛选条里静默消失。
     */
    @Query("select distinct n.category from NewsEntity n "
            + "where n.status = :status and n.deletedAt is null "
            + "  and n.category is not null and n.category <> '' "
            + "order by n.category")
    List<String> findDistinctCategories(@Param("status") String status);

    /**
     * 前台单条读取（OP-09）：按 id 取**且**限定状态。
     *
     * <p><b>为什么把 status 写进查询，而不是 {@code findById} + service 里再判一次</b>：
     * 后者会多出一条"忘了判"的路径。详情接口一旦漏判，草稿正文会被全网读到，而列表接口的
     * 过滤写在另一个查询里、**兜不住**详情。写进派生查询名之后，"漏判"不再是运行期能悄悄
     * 发生的事——它连方法都找不到。
     *
     * <p>返回 {@code Optional} 而不是实体：状态不匹配与 id 不存在在这里**故意不可区分**，
     * 调用方只能给出同一种"查不到"，避免有人写 {@code if (entity != null && !PUBLISHED.equals(...))}
     * 顺手回一个 403——403 等于告诉对方"这条稿子存在，只是没发布"。
     */
    @Query("SELECT n FROM NewsEntity n"
            + " WHERE n.id = :id AND n.status = :status AND n.deletedAt IS NULL")
    Optional<NewsEntity> findByIdAndStatus(@Param("id") Long id, @Param("status") String status);
}
