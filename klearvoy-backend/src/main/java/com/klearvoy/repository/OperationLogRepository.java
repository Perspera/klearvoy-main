package com.klearvoy.repository;

import com.klearvoy.entity.OperationLog;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

@Repository
public interface OperationLogRepository extends JpaRepository<OperationLog, Long> {

    Page<OperationLog> findAllByOrderByCreatedAtDesc(Pageable pageable);

    Page<OperationLog> findByActionOrderByCreatedAtDesc(String action, Pageable pageable);

    Page<OperationLog> findByTargetTypeOrderByCreatedAtDesc(String targetType, Pageable pageable);

    Page<OperationLog> findByOperatorIdOrderByCreatedAtDesc(Long operatorId, Pageable pageable);

    @Query("SELECT o FROM OperationLog o WHERE " +
           "(:action IS NULL OR o.action = :action) AND " +
           "(:targetType IS NULL OR o.targetType = :targetType) " +
           "ORDER BY o.createdAt DESC")
    Page<OperationLog> findByFilters(
            @Param("action") String action,
            @Param("targetType") String targetType,
            Pageable pageable);
}
