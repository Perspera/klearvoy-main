
package com.klearvoy.repository;

import com.klearvoy.entity.Series;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface SeriesRepository extends JpaRepository<Series, Long> {
    
    Optional<Series> findByName(String name);

    boolean existsByName(String name);

    Optional<Series> findBySlug(String slug);

    boolean existsBySlug(String slug);

    /** 更新时排除自己，避免"改成自己的 slug"被判为重复。 */
    boolean existsBySlugAndIdNot(String slug, Long id);
}
