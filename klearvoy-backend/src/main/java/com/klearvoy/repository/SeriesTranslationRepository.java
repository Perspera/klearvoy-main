package com.klearvoy.repository;

import com.klearvoy.entity.SeriesTranslation;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;

/**
 * 系列翻译仓储。
 *
 * <p>批量方法 {@link #findBySeriesIdIn(Collection)} 是避免 N+1 的关键：列表端点先拿到本页
 * 系列 id，一次查完它们的全部翻译行，再按 seriesId 分组注入 {@code SeriesResponse}。
 */
@Repository
public interface SeriesTranslationRepository extends JpaRepository<SeriesTranslation, Long> {

    /** 单系列的全部语言行（详情、更新前的读回用）。 */
    List<SeriesTranslation> findBySeriesId(Long seriesId);

    /** 一批系列的全部语言行（列表批量装载，避免 N+1）。 */
    List<SeriesTranslation> findBySeriesIdIn(Collection<Long> seriesIds);

    /**
     * 删除某系列的全部翻译行。
     *
     * <p>删系列时**显式**调用：DDL 上有 {@code ON DELETE CASCADE}，但测试用的
     * {@code ddl-auto=create-drop} 不生成 CASCADE，不显式删会在测试里留下悬空引用
     * 或删除失败。显式删除保证 prod/test 行为一致。
     */
    void deleteBySeriesId(Long seriesId);
}
