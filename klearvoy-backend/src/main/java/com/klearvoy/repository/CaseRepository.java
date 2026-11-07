package com.klearvoy.repository;

import com.klearvoy.entity.CaseEntity;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface CaseRepository extends JpaRepository<CaseEntity, Long> {

    /**
     * 管理端列表：**排除已软删除**（V22）。排序仍由调用方的 {@code StableSort} 传入。
     */
    @Query("SELECT c FROM CaseEntity c WHERE c.deletedAt IS NULL")
    Page<CaseEntity> findAllByDeletedAtIsNull(Pageable pageable);

    /** KV-17：按已校对标题搜索（任一语言命中即可，EXISTS 避免多语言重复行）。 */
    @Query("SELECT c FROM CaseEntity c WHERE c.deletedAt IS NULL AND EXISTS ("
            + "SELECT 1 FROM CaseTranslation t WHERE t.caseEntity = c"
            + " AND t.reviewStatus = com.klearvoy.common.ReviewStatus.REVIEWED"
            + " AND LOWER(t.title) LIKE :keyword ESCAPE '!')")
    Page<CaseEntity> searchByReviewedTitle(@Param("keyword") String keyword, Pageable pageable);

    /** 已删除列表的关键字搜索（口径同上，只是换成 deletedAt IS NOT NULL）。 */
    @Query("SELECT c FROM CaseEntity c WHERE c.deletedAt IS NOT NULL AND EXISTS ("
            + "SELECT 1 FROM CaseTranslation t WHERE t.caseEntity = c"
            + " AND t.reviewStatus = com.klearvoy.common.ReviewStatus.REVIEWED"
            + " AND LOWER(t.title) LIKE :keyword ESCAPE '!')")
    Page<CaseEntity> searchDeletedByReviewedTitle(@Param("keyword") String keyword, Pageable pageable);

    /**
     * 管理端「已删除」列表：只含已软删除的记录。排序由调用方的 {@code StableSort} 传入。
     *
     * <p>不要加 status 或其它过滤——已删除视图要能找到任何状态的已删行。
     */
    @Query("SELECT c FROM CaseEntity c WHERE c.deletedAt IS NOT NULL")
    Page<CaseEntity> findAllByDeletedAtIsNotNull(Pageable pageable);

    /**
     * 公开读分页（B13）：已发布案例，按"展示序"翻页。
     *
     * <p><b>为什么方法名里不写 {@code OrderBy}</b>：排序由调用方经 {@code StableSort} 传入
     * （{@code sort_order ASC → created_at DESC → id}），而口径守卫
     * {@code PaginationSortConventionTest} 要求分页排序**只能来自 StableSort**——
     * 写进方法名既会绕过它，也会丢掉 id 兜底（并列时页边界会漂移，OP-95）。
     */
    @Query("SELECT c FROM CaseEntity c WHERE c.status = :status AND c.deletedAt IS NULL")
    Page<CaseEntity> findByStatus(@Param("status") String status, Pageable pageable);

    /** 公开读分页 + 行业筛选（{@code sector} 为空时走上面那个）。同样排除已软删除。 */
    @Query("SELECT c FROM CaseEntity c"
            + " WHERE c.status = :status AND c.sector = :sector AND c.deletedAt IS NULL")
    Page<CaseEntity> findByStatusAndSector(@Param("status") String status,
                                           @Param("sector") String sector,
                                           Pageable pageable);

    /**
     * 已发布案例里出现过的**行业去重值**（供前台筛选条取选项）。
     *
     * <p><b>为什么要有这个查询</b>：B13 把公开列表改成服务端分页之后，前端**拿不到全量数据**了，
     * 而筛选条此前正是"从全量数据里派生"出固定清单之外的行业。若不给这个端点，
     * 后台新增一个行业就会**从筛选条里静默消失**（既看不到、也筛不了）。
     * 这与 {@code /products} 用 `/api/product-categories` 等字典端点取选项是同一个范式。
     *
     * <p>只回**去重后的代码**、不带任何展示文案：展示顺序与本地化由前端决定
     * （固定清单在前、清单外的追加在后 —— 见 {@code lib/cases.ts#sectorKeys}）。
     */
    @Query("select distinct c.sector from CaseEntity c "
            + "where c.status = :status and c.deletedAt is null "
            + "  and c.sector is not null and c.sector <> '' "
            + "order by c.sector")
    List<String> findDistinctSectors(@Param("status") String status);

    /**
     * 前台单条读取（OP-09）：按 id 取**且**限定状态。理由同 {@code NewsRepository#findByIdAndStatus}：
     * 把"只看已发布"写进查询名，草稿就不会因为某处忘了判状态而从详情接口漏出去。
     */
    @Query("SELECT c FROM CaseEntity c"
            + " WHERE c.id = :id AND c.status = :status AND c.deletedAt IS NULL")
    Optional<CaseEntity> findByIdAndStatus(@Param("id") Long id, @Param("status") String status);
}
