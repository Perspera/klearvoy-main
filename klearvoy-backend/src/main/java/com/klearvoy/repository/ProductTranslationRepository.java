package com.klearvoy.repository;

import com.klearvoy.entity.ProductTranslation;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;

/**
 * 产品翻译仓储。
 *
 * <p>批量方法 {@link #findByProductIdIn(Collection)} 是避免 N+1 的关键：列表/搜索/导出
 * 先拿到本页产品 id，一次查完它们的全部翻译行，再按 productId 分组注入响应。
 */
@Repository
public interface ProductTranslationRepository extends JpaRepository<ProductTranslation, Long> {

    /** 单产品的全部语言行（管理端详情、更新前的读回用）。 */
    List<ProductTranslation> findByProductId(Long productId);

    /** 一批产品的全部语言行（列表/搜索/导出批量装载，避免 N+1）。 */
    List<ProductTranslation> findByProductIdIn(Collection<Long> productIds);

    /**
     * 删除某产品的全部翻译行。
     *
     * <p>删产品时**显式**调用：DDL 上有 {@code ON DELETE CASCADE}，但测试用的
     * {@code ddl-auto=create-drop} 不生成 CASCADE，不显式删会在测试里留下悬空引用
     * 或删除失败。显式删除保证 prod/test 行为一致。
     */
    void deleteByProductId(Long productId);
}
