package com.klearvoy.repository;

import com.klearvoy.entity.ProductMaterial;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;

/**
 * 产品↔材质 多对多仓储。
 *
 * <p>批量方法 {@link #findByProductIdIn(Collection)} 是避免 N+1 的关键：列表端点先拿到
 * 本页产品 id，一次查完它们的产品-材质关联，再按 productId 分组注入响应。
 *
 * <p>{@code @EntityGraph(attributePaths = "material")}：组装响应时要读 {@code material.code/name}，
 * 若不在同一次查询里联表取回 {@code Material}，每一行关联都会再触发一次查询（新的 N+1）。
 * 这里是 ManyToOne（至多一行），不会造成集合 fetch 的内存分页问题。
 */
@Repository
public interface ProductMaterialRepository extends JpaRepository<ProductMaterial, Long> {

    /** 单产品的全部材质关联（按展示顺序，联表取回材质）。 */
    @EntityGraph(attributePaths = {"material"})
    List<ProductMaterial> findByProductIdOrderBySortOrderAsc(Long productId);

    /** 一批产品的全部材质关联（列表批量装载，联表取回材质，避免 N+1）。 */
    @EntityGraph(attributePaths = {"material"})
    List<ProductMaterial> findByProductIdIn(Collection<Long> productIds);

    /** 删除某产品的全部材质关联（改产品时重建；测试用的 create-drop 不生成 CASCADE，须显式删）。 */
    void deleteByProductId(Long productId);
}
