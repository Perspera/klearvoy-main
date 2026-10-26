
package com.klearvoy.repository;

import com.klearvoy.entity.User;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface UserRepository extends JpaRepository<User, Long> {

    Optional<User> findByEmail(String email);

    boolean existsByEmail(String email);

    /**
     * 后台用户列表的关键词过滤（姓名/邮箱/公司，不分大小写）。
     *
     * <p>用户列表改为分页后，筛选必须下沉到 DB：此前前端对"已加载的全量列表"做本地过滤，
     * 分页后同样的写法只会过滤当前页——搜不到就等同于"没有这个用户"，是**静默的错答案**。
     * ESCAPE 配合服务层转义（OP-44）；转义符用 {@code '!'} 而非反斜杠（H2 上不可用，
     * 详见 {@code LikePattern} 类注释）。
     */
    @Query("SELECT u FROM User u "
            + "WHERE LOWER(u.email) LIKE LOWER(CONCAT('%', :kw, '%')) ESCAPE '!'"
            + "   OR LOWER(u.name) LIKE LOWER(CONCAT('%', :kw, '%')) ESCAPE '!'"
            + "   OR LOWER(COALESCE(u.company, '')) LIKE LOWER(CONCAT('%', :kw, '%')) ESCAPE '!'")
    Page<User> searchByKeyword(@Param("kw") String keyword, Pageable pageable);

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
}
