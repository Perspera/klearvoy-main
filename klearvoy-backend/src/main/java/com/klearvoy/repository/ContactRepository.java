package com.klearvoy.repository;

import com.klearvoy.entity.Contact;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

@Repository
public interface ContactRepository extends JpaRepository<Contact, Long> {

    Page<Contact> findByStatus(String status, Pageable pageable);

    /**
     * KV-17：按姓名/邮箱/公司搜索。列长 name=100、email/company=255，上限在服务层拒绝。
     * 关键字已经 {@code LikePattern.escape} + 小写，SQL 侧只看 LOWER。
     */
    @Query("SELECT c FROM Contact c WHERE LOWER(c.name) LIKE :keyword ESCAPE '!'"
            + " OR LOWER(c.email) LIKE :keyword ESCAPE '!'"
            + " OR LOWER(c.company) LIKE :keyword ESCAPE '!'")
    Page<Contact> searchByKeyword(@Param("keyword") String keyword, Pageable pageable);

    /** 状态 + 关键字同时生效（联系人页的状态 Tab 与搜索框）。 */
    @Query("SELECT c FROM Contact c WHERE c.status = :status AND ("
            + "LOWER(c.name) LIKE :keyword ESCAPE '!'"
            + " OR LOWER(c.email) LIKE :keyword ESCAPE '!'"
            + " OR LOWER(c.company) LIKE :keyword ESCAPE '!')")
    Page<Contact> searchByStatusAndKeyword(@Param("status") String status,
                                           @Param("keyword") String keyword,
                                           Pageable pageable);

    /** KV-20：近 N 个月每月新增联系记录。 */
    @Query("SELECT function('year', c.createdAt), function('month', c.createdAt), COUNT(c) FROM Contact c"
            + " WHERE c.createdAt >= :from"
            + " GROUP BY function('year', c.createdAt), function('month', c.createdAt)")
    java.util.List<Object[]> countMonthly(@Param("from") java.time.LocalDateTime from);
}
