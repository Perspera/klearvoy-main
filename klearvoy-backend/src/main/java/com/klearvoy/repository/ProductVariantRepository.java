package com.klearvoy.repository;

import com.klearvoy.entity.ProductVariant;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;

/**
 * 产品变体/SKU 仓储。
 *
 * <p>批量方法 {@link #findByProductIdIn(Collection)} 是避免 N+1 的关键：列表端点先拿到
 * 本页产品 id，一次查完它们的全部变体，再按 productId 分组注入响应。
 */
@Repository
public interface ProductVariantRepository extends JpaRepository<ProductVariant, Long> {

    /** 单产品的全部变体（按展示顺序）。 */
    List<ProductVariant> findByProductIdOrderBySortOrderAsc(Long productId);

    /** 一批产品的全部变体（列表批量装载，避免 N+1）。 */
    List<ProductVariant> findByProductIdIn(Collection<Long> productIds);

    /** 删除某产品的全部变体（改产品时重建；测试用的 create-drop 不生成 CASCADE，须显式删）。 */
    void deleteByProductId(Long productId);

    /** 变体级安装方式引用数（含软删除产品的变体）。与产品级计数一起构成删除守卫（KV-33）。 */
    long countByInstallMethodCode(String installMethodCode);
}
