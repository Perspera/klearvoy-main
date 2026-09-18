package com.klearvoy.repository;

import com.klearvoy.entity.NewsEntity;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface NewsRepository extends JpaRepository<NewsEntity, Long> {

    Page<NewsEntity> findAllByOrderBySortOrderAscCreatedAtDesc(Pageable pageable);

    /**
     * 前台列表排序口径：sortOrder 升序 → publishedAt 降序 → createdAt 降序。
     *
     * <p>页面展示给访客的是 publishedAt，此前只按 createdAt 落位——"先建草稿、后发布"的文章
     * 会排在比它更晚发布、但创建更早的文章前面，与显示日期自相矛盾。
     *
     * <p>publishedAt 允许为 NULL（历史数据 / 从未发布过的记录）。MySQL 与 H2 都把 NULL 视作
     * 最小值，DESC 排序时排在末尾，故不会出现 NULL 占位的情况；再用 createdAt 兜底保证
     * 同一 publishedAt 下的顺序确定（避免分页/重复渲染时抖动）。
     */
    List<NewsEntity> findByStatusOrderBySortOrderAscPublishedAtDescCreatedAtDesc(String status);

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
    Optional<NewsEntity> findByIdAndStatus(Long id, String status);
}
