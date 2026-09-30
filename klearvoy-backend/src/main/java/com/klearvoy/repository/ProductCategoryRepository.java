package com.klearvoy.repository;

import com.klearvoy.entity.ProductCategory;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

/** 产品类目字典仓储。 */
@Repository
public interface ProductCategoryRepository extends JpaRepository<ProductCategory, Long> {

    Optional<ProductCategory> findByCode(String code);

    boolean existsByCode(String code);

    /** 字典列表按展示顺序返回（sort_order 升序，并列用 id 兜底保证确定顺序）。 */
    List<ProductCategory> findAllByOrderBySortOrderAscIdAsc();
}
