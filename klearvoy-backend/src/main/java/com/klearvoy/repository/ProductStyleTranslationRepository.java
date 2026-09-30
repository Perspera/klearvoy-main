package com.klearvoy.repository;

import com.klearvoy.entity.ProductStyleTranslation;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;

/**
 * 风格系列翻译仓储。
 *
 * <p>批量方法 {@link #findByStyleIdIn(Collection)} 是避免 N+1 的关键：列表端点先拿到
 * 本页风格 id，一次查完它们的全部翻译行，再按 styleId 分组注入响应。
 */
@Repository
public interface ProductStyleTranslationRepository extends JpaRepository<ProductStyleTranslation, Long> {

    /** 单风格的全部语言行（详情、更新前的读回用）。 */
    List<ProductStyleTranslation> findByStyleId(Long styleId);

    /** 一批风格的全部语言行（列表批量装载，避免 N+1）。 */
    List<ProductStyleTranslation> findByStyleIdIn(Collection<Long> styleIds);

    /** 删除某风格的全部翻译行（测试用的 ddl-auto=create-drop 不生成 CASCADE，须显式删）。 */
    void deleteByStyleId(Long styleId);
}
