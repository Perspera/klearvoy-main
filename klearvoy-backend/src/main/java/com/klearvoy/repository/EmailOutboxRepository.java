package com.klearvoy.repository;

import com.klearvoy.entity.EmailOutbox;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;
import java.util.List;

public interface EmailOutboxRepository extends JpaRepository<EmailOutbox, Long> {

    boolean existsByDedupeKey(String dedupeKey);

    long countByStatus(String status);

    @Query("SELECT e FROM EmailOutbox e WHERE e.status = :status AND e.nextAttemptAt <= :now")
    List<EmailOutbox> findDue(@Param("status") String status,
                              @Param("now") LocalDateTime now,
                              Pageable pageable);
}
