package com.klearvoy.repository;

import com.klearvoy.entity.ProductImage;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;

/**
 * 产品图片仓储（复活的历史死表）。
 *
 * <p>批量方法 {@link #findByProductIdIn(Collection)} 是避免 N+1 的关键：列表端点先拿到
 * 本页产品 id，一次查完它们的全部图片，再按 productId 分组注入响应。
 */
@Repository
public interface ProductImageRepository extends JpaRepository<ProductImage, Long> {

    /** 单产品的全部图片（封面在前、再按展示顺序）。 */
    List<ProductImage> findByProductIdOrderByIsCoverDescSortOrderAsc(Long productId);

    /** 一批产品的全部图片（列表批量装载，避免 N+1）。 */
    List<ProductImage> findByProductIdIn(Collection<Long> productIds);

    /** 删除某产品的全部图片（改产品时重建；测试用的 create-drop 不生成 CASCADE，须显式删）。 */
    void deleteByProductId(Long productId);

    /**
     * 其它产品仍保存的图片路径，含已软删除、尚未彻底清除的产品。
     *
     * <p>不按 {@code deleted_at} 过滤：回收站里的产品 30 天内还要能恢复，它的图不能先被删掉。
     * 调用方用与删除 OSS 相同的规则把路径收成对象键后再比较——这里原样返回，避免两套规范化。
     */
    @Query("SELECT i.imagePath FROM ProductImage i WHERE i.product.id <> :productId")
    List<String> findImagePathsByProductIdNot(@Param("productId") Long productId);

    /**
     * 全部产品图片路径（原样返回，含已软删除、尚未彻底清除的产品）。
     * 仅在对象键没有文件名（罕见）时兜底；常规删除走 {@link #findImagePathsContaining}。
     */
    @Query("SELECT i.imagePath FROM ProductImage i")
    List<String> findAllImagePaths();

    /**
     * **删除前引用检查的候选集**（KV-44）：只返回路径里含指定文件名的行，调用方再按
     * {@code ProductService.toPublicBucketObjectKey} 收成对象键后精确比对。
     *
     * <p>不能每次删除都 `SELECT` 全表路径：文件库删任意文件（含 PDF）都会把全部产品图路径
     * 载入 JVM，文件库越大越慢且内存线性增长。文件名是对象键最后一段，同键的相对路径、
     * 本桶 URL、带查询串的 URL 都必然包含它，所以先按文件名收窄候选不会漏掉真实引用。
     *
     * <p>{@code needle} 由调用方用 {@code LikePattern.escape} 转义后传入。
     */
    @Query("SELECT i.imagePath FROM ProductImage i"
            + " WHERE i.imagePath LIKE CONCAT('%', :needle, '%') ESCAPE '!'")
    List<String> findImagePathsContaining(@Param("needle") String needle);
}
