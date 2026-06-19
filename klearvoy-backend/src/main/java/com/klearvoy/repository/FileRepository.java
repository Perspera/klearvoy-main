package com.klearvoy.repository;

import com.klearvoy.entity.FileRecord;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface FileRepository extends JpaRepository<FileRecord, Long> {

    List<FileRecord> findByBusinessType(String businessType);

    Page<FileRecord> findByBusinessType(String businessType, Pageable pageable);

    List<FileRecord> findByBusinessTypeAndBusinessId(String businessType, String businessId);

    Optional<FileRecord> findByFilePath(String filePath);

    @Query("SELECT f FROM FileRecord f WHERE f.uploaderId = :uploaderId ORDER BY f.createdAt DESC")
    List<FileRecord> findByUploaderId(Long uploaderId);
}
