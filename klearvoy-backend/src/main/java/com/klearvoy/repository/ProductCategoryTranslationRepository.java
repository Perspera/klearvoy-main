package com.klearvoy.repository;

import com.klearvoy.entity.ProductCategoryTranslation;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;

/**
 * 类目翻译仓储。
 *
 * <p>批量方法 {@link #findByCategoryIdIn(Collection)} 是避免 N+1 的关键：列表端点先拿到
 * 本页类目 id，一次查完它们的全部翻译行，再按 categoryId 分组注入响应。
 */
@Repository
public interface ProductCategoryTranslationRepository extends JpaRepository<ProductCategoryTranslation, Long> {

    /** 单类目的全部语言行（详情、更新前的读回用）。 */
    List<ProductCategoryTranslation> findByCategoryId(Long categoryId);

    /** 一批类目的全部语言行（列表批量装载，避免 N+1）。 */
    List<ProductCategoryTranslation> findByCategoryIdIn(Collection<Long> categoryIds);

    /** 删除某类目的全部翻译行（测试用的 ddl-auto=create-drop 不生成 CASCADE，须显式删）。 */
    void deleteByCategoryId(Long categoryId);
}
