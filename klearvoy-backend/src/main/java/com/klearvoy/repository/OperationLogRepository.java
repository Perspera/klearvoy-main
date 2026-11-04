package com.klearvoy.repository;

import com.klearvoy.entity.OperationLog;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;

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

    // ==================== 归档（V22，12 个月保留期） ====================
    // 用 nativeQuery 直接操作 operation_logs_archive：它是 `CREATE TABLE ... LIKE` 的产物，
    // 刻意不建 JPA 实体——归档表不需要被业务读写，建实体只会多一个要维护的映射。

    /** 取一批过期记录的 id（按 id 升序，便于分批推进）。 */
    @Query(value = "SELECT id FROM operation_logs WHERE created_at < :cutoff ORDER BY id LIMIT :limit",
            nativeQuery = true)
    List<Long> findExpiredIds(@Param("cutoff") java.time.LocalDateTime cutoff,
                              @Param("limit") int limit);

    /**
     * 还剩多少条过期记录（只读）。
     *
     * <p>只用于「本轮已达上限」时给运维一个"还要几轮"的量级，不参与归档决策；
     * 与 {@link #findExpiredIds} 之间可能有新数据插入，数值只是近似。
     */
    long countByCreatedAtBefore(java.time.LocalDateTime cutoff);

    /** 把指定 id 的记录复制到归档表。列顺序与 operation_logs 的 DDL 顺序一致。 */
    @Modifying
    @Query(value = "INSERT INTO operation_logs_archive "
            + "(id, action, created_at, detail, ip, operator_id, operator_name, target_id, target_name, target_type) "
            + "SELECT id, action, created_at, detail, ip, operator_id, operator_name, target_id, target_name, target_type "
            + "FROM operation_logs WHERE id IN (:ids)", nativeQuery = true)
    int archiveByIds(@Param("ids") List<Long> ids);

    /**
     * 删除已归档的源记录。
     *
     * <p>⚠️ 按 **id 集合**删，而不是再按时间删一次：两次条件之间可能有新数据插入，
     * 按时间重删会把「刚插入但还没归档」的记录一起删掉。
     */
    @Modifying
    @Query(value = "DELETE FROM operation_logs WHERE id IN (:ids)", nativeQuery = true)
    int deleteByIds(@Param("ids") List<Long> ids);
}
