package com.klearvoy.repository;

import com.klearvoy.entity.MaterialTranslation;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;

/**
 * 材质翻译仓储（materials 原只有单列中文，多语言内容住本表）。
 *
 * <p>批量方法 {@link #findByMaterialIdIn(Collection)} 用于"一批材质一次取完译文"，避免 N+1。
 */
@Repository
public interface MaterialTranslationRepository extends JpaRepository<MaterialTranslation, Long> {

    /** 单材质的全部语言行。 */
    List<MaterialTranslation> findByMaterialId(Long materialId);

    /** 一批材质的全部语言行（批量装载，避免 N+1）。 */
    List<MaterialTranslation> findByMaterialIdIn(Collection<Long> materialIds);

    /** 删除某材质的全部翻译行（测试用的 ddl-auto=create-drop 不生成 CASCADE，须显式删）。 */
    void deleteByMaterialId(Long materialId);
}
