
package com.klearvoy.service;

import com.klearvoy.common.LikePattern;
import com.klearvoy.common.QueryGuard;
import com.klearvoy.common.StableSort;
import com.klearvoy.dto.request.LoginRequest;
import com.klearvoy.dto.request.RegisterRequest;
import com.klearvoy.dto.response.LoginResponse;
import com.klearvoy.dto.response.UserResponse;
import com.klearvoy.entity.User;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.RateLimitException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.UserRepository;
import com.klearvoy.security.LoginRateLimiter;
import com.klearvoy.util.JwtUtils;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import lombok.extern.slf4j.Slf4j;

@Slf4j
@Service
public class AuthService {

    /** OP-51：限流键前缀，IP 维度与账号维度分开计数，互不覆盖。 */
    private static final String IP_KEY_PREFIX = "ip:";
    private static final String ACCOUNT_KEY_PREFIX = "account:";

    /**
     * A-08（架构评审）：注册审核开关的 key 与默认值。
     *
     * <p>默认值取 {@code "true"} 是**刻意**的——它必须与 {@link SystemSettingService}
     * 里 {@code registration_approval} 的种子值一致。若设置表里这一行被删掉（例如运维手工
     * 清理数据、或迁移脚本漏插），这里回落成 {@code "false"} 就等于**把待审核用户直接放行**，
     * 属静默的安全降级。回落值必须落在"更严"的一侧。
     */
    private static final String REGISTRATION_APPROVAL_KEY = "registration_approval";
    private static final String REGISTRATION_APPROVAL_DEFAULT = "true";

    /**
     * OP-125：生产标记，与 {@code JwtAuthenticationFilter} 读的是**同一个配置键**。
     *
     * <p>刻意复用而不是另立 {@code app.auth.expose-token}：两者描述的是同一件事
     * （"当前是否生产同域 HTTPS"），复用一个键就不可能出现
     * "Cookie 是 Secure 的、token 却还躺在响应体里"这种自相矛盾的组合。
     *
     * <p>注意环境变量名是 {@code APP_JWT_COOKIE_SECURE}，不是 {@code JWT_COOKIE_SECURE}——
     * 后者的映射见 {@code JwtAuthenticationFilter#setJwtCookie} 的注释（写错了是纯空操作）。
     */
    @Value("${app.jwt.cookie-secure:false}")
    private boolean cookieSecure;

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtUtils jwtUtils;
    private final AuthenticationManager authenticationManager;
    private final OperationLogService logService;
    private final LoginRateLimiter rateLimiter;
    private final SystemSettingService systemSettingService;

