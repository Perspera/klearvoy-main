package com.klearvoy.repository;

import com.klearvoy.entity.CaseTranslation;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;

/**
 * 案例翻译仓储。
 *
 * <p>批量方法 {@link #findByCaseIdIn(Collection)} 是避免 N+1 的关键（同
 * {@code NewsTranslationRepository}）。
 *
 * <p><b>为什么这里用 {@code @Query} 而不是派生方法名</b>：案例实体的持有字段叫 {@code caseEntity}
 * （{@code case} 是 Java 关键字，不能作字段名），而 Spring Data 的派生查询按**字段名**解析路径：
 * {@code findByCaseId} 会被解析成属性 {@code caseId}（不存在），随后尝试切分为 {@code case} + {@code id}
 * 也失败（没有名为 {@code case} 的属性）——启动时直接抛
 * {@code PropertyReferenceException: No property 'caseId' found for type 'CaseTranslation'}，整个上下文起不来。
 * 新闻（字段 {@code news}）、产品（{@code product}）、系列（{@code series}）三张表恰好字段名与实体名
 * 同形，派生方法名能解析，所以只有本仓储需要显式 JPQL。这里保留 {@code findByCaseId} 这一对外名字，
 * 让四张翻译表的仓储 API 保持一致（调用方不感知 {@code caseEntity} 这个内部命名）。
 */
@Repository
public interface CaseTranslationRepository extends JpaRepository<CaseTranslation, Long> {

    /** 单个案例的全部语言行。 */
    @Query("select t from CaseTranslation t where t.caseEntity.id = :caseId")
    List<CaseTranslation> findByCaseId(@Param("caseId") Long caseId);

    /** 一批案例的全部语言行（列表批量装载，避免 N+1）。 */
    @Query("select t from CaseTranslation t where t.caseEntity.id in :caseIds")
    List<CaseTranslation> findByCaseIdIn(@Param("caseIds") Collection<Long> caseIds);

    /**
     * 删除某案例的全部翻译行。删案例时**显式**调用：DDL 有 {@code ON DELETE CASCADE}，
     * 但测试用 {@code ddl-auto=create-drop} 不生成 CASCADE，显式删除保证 prod/test 行为一致。
     *
     * <p>派生删除方法同样解析不了 {@code caseId}（理由见类注释），故用 {@code @Modifying} + JPQL。
     * 调用方（{@code CaseService#delete}）在 {@code @Transactional} 内，满足 {@code @Modifying} 的事务要求。
     */
    @Modifying
    @Query("delete from CaseTranslation t where t.caseEntity.id = :caseId")
    void deleteByCaseId(@Param("caseId") Long caseId);
}
