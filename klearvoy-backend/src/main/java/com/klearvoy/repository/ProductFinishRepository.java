package com.klearvoy.repository;

import com.klearvoy.entity.ProductFinish;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;

/**
 * 产品↔表面处理 多对多仓储。
 *
 * <p>批量方法 {@link #findByProductIdIn(Collection)} 是避免 N+1 的关键：列表端点先拿到
 * 本页产品 id，一次查完它们的产品-表面处理关联，再按 productId 分组注入响应。
 *
 * <p>{@code @EntityGraph(attributePaths = "finish")}：组装响应时要读 {@code finish.code}，
 * 若不在同一次查询里联表取回 {@code SurfaceFinish}，每一行关联都会再触发一次查询（新的 N+1）。
 */
@Repository
public interface ProductFinishRepository extends JpaRepository<ProductFinish, Long> {

    /** 单产品的全部表面处理关联（按展示顺序，联表取回表面处理）。 */
    @EntityGraph(attributePaths = {"finish"})
    List<ProductFinish> findByProductIdOrderBySortOrderAsc(Long productId);

    /** 一批产品的全部表面处理关联（列表批量装载，联表取回表面处理，避免 N+1）。 */
    @EntityGraph(attributePaths = {"finish"})
    List<ProductFinish> findByProductIdIn(Collection<Long> productIds);

    /** 删除某产品的全部表面处理关联（改产品时重建；测试用的 create-drop 不生成 CASCADE，须显式删）。 */
    void deleteByProductId(Long productId);
}
