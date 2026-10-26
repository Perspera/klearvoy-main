package com.klearvoy.repository;

import com.klearvoy.entity.ProductStyle;
import org.springframework.stereotype.Repository;

import java.util.Optional;

/** 风格系列字典仓储（注意：与结构系列 SeriesRepository 是两张不同的表）。 */
@Repository
public interface ProductStyleRepository extends TaxonomyDictRepository<ProductStyle> {

    Optional<ProductStyle> findByCode(String code);
}
