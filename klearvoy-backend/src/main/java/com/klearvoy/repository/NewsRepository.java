package com.klearvoy.repository;

import com.klearvoy.entity.NewsEntity;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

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
}
