package com.klearvoy.repository;

import com.klearvoy.entity.SurfaceFinish;
import org.springframework.stereotype.Repository;

import java.util.Optional;

/** 表面处理/颜色字典仓储。 */
@Repository
public interface SurfaceFinishRepository extends TaxonomyDictRepository<SurfaceFinish> {

    Optional<SurfaceFinish> findByCode(String code);
}
