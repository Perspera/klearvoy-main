package com.klearvoy.repository;

import com.klearvoy.entity.FileRecord;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface FileRepository extends JpaRepository<FileRecord, Long> {

    List<FileRecord> findByBusinessType(String businessType);

    Page<FileRecord> findByBusinessType(String businessType, Pageable pageable);

    List<FileRecord> findByBusinessTypeAndBusinessId(String businessType, String businessId);

    Page<FileRecord> findByBusinessTypeAndBusinessId(String businessType, String businessId, Pageable pageable);

    Optional<FileRecord> findByFilePath(String filePath);

    @Query("SELECT f FROM FileRecord f WHERE f.uploaderId = :uploaderId ORDER BY f.createdAt DESC")
    List<FileRecord> findByUploaderId(Long uploaderId);

    /**
     * 按原始文件名/存储文件名做不分页业务类型的模糊搜索（分页在 DB 层完成）。ESCAPE 配合服务层
     * 转义（OP-44）；转义符用 {@code '!'} 而非反斜杠（H2 上不可用，详见 {@code LikePattern} 类注释）。
     */
    @Query("SELECT f FROM FileRecord f "
            + "WHERE (LOWER(f.originalName) LIKE LOWER(CONCAT('%', :kw, '%')) ESCAPE '!'"
            + "    OR LOWER(f.fileName) LIKE LOWER(CONCAT('%', :kw, '%')) ESCAPE '!')")
    Page<FileRecord> searchByKeyword(@Param("kw") String keyword, Pageable pageable);

    /** 限定业务类型 + 关键字模糊搜索。ESCAPE 配合服务层转义（OP-44，转义符同 {@link #searchByKeyword}）。 */
    @Query("SELECT f FROM FileRecord f WHERE f.businessType = :type "
            + "  AND (LOWER(f.originalName) LIKE LOWER(CONCAT('%', :kw, '%')) ESCAPE '!'"
            + "    OR LOWER(f.fileName) LIKE LOWER(CONCAT('%', :kw, '%')) ESCAPE '!')")
    Page<FileRecord> searchByBusinessTypeAndKeyword(@Param("type") String businessType,
                                                    @Param("kw") String keyword,
                                                    Pageable pageable);
}
