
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
    
    @Query("SELECT p FROM Product p WHERE p.nameCn LIKE %:keyword% OR p.nameEn LIKE %:keyword% OR p.companyCode LIKE %:keyword%")
    Page<Product> searchByKeyword(@Param("keyword") String keyword, Pageable pageable);
    
    List<Product> findBySeriesId(Long seriesId);
}
