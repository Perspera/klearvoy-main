package com.klearvoy.repository;

import com.klearvoy.entity.SurfaceFinishTranslation;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;

/**
 * 表面处理翻译仓储。
 *
 * <p>批量方法 {@link #findByFinishIdIn(Collection)} 是避免 N+1 的关键：详情/列表先拿到
 * 表面处理 id，一次查完它们的全部翻译行，再按 finishId 分组注入响应。
 */
@Repository
public interface SurfaceFinishTranslationRepository extends JpaRepository<SurfaceFinishTranslation, Long> {

    /** 单表面处理的全部语言行。 */
    List<SurfaceFinishTranslation> findByFinishId(Long finishId);

    /** 一批表面处理的全部语言行（批量装载，避免 N+1）。 */
    List<SurfaceFinishTranslation> findByFinishIdIn(Collection<Long> finishIds);

    /** 删除某表面处理的全部翻译行（测试用的 ddl-auto=create-drop 不生成 CASCADE，须显式删）。 */
    void deleteByFinishId(Long finishId);
}
