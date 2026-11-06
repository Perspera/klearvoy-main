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
     * 文件库删除前用它判断「这个 OSS 对象是否仍被某张产品图引用」（KV-27）；
     * 调用方必须走与删除相同的 {@code ProductService.toPublicBucketObjectKey} 再比较。
     */
    @Query("SELECT i.imagePath FROM ProductImage i")
    List<String> findAllImagePaths();
}
