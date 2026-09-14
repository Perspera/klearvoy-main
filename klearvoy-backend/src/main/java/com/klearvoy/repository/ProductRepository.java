
package com.klearvoy.repository;

import com.klearvoy.entity.Product;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface ProductRepository extends JpaRepository<Product, Long> {
    
    Optional<Product> findByCompanyCode(String companyCode);
    
    boolean existsByCompanyCode(String companyCode);
    
    Page<Product> findByStatus(String status, Pageable pageable);
    
    Page<Product> findByMaterial(String material, Pageable pageable);
    
    Page<Product> findByInstallationMethod(String installationMethod, Pageable pageable);
    
    /** ESCAPE 配合服务层转义（OP-44）：%/_/反斜杠按字面量匹配，防 `%%%` 全表扫描放大。 */
    @Query("SELECT p FROM Product p WHERE p.nameCn LIKE CONCAT('%', :keyword, '%') ESCAPE '\\'"
            + " OR p.nameEn LIKE CONCAT('%', :keyword, '%') ESCAPE '\\'"
            + " OR p.companyCode LIKE CONCAT('%', :keyword, '%') ESCAPE '\\'")
    Page<Product> searchByKeyword(@Param("keyword") String keyword, Pageable pageable);
    
    List<Product> findBySeriesId(Long seriesId);
}
