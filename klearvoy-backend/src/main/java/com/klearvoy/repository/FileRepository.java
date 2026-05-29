package com.klearvoy.repository;

import com.klearvoy.entity.File;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface FileRepository extends JpaRepository<File, Long> {

    List<File> findByBusinessType(String businessType);

    List<File> findByBusinessTypeAndBusinessId(String businessType, String businessId);

    Optional<File> findByFilePath(String filePath);

    @Query("SELECT f FROM File f WHERE f.uploaderId = :uploaderId ORDER BY f.createdAt DESC")
    List<File> findByUploaderId(Long uploaderId);
}
