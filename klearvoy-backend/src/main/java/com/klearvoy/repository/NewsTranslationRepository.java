package com.klearvoy.repository;

import com.klearvoy.entity.NewsTranslation;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;

/**
 * 新闻翻译仓储。
 *
 * <p>批量方法 {@link #findByNewsIdIn(Collection)} 是避免 N+1 的关键：列表端点先拿到本页新闻 id，
 * 一次查完它们的全部翻译行，再按 newsId 分组注入 {@code NewsResponse}。
 */
@Repository
public interface NewsTranslationRepository extends JpaRepository<NewsTranslation, Long> {

    /** 单条新闻的全部语言行（详情、更新前的读回用）。 */
    List<NewsTranslation> findByNewsId(Long newsId);

    /** 一批新闻的全部语言行（列表批量装载，避免 N+1）。 */
    List<NewsTranslation> findByNewsIdIn(Collection<Long> newsIds);

    /**
     * 删除某新闻的全部翻译行。
     *
     * <p>删新闻时**显式**调用：DDL 上有 {@code ON DELETE CASCADE}，但测试用的
     * {@code ddl-auto=create-drop} 不生成 CASCADE，不显式删会在测试里留下悬空引用或删除失败。
     */
    void deleteByNewsId(Long newsId);
}
