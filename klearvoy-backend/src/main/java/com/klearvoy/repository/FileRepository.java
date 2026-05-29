
package com.klearvoy.repository;

import com.klearvoy.entity.File;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface FileRepository extends JpaRepository&lt;File, Long&gt; {

    List&lt;File&gt; findByBusinessType(String businessType);

    List&lt;File&gt; findByBusinessTypeAndBusinessId(String businessType, String businessId);

    Optional&lt;File&gt; findByFilePath(String filePath);

    @Query("SELECT f FROM File f WHERE f.uploaderId = :uploaderId ORDER BY f.createdAt DESC")
    List&lt;File&gt; findByUploaderId(Long uploaderId);
}
