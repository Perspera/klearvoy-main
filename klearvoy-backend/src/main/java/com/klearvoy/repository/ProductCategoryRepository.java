package com.klearvoy.repository;

import com.klearvoy.entity.ProductCategory;
import org.springframework.stereotype.Repository;

import java.util.Optional;

/** 产品类目字典仓储。{@code existsByCode} / 排序查询的公共形状见 {@link TaxonomyDictRepository}。 */
@Repository
public interface ProductCategoryRepository extends TaxonomyDictRepository<ProductCategory> {

    Optional<ProductCategory> findByCode(String code);
}
