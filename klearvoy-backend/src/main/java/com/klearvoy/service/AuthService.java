
package com.klearvoy.service;

import com.klearvoy.common.LikePattern;
import com.klearvoy.common.QueryGuard;
import com.klearvoy.common.StableSort;
import com.klearvoy.common.UserListStatus;
import com.klearvoy.dto.request.LoginRequest;
import com.klearvoy.dto.request.RegisterRequest;
import com.klearvoy.dto.response.LoginResponse;
import com.klearvoy.dto.response.RegistrationAck;
import com.klearvoy.dto.response.UserResponse;
import com.klearvoy.entity.User;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.GlobalExceptionHandler;
import com.klearvoy.exception.PasswordTooLongException;
import com.klearvoy.exception.RateLimitException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.security.BcryptPasswordLimit;
import com.klearvoy.repository.UserRepository;
import com.klearvoy.security.LoginRateLimiter;
import com.klearvoy.service.mail.ReviewMailQueue;
import com.klearvoy.util.JwtUtils;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import lombok.extern.slf4j.Slf4j;

import java.util.List;
import java.util.Locale;

@Slf4j
@Service
public class AuthService {

    /** OP-51：限流键前缀，IP 维度与账号维度分开计数，互不覆盖。 */
    private static final String IP_KEY_PREFIX = "ip:";
    private static final String ACCOUNT_KEY_PREFIX = "account:";

    /**
     * 用户列表关键字上限。姓名列 varchar(100)，邮箱和公司 varchar(255)。
     * 长于 255 的子串不可能命中这三列。按请求参数原文长度计，不先 trim。
     */
    static final int MAX_USER_SEARCH_LENGTH = 255;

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
    private final ReviewMailQueue reviewMailQueue;

