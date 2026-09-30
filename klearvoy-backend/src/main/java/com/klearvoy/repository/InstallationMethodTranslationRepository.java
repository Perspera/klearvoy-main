package com.klearvoy.repository;

import com.klearvoy.entity.InstallationMethodTranslation;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;

/**
 * 安装方式翻译仓储（installation_methods 原只有单列中文，多语言内容住本表）。
 *
 * <p>批量方法 {@link #findByMethodIdIn(Collection)} 用于"一批安装方式一次取完译文"，避免 N+1。
 */
@Repository
public interface InstallationMethodTranslationRepository extends JpaRepository<InstallationMethodTranslation, Long> {

    /** 单安装方式的全部语言行。 */
    List<InstallationMethodTranslation> findByMethodId(Long methodId);

    /** 一批安装方式的全部语言行（批量装载，避免 N+1）。 */
    List<InstallationMethodTranslation> findByMethodIdIn(Collection<Long> methodIds);

    /** 删除某安装方式的全部翻译行（测试用的 ddl-auto=create-drop 不生成 CASCADE，须显式删）。 */
    void deleteByMethodId(Long methodId);
}
