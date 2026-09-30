package com.klearvoy.repository;

import com.klearvoy.entity.SurfaceFinish;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

/** 表面处理/颜色字典仓储。 */
@Repository
public interface SurfaceFinishRepository extends JpaRepository<SurfaceFinish, Long> {

    Optional<SurfaceFinish> findByCode(String code);

    boolean existsByCode(String code);

    /** 字典列表按展示顺序返回（sort_order 升序，并列用 id 兜底保证确定顺序）。 */
    List<SurfaceFinish> findAllByOrderBySortOrderAscIdAsc();
}
