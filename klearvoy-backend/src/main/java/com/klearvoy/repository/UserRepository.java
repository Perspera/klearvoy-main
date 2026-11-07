
package com.klearvoy.repository;

import com.klearvoy.entity.User;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

@Repository
public interface UserRepository extends JpaRepository<User, Long> {

    Optional<User> findByEmail(String email);

    boolean existsByEmail(String email);

    /**
     * 后台用户列表：审核状态与关键词都在这一条查询里，分页之前就滤完。
     *
     * <p>{@code status} 只接受服务层归一后的 {@code all} / {@code pending} / {@code enabled}。
     * {@code pending} 与 {@link #countPendingApproval()} 同一口径：{@code enabled} 为 false
     * 或 NULL 都算待审核。NULL 今天被 DDL 挡住，写进来是为了别让两条查询以后各说各话。
     * 传进别的字符串时三个分支都不成立，结果是空页，而不是退回全表。
     *
     * <p>{@code kw} 为空串表示不按关键词收窄。非空时按姓名/邮箱/公司过滤（不分大小写）。
     * 用户列表改为分页后，筛选必须下沉到 DB：此前前端对已加载的当前页做本地过滤，
     * 搜不到或「这一页没有待审核的」就等同于没有这个人，是静默的错答案。
     * ESCAPE 配合服务层转义（OP-44）；转义符用 {@code '!'} 而非反斜杠（H2 上不可用，
     * 详见 {@code LikePattern} 类注释）。
     */
    @Query("SELECT u FROM User u "
            + "WHERE (:status = 'all' "
            + "    OR (:status = 'pending' AND (u.enabled IS NULL OR u.enabled = false)) "
            + "    OR (:status = 'enabled' AND u.enabled = true)) "
            + "AND (:kw = '' "
            + "    OR LOWER(u.email) LIKE LOWER(CONCAT('%', :kw, '%')) ESCAPE '!' "
            + "    OR LOWER(u.name) LIKE LOWER(CONCAT('%', :kw, '%')) ESCAPE '!' "
            + "    OR LOWER(COALESCE(u.company, '')) LIKE LOWER(CONCAT('%', :kw, '%')) ESCAPE '!')")
    Page<User> findForAdminList(@Param("status") String status,
                                @Param("kw") String keyword,
                                Pageable pageable);

    /** KV-20：近 N 个月每月新增注册用户。 */
    @Query("SELECT function('year', u.createdAt), function('month', u.createdAt), COUNT(u) FROM User u"
            + " WHERE u.createdAt >= :from"
            + " GROUP BY function('year', u.createdAt), function('month', u.createdAt)")
    java.util.List<Object[]> countMonthly(@Param("from") java.time.LocalDateTime from);

    /**
     * 待审核用户数（OP-127）：{@code enabled=false} 即"注册后还没被启用"。
     *
     * <p><b>为什么把 {@code IS NULL} 也数进来</b>：当前 DDL（{@code V1__baseline.sql:217}）与实体
     * （{@code User.java:66-67}）**都**保证 {@code enabled} 非空，所以这一条**今天不会命中任何行**——
     * 它不是修 bug，是**防回归**。写 {@code IS NULL OR = false} 的成本为零，而一旦将来出现
     * "列被重建 / 迁移漏回填 / 手工改库"导致 NULL，派生查询 {@code enabled = false} 会**静默漏掉**这些行
     * （SQL 里 NULL 不参与等值比较），表现为"后台显示 0 条待审核、实际有人登不进来"。
     * 口径与 {@code AuthService} 读开关时一致：**把不确定的状态算作待办，而不是算作已完成**。
     */
    @Query("SELECT COUNT(u) FROM User u WHERE u.enabled IS NULL OR u.enabled = false")
    long countPendingApproval();

    /**
     * 可用管理员计数（R-04）：{@code role='ADMIN'} 且 {@code enabled=true} 的行数。
     *
     * <p><b>为什么必须把 {@code enabled} 算进去</b>：被禁用的管理员登不进来
     * （{@code JwtAuthenticationFilter:58} 每请求拒一次），在"还有没有人能管后台"这个问题上
     * 它不是可用答案。只数 {@code role='ADMIN'} 会让"1 个在用 + 1 个已禁用"看起来像 2 个，
     * 于是放过"把在用的那个降级"——而那恰好是这条不变量要拦的事。
     *
     * <p>派生查询 {@code EnabledTrue} 生成 {@code enabled = true}，NULL 行不计入（NULL 在等值
     * 比较里不成立）。口径与 {@link #countPendingApproval()} **相反**：那边把"不确定"算作待办，
     * 这边把"不确定"算作不可用。两处不矛盾——各自都是"哪种误判更危险"的答案：漏掉一个待审核
     * 用户会让人登不进来，把一个来路不清的 ADMIN 计入可用则会让系统失去最后一个真能登录的管理员。
     */
    long countByRoleAndEnabledTrue(String role);

    /**
     * 已启用的指定角色用户（OP-127 审核邮件的默认收件人）。
     *
     * <p>与 {@link #countByRoleAndEnabledTrue(String)} 同一口径：{@code enabled} 不是 true
     * 的管理员登不进来，不该再收到「有人等你审核」的信。
     */
    List<User> findByRoleAndEnabledTrue(String role);

    /**
     * 悲观写锁：锁住全部指定角色的用户行（含已禁用的），用于"最后一个可用管理员"不变量。
     *
     * <p><b>为什么需要锁而不是只 COUNT</b>：{@code countByRoleAndEnabledTrue} 是普通读，
     * 在 MySQL 的 REPEATABLE READ 下读的是事务建立快照时的数据。两个事务同时"禁用对方"时，
     * 各自先读到的都是 2 个可用管理员，随后各自落库，结果两个都被禁用、可用管理员归零。
     * 这里用 {@code SELECT ... FOR UPDATE} 把管理员集合锁住：并发事务会阻塞到前一个提交，
     * 且锁定读返回的是**最新已提交**的数据（不是旧快照），据此计数必然能看见对方已被禁用。
     *
     * <p><b>为什么返回值而不是 COUNT</b>：锁定读拿到的就是当下最新的一行行数据，直接在这份
     * 列表上统计 {@code enabled=true}，绕开"普通 COUNT 仍走旧快照"的问题。
     *
     * <p><b>锁粒度</b>：只锁 {@code role} 对应行（管理员通常个位数），不影响普通用户的
     * 注册、启用与列表查询；且调用方只在"目标本身是在用的管理员"时才会走到这里。
     *
     * <p>调用方必须在事务内（{@code @Transactional}），否则悲观锁无意义且会报
     * {@code TransactionRequiredException}。
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT u FROM User u WHERE u.role = :role")
    List<User> lockByRole(@Param("role") String role);
}
