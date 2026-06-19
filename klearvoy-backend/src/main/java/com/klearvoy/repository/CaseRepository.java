package com.klearvoy.repository;

import com.klearvoy.entity.CaseEntity;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface CaseRepository extends JpaRepository<CaseEntity, Long> {

    Page<CaseEntity> findAllByOrderBySortOrderAscCreatedAtDesc(Pageable pageable);

    List<CaseEntity> findByStatusOrderBySortOrderAscCreatedAtDesc(String status);
}