    public AuthService(UserRepository userRepository, PasswordEncoder passwordEncoder,
                      JwtUtils jwtUtils, AuthenticationManager authenticationManager,
                      OperationLogService logService, LoginRateLimiter rateLimiter,
                      SystemSettingService systemSettingService, ReviewMailQueue reviewMailQueue) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtUtils = jwtUtils;
        this.authenticationManager = authenticationManager;
        this.logService = logService;
        this.rateLimiter = rateLimiter;
        this.systemSettingService = systemSettingService;
        this.reviewMailQueue = reviewMailQueue;
    }

    /**
     * 注册。
     *
     * <p>A-08（架构评审）：`register` 原先把 {@code enabled=false} **硬编码**，而
     * {@code SystemSettingService} 里 {@code registration_approval}（"注册需审核"，BOOLEAN，
     * 默认 true）从建表起就**没有任何读取点**——后台设置页能改、改完不生效，是典型的**死开关**。
     * 更糟的是它是**对外公开承诺**：注册页向用户明示"注册后需管理员审核"，开关失效时承诺与行为脱节。
     *
     * <p>接线后语义：只有值明确为 {@code false}（忽略大小写、去掉两端空白）才直接启用
     * （{@code enabled=true}，注册即可登录）。{@code true}、空值，以及 {@code yes}/{@code 1}/{@code on}
     * 等无法识别的取值都落库为待审核（{@code enabled=false}）。
     *
     * <p>对外不区分「这个邮箱是否已经有人注册」。已存在时仍返回 {@link RegistrationAck}，
     * 不插入第二行、不改已有口令或资料、不签发登录态，并记一条「撞邮箱伪成功」。
     * 两个新请求并发撞上唯一键时同样如此：把 {@code EMAIL_ALREADY_EXISTS} 漏出去，
     * 调用方就能批量探测哪些邮箱在库里。口令长度和一次 BCrypt 编码在查重之前做完，
     * 避免已存在的分支少掉整段哈希、在耗时上就能被认出来。
     *
     * <p>受理体里的 {@code pendingReview} 是此刻的审核开关，不是库里那一行的 {@code enabled}。
     * 新建、预检查撞邮箱、唯一键冲突三条路都回这个值；{@code enabled} 仍固定为 false，
     * 避免审核关闭时「新用户 enabled=true / 旧用户仍是自己的启用状态」把两条路拆开。
     */
    public UserResponse register(RegisterRequest request) {
        // 大小写 / 两端空白不同的同一邮箱在 MySQL 的 _ci 排序规则下会撞 users.email 唯一键，
        // 但预检查若按原样比较就看不出来，最终落到泛化的「数据冲突」。落库前统一归一化，
        // 让「查重」和「实际写入」用同一个值，也让后续按邮箱登录的口感一致。
        String email = normalizeEmail(request.getEmail());
        // 超长口令在查重之前拒绝。放在 exists 后面的话，已存在邮箱会先返回受理体，
        // 新邮箱才是 PASSWORD_TOO_LONG，超长口令本身就变成了枚举探针。
        rejectIfPasswordExceedsBcryptLimit(request.getPassword(), "password");
        // 已存在也编码一次再丢掉。提前返回会让撞库比新建少掉整段 BCrypt。
        String encodedPassword = passwordEncoder.encode(request.getPassword());
        boolean needsApproval = isRegistrationApprovalRequired();
        // 先盖快照再查重 / 落库。唯一键若漏到异常处理器，它读的必须是同一次开关，
        // 不能再查一遍——中途被人改掉开关，两份受理体的 pendingReview 就会不一样。
        stampPendingReview(needsApproval);
        if (userRepository.existsByEmail(email)) {
            noteDuplicateRegistration(email, request.getName(), needsApproval);
            return RegistrationAck.user(needsApproval);
        }

        User user = new User();
        user.setEmail(email);
        user.setPassword(encodedPassword);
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

        User savedUser;
        try {
            savedUser = userRepository.save(user);
        } catch (DataIntegrityViolationException ex) {
            // existsByEmail 挡不住两个新邮箱同时插入。唯一键冲突若仍抛 EMAIL_ALREADY_EXISTS，
            // 并发这一下就又能看出邮箱已存在。其它完整性错误照旧抛出，不当成注册成功。
            if (!GlobalExceptionHandler.isUserEmailUniqueViolation(ex)) {
                throw ex;
            }
            noteDuplicateRegistration(email, request.getName(), needsApproval);
            return RegistrationAck.user(needsApproval);
        }
        // OP-127：审计里**记下当时那个开关是什么**。
        // 否则事后看日志只知道"某人注册了"，看不出他为什么直接可登录 / 为什么在等审核——
        // 而这个开关是可被管理员随时改的，且改的是**行为**而不是某一条记录。
        // 出了"用户说他注册完就能进"这类争议时，唯一能回答的就是注册那一刻的快照。
        logService.logAfterCommit("REGISTER", "USER", savedUser.getId(), savedUser.getName(),
                "新用户注册：" + savedUser.getEmail()
                        + "；注册审核开关=" + needsApproval
                        + "（" + (needsApproval ? "落库为待审核，需管理员在用户列表启用" : "已直接启用，注册即可登录") + "）");
        // 只在「真的新建、且要等审核」时通知管理员。审核关闭时用户已经能登录，没有待办可通知。
        // 撞邮箱的两条路不进这里。入队失败不得影响上面已经成功的注册。
        if (needsApproval) {
            reviewMailQueue.enqueuePendingReviewAfterCommit(savedUser);
        }
        // 不回 savedUser：主键、创建时间、真实 enabled 都能把「新建」和「邮箱已存在」分开。
        return RegistrationAck.user(needsApproval);
    }

    /** 把本请求的审核开关放到 request 上，供唯一键漏网时拼出同一份受理体。 */
    private void stampPendingReview(boolean pendingReview) {
        RequestAttributes attrs = RequestContextHolder.getRequestAttributes();
        if (attrs != null) {
            attrs.setAttribute(
                    RegistrationAck.PENDING_REVIEW_REQUEST_ATTR,
                    pendingReview,
                    RequestAttributes.SCOPE_REQUEST);
        }
    }

    /**
     * 邮箱已在库里（预检查或唯一键冲突）。只记审计，不写用户表、不签发 token。
     * 口令哈希已经算过并丢弃，这里不得把它或明文口令写进日志。
     */
    private void noteDuplicateRegistration(String email, String submittedName, boolean needsApproval) {
        log.warn("注册撞邮箱伪成功：email={}，未创建用户、未覆盖口令或资料、未签发登录态", email);
        logService.logAfterCommit("REGISTER", "USER", null, submittedName,
                "撞邮箱伪成功：" + email
                        + "；未创建重复用户，未覆盖已有密码或资料，未签发登录态"
                        + "；注册审核开关=" + needsApproval);
    }

    /**
     * 读取"注册需审核"开关（A-08）。口径在 {@link RegistrationReviewPolicy#isRequired(String)}，
     * 异常处理器漏网时用的是同一个解析，避免两处各写一套把脏值读成相反结果。
     */
    private boolean isRegistrationApprovalRequired() {
        return RegistrationReviewPolicy.isRequired(systemSettingService.getValue(
                RegistrationReviewPolicy.KEY, RegistrationReviewPolicy.DEFAULT));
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
        // 与注册落库同一口径（trim + Locale.ROOT 小写）。认证按邮箱精确查找，
        // 原样传入时两端空白或大小写不同会查不到用户，再被收成错误口令；
        // 账号限流键已经是归一化邮箱，两边必须用同一个值。
        // 归一化后为空仍交给认证：查不到用户，与今天的错误口令路径相同，账号键保持 null。
        String email = normalizeEmail(request.getEmail());
        String ipKey = IP_KEY_PREFIX + getClientIp();
        String accountKey = accountKey(email);

        // OP-51：IP + 账号双维度计数，但两个维度的处罚**不同**：
        //   · IP 维度仍是 5 次失败 → 15 分钟硬锁（IP 由攻击者自己选择，锁它不伤及他人）；
        //   · 账号维度改为递增延迟（30s 起、封顶 5 分钟），登录成功清零。账号属于受害者——
        //     若 5 次错密码就锁死该邮箱 15 分钟，任何未登录的第三方都能定向拒绝服务。
        long ipLockSeconds = rateLimiter.checkAllowed(ipKey);
        if (ipLockSeconds > 0) {
            throw new RateLimitException("IP 登录失败次数过多，请稍后重试", ipLockSeconds);
        }
        long accountDelaySeconds = accountKey != null ? rateLimiter.checkAccountAllowed(accountKey) : 0;
        if (accountDelaySeconds > 0) {
            throw new RateLimitException("该账号登录尝试过于频繁，请稍后重试", accountDelaySeconds);
        }

        try {
            // 超 72 字节时 BCrypt.matches 抛的是未映射的 IllegalArgumentException：
            // 登录会落成 500，而且走不到下面的失败计数。这种口令不可能与库存哈希匹配
            // （编码器拒绝超过 72 字节的新口令），所以在 authenticate() 之前按错误口令处理。
            // 恰好 72 字节不进这个分支，仍交给认证管理器。登录页的提前提示不能代替这里。
            if (BcryptPasswordLimit.exceeds(request.getPassword())) {
                throw new BadCredentialsException("Bad credentials");
            }
            Authentication authentication = authenticationManager.authenticate(
                    new UsernamePasswordAuthenticationToken(email, request.getPassword())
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

            logService.logAfterCommit("LOGIN", "USER", user.getId(), user.getName(),
                    "用户登录：" + user.getEmail());

            UserResponse userResponse = convertToUserResponse(user);
            // OP-125：生产不回传 token；dev 保留，供本地跨端口用 localStorage Bearer 兜底。
            String tokenInBody = cookieSecure ? null : jwt;
            return new LoginResult(jwt, new LoginResponse(tokenInBody, userResponse), userResponse);
        } catch (BadCredentialsException e) {
            recordLoginFailure(ipKey, accountKey);
            throw e;
        } catch (DisabledException e) {
            // 未启用 / 待审核且口令正确：DaoAuthenticationProvider 先 matches，再抛 DisabledException
            // （未启用检查在口令比对之后）。口令错误走上面的 BadCredentialsException，不会进这里。
            // 若本异常原样冒泡，GlobalExceptionHandler 会回 403 ACCOUNT_DISABLED（「账户审核中」），
            // 而且失败计数不会执行。登录接口不暴露启用状态：与错误口令同一 401，并同样计入 IP 与账号锁定。
            // 成功路径不会执行，因此也不签发 Cookie。
            // 已签发 token 被拒仍走 JwtAuthenticationFilter 的 ACCOUNT_DISABLED，不经过这里。
            recordLoginFailure(ipKey, accountKey);
            throw new BadCredentialsException("Bad credentials");
        }
    }

    /**
     * 记录一次登录失败：IP 走硬锁，账号走递增延迟（见 {@link LoginRateLimiter#recordAccountFailure}）。
     * 两者都必须计数——只记 IP 的缺口是代理池慢速撞库，只记账号的缺口是同一 IP 横向喷洒。
     */
    private void recordLoginFailure(String ipKey, String accountKey) {
        rateLimiter.recordFailure(ipKey);
        if (accountKey != null) {
            rateLimiter.recordAccountFailure(accountKey);
        }
    }

    /**
     * 邮箱归一化：去掉两端空白并转小写（{@link Locale#ROOT}，避免土耳其语 I 之类的区域差异）。
     * 注册的查重与落库、登录的认证与账号限流键必须用同一个值，否则
     * {@code A@x.com} / {@code  a@x.com } 与库存 {@code a@x.com} 对不上：
     * 登录按原样查找会走错误口令，限流键却已经是归一化邮箱。
     */
    private String normalizeEmail(String email) {
        if (email == null) {
            return null;
        }
        return email.trim().toLowerCase(Locale.ROOT);
    }

    /**
     * 账号维度限流键：邮箱归一化（去空白 + 小写）后加前缀，避免 {@code A@x.com} 与 {@code a@x.com}
     * 被当成两个账号绕开计数。邮箱为空时返回 {@code null}（只按 IP 计数，认证本身会失败）。
     */
    private String accountKey(String email) {
        String normalized = normalizeEmail(email);
        if (normalized == null || normalized.isBlank()) {
            return null;
        }
        return ACCOUNT_KEY_PREFIX + normalized;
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
     * <p>{@code search} 非空时按姓名/邮箱/公司过滤。原文长度超过
     * {@link #MAX_USER_SEARCH_LENGTH} 直接 400，比较发生在 trim 之前：用空格把关键字垫过
     * 上限同样拒绝，不能只检查有效字符。{@code status} 为 {@code pending} /
     * {@code enabled} 时再按审核状态收窄；空白或 {@code all} 不过滤状态。两条都在
     * DB 层完成（见 {@link UserRepository#findForAdminList}），不能先取一页再在内存里滤
     * ——那会让「只看待审核」在已启用用户占满当前页时变成空列表。
     *
     * <p>认不出的 {@code status} 直接 400。Spring 会忽略未声明的查询参数；一旦声明了却
     * 把未知值当成没传，客户端用 {@code status=false} 这类写法就会悄悄拿到全表。
     */
    public Page<UserResponse> getAllUsers(int page, int size, String search) {
        return getAllUsers(page, size, search, null);
    }

    public Page<UserResponse> getAllUsers(int page, int size, String search, String status) {
        UserListStatus filter = UserListStatus.fromQuery(status);
        if (filter == null) {
            String shown = status == null ? "" : status.trim();
            throw new BusinessException("无效的用户状态: " + shown + "，只允许 pending、enabled 或 all");
        }
        Pageable pageable = PageRequest.of(QueryGuard.page(page), QueryGuard.size(size),
                StableSort.descending("createdAt")) /* OP-44 / OP-95 */;
        if (search != null && search.length() > MAX_USER_SEARCH_LENGTH) {
            throw new BusinessException(
                    "搜索关键字不能超过 " + MAX_USER_SEARCH_LENGTH + " 个字符");
        }
        String keyword = search == null ? "" : search.trim();
        String kw = keyword.isEmpty() ? "" : LikePattern.escape(keyword.toLowerCase());
        Page<User> users = userRepository.findForAdminList(filter.queryValue(), kw, pageable);
        return users.map(this::convertToUserResponse);
    }

    /**
     * 启用 / 禁用用户。
     *
     * @param callerId 操作者 id（R-04）。**必传**，刻意不提供"不传调用方"的重载：
     *                 禁用是"摧毁入口"的动作，漏传就等于静默放弃下面两条不变量。
     *                 {@code null} 只表示非人类调用方（系统任务），此时只做目标侧校验。
     */
    @Transactional
    public UserResponse updateUserStatus(Long id, Boolean enabled, Long callerId) {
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

        // R-04：只有"禁用"方向会减少可用入口，启用方向不涉及任何不变量。
        // 放在幂等分支**之后**：重复提交同一请求不该突然开始报 403（什么都没变）。
        if (!target) {
            assertNotSelfOperation(callerId, user, "禁用");
            assertNotLastAdmin(user);
        }

        user.setEnabled(target);
        User saved = userRepository.save(user);
        logService.logAfterCommit("UPDATE", "USER", saved.getId(), saved.getName(),
                (target ? "启用" : "禁用") + "用户：" + saved.getName() + " (" + saved.getEmail() + ")");
        // 驳回 == 禁用：没有单独的拒绝动作。只有状态真的变了才发信（上面的幂等分支已经返回）。
        // 启用 → 用户收到「已通过」；停用 → 用户收到「已停用」。事务回滚则 afterCommit 不跑。
        reviewMailQueue.enqueueStatusChangeAfterCommit(saved, target);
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

    /**
     * 变更角色。
     *
     * @param callerId 操作者 id（R-04）。降级 ADMIN→USER 是"摧毁入口"的动作，
     *                 由服务层拦下"自降"与"摘掉最后一个可用管理员"；反向升级不涉及不变量。
     */
    @Transactional
    public UserResponse updateUserRole(Long id, String role, Long callerId) {
        // OP-44：role 此前直接落库，传任意字符串会制造无效角色（后续 ROLE_ + 任意值）
        if (!"USER".equals(role) && !"ADMIN".equals(role)) {
            throw new BusinessException("无效角色: " + role + "，只允许 USER/ADMIN");
        }
        User user = userRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("用户", "id", id));

        // KV-39：角色没变就是幂等请求（双击/重试）。不写库、不记审计，
        // 否则 operation_logs 会出现"变更用户角色"却没有实际迁移的记录，复盘时分不清真假。
        if (role.equals(user.getRole())) {
            return convertToUserResponse(user);
        }

        // R-04：只有 ADMIN → USER 这个方向会减少管理员；把 ADMIN 再设成 ADMIN 是幂等，不动不变量。
        if ("USER".equals(role) && "ADMIN".equals(user.getRole())) {
            assertNotSelfOperation(callerId, user, "降级");
            assertNotLastAdmin(user);
        }

        user.setRole(role);
        User saved = userRepository.save(user);
        logService.logAfterCommit("UPDATE", "USER", saved.getId(), saved.getName(),
                "变更用户角色：" + saved.getName() + " → " + role);
        return convertToUserResponse(saved);
    }

    /**
     * 管理员代用户重置密码（用户忘记密码/被锁时的人工兜底通道）。
     *
     * @param callerId 操作者 id（R-04）：不允许重置**同级**（另一个 ADMIN）的密码，
     *                 见 {@link #assertCanResetPassword}。
     */
    public UserResponse adminResetPassword(Long id, String newPassword, Long callerId) {
        User user = userRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("用户", "id", id));
        assertCanResetPassword(callerId, user);
        // 授权通过之后、encode 之前：超长口令不得改写哈希，也不得把 BCrypt 的异常变成 500。
        rejectIfPasswordExceedsBcryptLimit(newPassword, "newPassword");
        user.setPassword(passwordEncoder.encode(newPassword));
        // OP-33：版本 +1 撤销该用户全部已签发 token（否则重置密码后旧会话仍有效 24h）
        user.setTokenVersion((user.getTokenVersion() == null ? 0L : user.getTokenVersion()) + 1);
        User saved = userRepository.save(user);
        logService.logAfterCommit("UPDATE", "USER", saved.getId(), saved.getName(),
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

    // ───────────────────── 管理员操作的授权不变量（R-04） ─────────────────────
    //
    // 三条规则都放在服务层，不是因为 controller 够不着，而是因为它们的正确性只取决于"谁在动谁"，
    // 与 HTTP 无关：将来换一个入口（运维脚本、定时任务、内部工具）时，规则必须自己跟着走。
    // 代价是三个写方法都显式要求 callerId —— 特意不给"不传调用方"的重载，否则漏传就退化成
    // "没人管"，而这类退化成因恰恰是静默的。

    /**
     * 不变量一：管理员不能降级 / 禁用**自己**。
     *
     * <p>这不是"保守"，是止血：{@code /admin} 只对 ADMIN 开放，降级自己等于当场把自己关在
     * 门外；禁用自己同理——{@code JwtAuthenticationFilter:58} 每请求校验一次 {@code enabled}，
     * 下一次请求就 401。而这两步都是**一步可达、无二次确认**的操作，点错一次就得进库改回来。
     * 管理后台最不该有的正是这种自毁按钮。
     *
     * <p>代价（有意接受）：管理员**不能**自己把身份交出去再走人 —— 交接必须由另一个管理员完成，
     * 即"先加新 ADMIN 并确认其能登录，再由对方降旧的"。流程写在
     * {@code docs/handbook/后端模块详解.md} 的「管理员交接」一节。
     *
     * <p>{@code callerId == null} 时不拦：那是非人类调用方（系统任务），不存在"自降"这回事。
     * 控制器侧不会传 null（取不到身份就直接拒），见 {@code UserAdminController#callerId}。
     */
    private void assertNotSelfOperation(Long callerId, User target, String action) {
        if (callerId != null && callerId.equals(target.getId())) {
            throw new AccessDeniedException(
                    "不能对自己执行「" + action + "」：会立即失去后台入口，且无法自行恢复");
        }
    }

    /**
     * 不变量二：任何一次操作都不能让系统失去**最后一个可用的管理员**。
     *
     * <p><b>它在今天的 HTTP 链路上几乎走不到，这一点不掩饰</b>：能调这三个方法的人必然是
     * "已启用的 ADMIN"（类级 {@code @PreAuthorize} 加上过滤器每请求校验 {@code enabled}），
     * 所以可用管理员数至少是 1，且那 1 个就是调用方自己 —— 想动到"最后一个"必然先撞上不变量一。
     * 留着它的理由不是"多一层保险"这种空话，而是两条具体的：
     * ① 它是不变量一的**上位规则**（"不能移除最后一个可用管理员"包含"不能移除自己（当自己是
     *    最后一个）"）。语义重合处该由上位规则表达，否则哪天有人给"自降"开一个例外，
     *    最后一个管理员会静默失守。
     * ② 服务层被写成**不依赖调用方一定是 ADMIN**（{@code AuthServiceTest} 里有一条以非管理员
     *    caller 直调、证明这条规则真的会触发的用例），换入口或换权限模型时它仍然成立。
     *
     * <p><b>并发安全（为什么不是"先 COUNT 再改"）</b>：可用管理员数是**跨行不变量**，
     * 普通 {@code COUNT} 只读到事务快照，两个管理员同时"禁用对方"会各自读到 2 条、各自放行，
     * 最终可用管理员归零。因此这里先 {@code SELECT ... FOR UPDATE} 锁住全部 ADMIN 行，
     * 再在锁定读返回的**最新数据**上计数：后一个事务会阻塞到前一个提交，随后的计数必然
     * 看到对方已被禁用（1 条）而被拒绝。锁只覆盖 ADMIN 行，普通用户的启用/注册不受影响。
     *
     * <p>刻意**不**用全表 {@code role='ADMIN'} 计数：被禁用的管理员登不进来，不算可用答案。
     *
     * <p>调用方必须带 {@code @Transactional}：{@link com.klearvoy.repository.UserRepository#lockByRole}
     * 是悲观写锁，没有事务不仅不互斥、还会直接抛 {@code TransactionRequiredException}。
     */
    private void assertNotLastAdmin(User target) {
        if (!"ADMIN".equals(target.getRole()) || !Boolean.TRUE.equals(target.getEnabled())) {
            // 动的不是"在用的管理员"（普通用户 / 已禁用的旧管理员），可用管理员数量不会减少。
            return;
        }
        // 先加锁再计数：锁定读返回的是最新已提交数据，避免旧快照让并发双方都通过。
        List<User> admins = userRepository.lockByRole("ADMIN");
        long usableAdmins = admins.stream()
                .filter(u -> Boolean.TRUE.equals(u.getEnabled()))
                .count();
        if (usableAdmins <= 1) {
            throw new AccessDeniedException(
                    "不能移除最后一个可用的管理员：系统将再无人能审核注册、变更角色、重置密码。"
                            + "请先新增一个 ADMIN 并确认其能登录，再由对方操作本账号");
        }
    }

    /**
     * 不变量三：管理员只能重置**下级**（USER）或**自己**的密码，不能重置同级（另一个 ADMIN）的。
     *
     * <p>为什么同级要拦：重置密码会自增 {@code token_version}（OP-33），等于把对方**所有设备**
     * 当场踢下线。这在"帮采购商找回密码"的场景里是目的，在"两个管理员平级"的场景里就是互相
     * 拆台——而且不需要对方同意、也不会给对方任何提示。要动同级账号，正道是让本人自己改。
     *
     * <p>这里**只**比较"是否同一人"与"目标是不是 ADMIN"，不查库确认调用方角色：调用方必为
     * ADMIN 是 {@code UserAdminController} 类级 {@code @PreAuthorize} 的硬保证，而那条判定用的
     * 正是本请求刚由 {@code JwtAuthenticationFilter} 从库里读出来的角色。再查一次库只是把同一个
     * 事实读第二遍；真要多一层，该加在注解上，而不是这里。
     * ⚠️ 若将来把这三个方法暴露给非 ADMIN 的调用方，**必须先**在这里补调用方角色判断。
     */
    private void assertCanResetPassword(Long callerId, User target) {
        if (callerId != null && callerId.equals(target.getId())) {
            return; // 自己的密码，允许（管理员改自己的密码本来就是这条通道的用途之一）
        }
        if (!"ADMIN".equals(target.getRole())) {
            return; // 下级：这是设计用途
        }
        throw new AccessDeniedException(
                "不能重置同级管理员的密码：会立即把对方所有设备踢下线。请让本人自行修改");
    }

    /**
     * UTF-8 字节数超过 72 时拒绝。必须在 {@code passwordEncoder.encode} 之前调用：
     * 编码器对超长口令抛的是未映射的 {@code IllegalArgumentException}。
     */
    private void rejectIfPasswordExceedsBcryptLimit(String rawPassword, String field) {
        if (BcryptPasswordLimit.exceeds(rawPassword)) {
            throw new PasswordTooLongException(field);
        }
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
