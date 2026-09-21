
package com.klearvoy.repository;

import com.klearvoy.entity.Series;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;

/**
 * 系列仓储。
 *
 * <p>V9 起 {@code series.name} 列已删除，名称在 {@code series_translations}；故不再有
 * {@code findByName/existsByName}——唯一性是 {@code slug} 的职责。
 */
@Repository
public interface SeriesRepository extends JpaRepository<Series, Long> {

    Optional<Series> findBySlug(String slug);

    boolean existsBySlug(String slug);

    /** 更新时排除自己，避免"改成自己的 slug"被判为重复。 */
    boolean existsBySlugAndIdNot(String slug, Long id);

    /**
     * 旧链接兼容（设计文档 §3.4.1 S2）：按 {@code slug} 精确匹配，**或**按任一语言的**已校对**
     * 译文名精确匹配。
     *
     * <p>背景：V2 之前的历史外链 / 收藏用的是中文名当键（{@code /series/1条形}、
     * {@code /products?series=1条形}）。{@code name} 列删除后，中文名还在
     * {@code series_translations.zh.name}，故这里把"任一语言译文名"也纳入匹配——既覆盖
     * {@code 1条形} 这类旧中文键，也让 {@code /series/One-Bar} 这类英文名键可用。
     *
     * <p>只匹配 {@code review_status='reviewed'} 的译文：与公开读面（{@code /api/series}
     * 只回 reviewed）口径一致——draft（机翻待校对）对前台视为"不存在"，不应成为可解析的键。
     *
     * <p>不做大小写归一 / 模糊匹配（沿用现有口径：错链接靠 404 暴露）。
     */
    @Query("SELECT s FROM Series s"
            + " WHERE s.slug = :key"
            + " OR EXISTS (SELECT 1 FROM SeriesTranslation t"
            + "            WHERE t.series = s"
            + "              AND t.name = :key"
            + "              AND t.reviewStatus = com.klearvoy.common.ReviewStatus.REVIEWED)")
    Optional<Series> findBySlugOrTranslationName(@Param("key") String key);
}
