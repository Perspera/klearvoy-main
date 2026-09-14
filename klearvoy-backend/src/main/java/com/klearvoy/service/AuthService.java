
package com.klearvoy.service;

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
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class AuthService {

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
        String ip = getClientIp();

        // Rate limit check
        long lockoutSeconds = rateLimiter.checkAllowed(ip);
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
            rateLimiter.clear(ip);

            logService.log("LOGIN", "USER", user.getId(), user.getName(),
                    "用户登录：" + user.getEmail());
            return new LoginResponse(jwt, convertToUserResponse(user));
        } catch (BadCredentialsException e) {
            rateLimiter.recordFailure(ip);
            throw e;
        }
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

    public List<UserResponse> getAllUsers() {
        return userRepository.findAll().stream()
                .map(this::convertToUserResponse)
                .collect(java.util.stream.Collectors.toList());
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
