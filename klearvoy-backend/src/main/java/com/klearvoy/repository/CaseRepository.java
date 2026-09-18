package com.klearvoy.repository;

import com.klearvoy.entity.CaseEntity;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface CaseRepository extends JpaRepository<CaseEntity, Long> {

    Page<CaseEntity> findAllByOrderBySortOrderAscCreatedAtDesc(Pageable pageable);

    List<CaseEntity> findByStatusOrderBySortOrderAscCreatedAtDesc(String status);

    /**
     * 前台单条读取（OP-09）：按 id 取**且**限定状态。理由同 {@code NewsRepository#findByIdAndStatus}：
     * 把"只看已发布"写进查询名，草稿就不会因为某处忘了判状态而从详情接口漏出去。
     */
    Optional<CaseEntity> findByIdAndStatus(Long id, String status);
}
