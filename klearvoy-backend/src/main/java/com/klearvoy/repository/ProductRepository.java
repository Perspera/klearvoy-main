package com.klearvoy.repository;

import com.klearvoy.entity.Product;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

/**
 * OP-49：列表/详情/导出路径的 fromEntity 都会访问 LAZY 的 product.series——
 * 此前靠 OSIV 逐条触发 series 查询（每页 N+1；CSV 导出全表 N+1）。
 * 相关查询统一加 @EntityGraph 联表取回 series，显式消除 N+1。
 */
@Repository
public interface ProductRepository extends JpaRepository<Product, Long> {

    @Override
    @EntityGraph(attributePaths = "series")
    Optional<Product> findById(Long id);

    @Override
    @EntityGraph(attributePaths = "series")
    List<Product> findAll();

    @Override
    @EntityGraph(attributePaths = "series")
    Page<Product> findAll(Pageable pageable);

    @EntityGraph(attributePaths = "series")
    Optional<Product> findByCompanyCode(String companyCode);

    boolean existsByCompanyCode(String companyCode);

    @EntityGraph(attributePaths = "series")
    Page<Product> findByStatus(String status, Pageable pageable);

    @EntityGraph(attributePaths = "series")
    Page<Product> findByMaterial(String material, Pageable pageable);

    @EntityGraph(attributePaths = "series")
    Page<Product> findByInstallationMethod(String installationMethod, Pageable pageable);

    /** ESCAPE 配合服务层转义（OP-44）：%/_/反斜杠按字面量匹配，防 `%%%` 全表扫描放大。 */
    @EntityGraph(attributePaths = "series")
    @Query("SELECT p FROM Product p WHERE p.nameCn LIKE CONCAT('%', :keyword, '%') ESCAPE '\\'"
            + " OR p.nameEn LIKE CONCAT('%', :keyword, '%') ESCAPE '\\'"
            + " OR p.companyCode LIKE CONCAT('%', :keyword, '%') ESCAPE '\\'")
    Page<Product> searchByKeyword(@Param("keyword") String keyword, Pageable pageable);

    @EntityGraph(attributePaths = "series")
    List<Product> findBySeriesId(Long seriesId);

    /**
     * OP-71：详情页"相关产品"此前靠 findAll(size=500) 拉全量再内存按 seriesId 过滤——
     * 产品数超 500 后同系列推荐静默变少。改为按 seriesId 分页查询，DB 只返回需要的条数。
     * 同 seriesId 的产品按 createdAt desc 排序（与公开列表默认一致），由调用方传入 Pageable。
     */
    @EntityGraph(attributePaths = "series")
    Page<Product> findBySeriesId(Long seriesId, Pageable pageable);
}
