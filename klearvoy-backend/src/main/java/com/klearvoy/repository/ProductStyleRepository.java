package com.klearvoy.repository;

import com.klearvoy.entity.ProductStyle;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

/** 风格系列字典仓储（注意：与结构系列 SeriesRepository 是两张不同的表）。 */
@Repository
public interface ProductStyleRepository extends JpaRepository<ProductStyle, Long> {

    Optional<ProductStyle> findByCode(String code);

    boolean existsByCode(String code);

    /** 字典列表按展示顺序返回（sort_order 升序，并列用 id 兜底保证确定顺序）。 */
    List<ProductStyle> findAllByOrderBySortOrderAscIdAsc();
}