    public AuthService(UserRepository userRepository, PasswordEncoder passwordEncoder,
                      JwtUtils jwtUtils, AuthenticationManager authenticationManager,
                      OperationLogService logService, LoginRateLimiter rateLimiter,
                      SystemSettingService systemSettingService) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtUtils = jwtUtils;
        this.authenticationManager = authenticationManager;
        this.logService = logService;
        this.rateLimiter = rateLimiter;
        this.systemSettingService = systemSettingService;
    }

    /**
     * 注册。
     *
     * <p>A-08（架构评审）：`register` 原先把 {@code enabled=false} **硬编码**，而
     * {@code SystemSettingService} 里 {@code registration_approval}（"注册需审核"，BOOLEAN，
     * 默认 true）从建表起就**没有任何读取点**——后台设置页能改、改完不生效，是典型的**死开关**。
     * 更糟的是它是**对外公开承诺**：注册页向用户明示"注册后需管理员审核"，开关失效时承诺与行为脱节。
     *
     * <p>接线后语义：{@code registration_approval=true} → 落库为待审核（{@code enabled=false}，
     * 与旧行为一致）；{@code false} → 直接启用（{@code enabled=true}，即注册即可登录）。
     */
    public UserResponse register(RegisterRequest request) {
        if (userRepository.existsByEmail(request.getEmail())) {
            throw new BusinessException("EMAIL_ALREADY_EXISTS");
        }

        boolean needsApproval = isRegistrationApprovalRequired();

        User user = new User();
        user.setEmail(request.getEmail());
        user.setPassword(passwordEncoder.encode(request.getPassword()));
        user.setName(request.getName());
        user.setPhone(request.getPhone());
        user.setCompany(request.getCompany());
        user.setCountry(request.getCountry());
        user.setPosition(request.getPosition());
        user.setSourceChannel(request.getSource());
        user.setRole("USER");
        // A-08：由 registration_approval 设置决定，不再硬编码。
        // enabled=!needsApproval —— 需审核则落库为未启用，等待管理员在用户列表里启用。
        user.setEnabled(!needsApproval);

        User savedUser = userRepository.save(user);
        // OP-127：审计里**记下当时那个开关是什么**。
        // 否则事后看日志只知道"某人注册了"，看不出他为什么直接可登录 / 为什么在等审核——
        // 而这个开关是可被管理员随时改的，且改的是**行为**而不是某一条记录。
        // 出了"用户说他注册完就能进"这类争议时，唯一能回答的就是注册那一刻的快照。
        logService.log("REGISTER", "USER", savedUser.getId(), savedUser.getName(),
                "新用户注册：" + savedUser.getEmail()
                        + "；注册审核开关=" + needsApproval
                        + "（" + (needsApproval ? "落库为待审核，需管理员在用户列表启用" : "已直接启用，注册即可登录") + "）");
        return convertToUserResponse(savedUser);
    }

    /**
     * 读取"注册需审核"开关（A-08）。
     *
     * <p>取值口径：仅当值**明确等于** {@code "true"}（{@code Boolean.parseBoolean}，忽略大小写、
     * 去两端空白）才开启审核；{@code "false"} 与任何无法识别的取值都视为**不开启**。
     *
     * <p>但有一个例外必须单独处理：**空值按默认值（严）处理**。{@code getValue} 只在
     * **行不存在**时回落默认值，行存在但值为空串时会原样透出——若直接交给
     * {@code Boolean.parseBoolean("")} 会得到 {@code false}，等于把管理员手工改空的配置
     * 静默解释成"无需审核、直接放行"。宁可多审一次，也不要静默降级。
     */
    private boolean isRegistrationApprovalRequired() {
        String raw = systemSettingService.getValue(
                REGISTRATION_APPROVAL_KEY, REGISTRATION_APPROVAL_DEFAULT);
        if (raw == null || raw.isBlank()) {
            // 行缺失（getValue 已回落默认值）不会走到这里；能走到说明行存在但值为空/空白。
            // 不放行：宁可让管理员审核，也不要静默把待审核用户变成可直接登录。
            return Boolean.parseBoolean(REGISTRATION_APPROVAL_DEFAULT);
        }
        return Boolean.parseBoolean(raw.trim());
    }

    /**
     * 登录。
     *
     * <p><b>OP-125：prod 不回传 {@code accessToken}。</b>返回前按 {@link #cookieSecure}
     * 决定要不要把 token 放进响应体——生产为 {@code null}（被
     * {@code LoginResponse} 的 {@code @JsonInclude(NON_EMPTY)} 整键省略），dev 照旧下发。
     *
     * <p><b>但 token 本身照常签发</b>：它必须交给 {@code AuthController} 写进 httpOnly Cookie。
     * 若这里直接返回 {@code null}，controller 就拿不到 token、Cookie 也写不成，登录会静默失效。
     * 故新增 {@link #loginAndIssueToken} 作为内部通道，
     * {@link #login} 保持旧签名与旧语义（返回可用的 {@link LoginResponse}）供既有调用方使用。
     */
    public LoginResponse login(LoginRequest request) {
        LoginResult result = loginInternal(request);
        return new LoginResponse(result.tokenForCookie(), result.user());
    }

    /**
     * OP-125 新增入口：controller 用这个——既拿响应体（prod 无 token），也拿写 Cookie 用的 token。
     *
     * <p>把它和 {@link #login} 分开，是为了让「响应体里放不放 token」这件事**只由 service 决定**，
     * controller 不必读配置、也不必先读出 {@code accessToken} 再回头把它抹掉。
     */
    public LoginResult loginAndIssueToken(LoginRequest request) {
        return loginInternal(request);
    }

    /**
     * OP-125：一次登录的两个产物——<b>写 Cookie 用的真 token</b> 与 <b>要发给客户端的响应体</b>。
     *
     * <p>{@code tokenForCookie} 是敏感值，**只在 controller 里用于 {@code setJwtCookie}，
     * 不得进入任何被序列化的对象**。响应体里带不带它由 {@link #cookieSecure} 决定。
     */
    public record LoginResult(String tokenForCookie, LoginResponse response, UserResponse user) {

        /** 登录成功后要写进 httpOnly Cookie 的 JWT（永不回传客户端）。 */
        @Override
        public String tokenForCookie() {
            return tokenForCookie;
        }
    }

    private LoginResult loginInternal(LoginRequest request) {
        String ipKey = IP_KEY_PREFIX + getClientIp();
        String accountKey = accountKey(request.getEmail());

        // OP-51：IP + 账号双维度计数。只按 IP 计数的缺口是：攻击者用代理池对**同一个账号**
        // 慢速撞库，每个 IP 都不到阈值。账号维度 5 次失败同样锁 15 分钟——会短暂影响该账号
        // 本人，属有意取舍（先挡撞库；锁定期短，且管理员可代重置密码）。
        long lockoutSeconds = rateLimiter.checkAllowed(ipKey);
        if (lockoutSeconds == 0 && accountKey != null) {
            lockoutSeconds = rateLimiter.checkAllowed(accountKey);
        }
        if (lockoutSeconds > 0) {
            throw new RateLimitException("请求过于频繁，请稍后重试", lockoutSeconds);
        }

        try {
            Authentication authentication = authenticationManager.authenticate(
                    new UsernamePasswordAuthenticationToken(request.getEmail(), request.getPassword())
            );

            SecurityContextHolder.getContext().setAuthentication(authentication);
            User user = (User) authentication.getPrincipal();

            // OP-33：签发携带撤销版本号，改密后旧版本 token 被 filter 拒绝
            String jwt = jwtUtils.generateTokenWithRole(user, user.getRole(), user.getTokenVersion());

            // Clear rate limit on success
            rateLimiter.clear(ipKey);
            if (accountKey != null) {
                rateLimiter.clear(accountKey);
            }

            logService.log("LOGIN", "USER", user.getId(), user.getName(),
                    "用户登录：" + user.getEmail());

            UserResponse userResponse = convertToUserResponse(user);
            // OP-125：生产不回传 token；dev 保留，供本地跨端口用 localStorage Bearer 兜底。
            String tokenInBody = cookieSecure ? null : jwt;
            return new LoginResult(jwt, new LoginResponse(tokenInBody, userResponse), userResponse);
        } catch (BadCredentialsException e) {
            rateLimiter.recordFailure(ipKey);
            if (accountKey != null) {
                rateLimiter.recordFailure(accountKey);
            }
            throw e;
        }
    }

    /**
     * 账号维度限流键：邮箱归一化（去空白 + 小写）后加前缀，避免 {@code A@x.com} 与 {@code a@x.com}
     * 被当成两个账号绕开计数。邮箱为空时返回 {@code null}（只按 IP 计数，认证本身会失败）。
     */
    private String accountKey(String email) {
        if (email == null || email.isBlank()) {
            return null;
        }
        return ACCOUNT_KEY_PREFIX + email.trim().toLowerCase(java.util.Locale.ROOT);
    }

    private String getClientIp() {
        try {
            ServletRequestAttributes attrs = (ServletRequestAttributes) RequestContextHolder.getRequestAttributes();
            if (attrs != null) {
                HttpServletRequest request = attrs.getRequest();
                // 优先取反向代理（Nginx）强制覆盖的 X-Real-IP；X-Forwarded-For 首值在直连 8080 时可被伪造
                String ip = request.getHeader("X-Real-IP");
                if (ip != null && !ip.isBlank()) return ip.trim();
                ip = request.getHeader("X-Forwarded-For");
                if (ip != null && !ip.isBlank()) return ip.split(",")[0].trim();
                return request.getRemoteAddr();
            }
        } catch (Exception ignored) {}
        return "unknown";
    }

    public UserResponse getCurrentUser() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()) {
            throw new ResourceNotFoundException("用户未登录");
        }

        User user = (User) authentication.getPrincipal();
        return convertToUserResponse(user);
    }

    public UserResponse getUserById(Long id) {
        User user = userRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("用户", "id", id));
        return convertToUserResponse(user);
    }

    /**
     * 用户列表（OP-49 遗留：此前 {@code findAll()} 一次性返回全表）。
     *
     * <p>排序与其余后台列表口径一致（{@code createdAt} 倒序）——分页必须有**确定**的顺序，
     * 否则翻页时同一行可能重复出现或被跳过。
     *
     * <p>⚠️ 这里原来写着"此处 {@code createdAt} 由 {@code @PrePersist} 写入，同一微秒内创建的
     * 并列概率可忽略"——**那句是错的，已删**。{@code users.created_at} 在 DDL 里是**秒级**
     * {@code datetime}（不是 {@code datetime(6)}），精度只到秒，批量导入 / 并发注册 / 脚本造数
     * 落在同一秒即并列。而且"概率低"本身就不是可依赖的论证——顺序是否确定只取决于
     * **有没有唯一兜底键**，与并列概率无关。故排序一律走 {@link StableSort}（追加主键 {@code id}）。
     *
     * <p>{@code search} 非空时按姓名/邮箱/公司过滤，过滤在 DB 层完成（见
     * {@link UserRepository#searchByKeyword}）。
     */
    public Page<UserResponse> getAllUsers(int page, int size, String search) {
        Pageable pageable = PageRequest.of(QueryGuard.page(page), QueryGuard.size(size),
                StableSort.descending("createdAt")) /* OP-44 / OP-95 */;
        String keyword = search == null ? "" : search.trim();
        Page<User> users = keyword.isEmpty()
                ? userRepository.findAll(pageable)
                : userRepository.searchByKeyword(LikePattern.escape(keyword.toLowerCase()), pageable);
        return users.map(this::convertToUserResponse);
    }

    public UserResponse updateUserStatus(Long id, Boolean enabled) {
        User user = userRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("用户", "id", id));

        // OP-127 幂等：**先判有没有真的变化，再决定要不要落库与记账**。
        // 管理员双击按钮、前端重试、或对同一行连点两次，都会走到这里。此前无条件
        // `save` + 记一条审计 —— 结果是审计表里出现两条一模一样的"启用用户 X"，
        // 事后按日志复盘时无法区分"真的启用过两次"与"点重了"。审计的价值在于
        // **每次记录都对应一次真实的状态迁移**，重复记账会直接摧毁这个前提。
        boolean current = Boolean.TRUE.equals(user.getEnabled());
        boolean target = Boolean.TRUE.equals(enabled);
        if (current == target) {
            log.debug("用户 {} 状态已是 {}，跳过重复的审核/启停操作与审计记账", id, target);
            return convertToUserResponse(user);
        }

        user.setEnabled(target);
        User saved = userRepository.save(user);
        logService.log("UPDATE", "USER", saved.getId(), saved.getName(),
                (target ? "启用" : "禁用") + "用户：" + saved.getName() + " (" + saved.getEmail() + ")");
        return convertToUserResponse(saved);
    }

    /**
     * 待审核用户数（OP-127）。
     *
     * <p>这是"注册 → 审核"闭环里**唯一会主动提示管理员**的东西：没有它，待审核用户只存在于
     * 那张需要主动翻页的列表里，注册量一多就会被忘掉——而这条链路的终点是**用户登不进来**，
     * 且注册页对他们是明示承诺过"1 个工作日内审核"的。
     */
    public long getPendingApprovalCount() {
        return userRepository.countPendingApproval();
    }

    public UserResponse updateUserRole(Long id, String role) {
        // OP-44：role 此前直接落库，传任意字符串会制造无效角色（后续 ROLE_ + 任意值）
        if (!"USER".equals(role) && !"ADMIN".equals(role)) {
            throw new BusinessException("无效角色: " + role + "，只允许 USER/ADMIN");
        }
        User user = userRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("用户", "id", id));
        user.setRole(role);
        User saved = userRepository.save(user);
        logService.log("UPDATE", "USER", saved.getId(), saved.getName(),
                "变更用户角色：" + saved.getName() + " → " + role);
        return convertToUserResponse(saved);
    }

    /** 管理员代用户重置密码（用户忘记密码/被锁时的人工兜底通道）。 */
    public UserResponse adminResetPassword(Long id, String newPassword) {
        User user = userRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("用户", "id", id));
        user.setPassword(passwordEncoder.encode(newPassword));
        // OP-33：版本 +1 撤销该用户全部已签发 token（否则重置密码后旧会话仍有效 24h）
        user.setTokenVersion((user.getTokenVersion() == null ? 0L : user.getTokenVersion()) + 1);
        User saved = userRepository.save(user);
        logService.log("UPDATE", "USER", saved.getId(), saved.getName(),
                "重置密码：" + saved.getEmail());
        return convertToUserResponse(saved);
    }

    /**
     * 登出：把该用户的 {@code token_version} 自增一次，使其**已签发的全部 JWT 立即失效**。
     *
     * <p><b>为什么登出必须动服务端状态</b>：原先 logout 只清 httpOnly Cookie —— 那只是"让浏览器
     * 忘掉"，旧 cookie 在有效期内仍是一张有效通行证（共用电脑、日志、代理里留存的副本都能继续用）。
     * 而校验版本这条链路**每个请求都要查一次 users**（{@code JwtAuthenticationFilter}），成本已经付了；
     * 不接上登出这个触发点，等于一直在为"吊销能力"付费却拿不到任何收益。
     *
     * <p><b>代价（有意接受）</b>：登录态是"每用户一个版本号"，不是"每设备一个"——所以登出会让该用户
     * **其他设备 / 标签页**的会话一起失效。多标签页各自登出时第二次自增无害，因为判据是
     * "版本不同即失效"而不是"版本相等"。想做到按设备吊销就得引入黑名单 / Redis，单实例 1 GB 的
     * 部署不值得为此多跑一个进程。
     *
     * <p>用户不存在（已被删除）时**不报错**：登出必须是幂等且总能成功的动作——前端还要靠它清本地态。
     */
    public void revokeTokensOnLogout(Long userId) {
        userRepository.findById(userId).ifPresent(user -> {
            // 与 adminResetPassword 的自增口径一致：null 按 0 起算（老记录没有该列时的平滑行为）。
            user.setTokenVersion((user.getTokenVersion() == null ? 0L : user.getTokenVersion()) + 1);
            userRepository.save(user);
        });
    }

    private UserResponse convertToUserResponse(User user) {
        UserResponse resp = new UserResponse();
        resp.setId(user.getId());
        resp.setEmail(user.getEmail());
        resp.setName(user.getName());
        resp.setPhone(user.getPhone());
        resp.setCompany(user.getCompany());
        resp.setCountry(user.getCountry());
        resp.setPosition(user.getPosition());
        resp.setSourceChannel(user.getSourceChannel());
        resp.setRole(user.getRole());
        resp.setEnabled(user.getEnabled());
        resp.setCreatedAt(user.getCreatedAt());
        return resp;
    }
}
