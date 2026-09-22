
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

@Service
public class AuthService {

    /** OP-51：限流键前缀，IP 维度与账号维度分开计数，互不覆盖。 */
    private static final String IP_KEY_PREFIX = "ip:";
    private static final String ACCOUNT_KEY_PREFIX = "account:";

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtUtils jwtUtils;
    private final AuthenticationManager authenticationManager;
    private final OperationLogService logService;
    private final LoginRateLimiter rateLimiter;

    public AuthService(UserRepository userRepository, PasswordEncoder passwordEncoder,
                      JwtUtils jwtUtils, AuthenticationManager authenticationManager,
                      OperationLogService logService, LoginRateLimiter rateLimiter) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtUtils = jwtUtils;
        this.authenticationManager = authenticationManager;
        this.logService = logService;
        this.rateLimiter = rateLimiter;
    }

    public UserResponse register(RegisterRequest request) {
        if (userRepository.existsByEmail(request.getEmail())) {
            throw new BusinessException("EMAIL_ALREADY_EXISTS");
        }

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
        user.setEnabled(false);

        User savedUser = userRepository.save(user);
        logService.log("REGISTER", "USER", savedUser.getId(), savedUser.getName(),
                "新用户注册：" + savedUser.getEmail());
        return convertToUserResponse(savedUser);
    }

    public LoginResponse login(LoginRequest request) {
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
            return new LoginResponse(jwt, convertToUserResponse(user));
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
        user.setEnabled(enabled);
        User saved = userRepository.save(user);
        logService.log("UPDATE", "USER", saved.getId(), saved.getName(),
                (enabled ? "启用" : "禁用") + "用户：" + saved.getName() + " (" + saved.getEmail() + ")");
        return convertToUserResponse(saved);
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
