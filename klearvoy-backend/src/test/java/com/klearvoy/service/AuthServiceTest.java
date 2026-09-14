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
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

/** 认证服务核心路径：注册（含重复邮箱）、登录（含锁定拦截）。 */
@ExtendWith(MockitoExtension.class)
public class AuthServiceTest {

    @Mock
    private UserRepository userRepository;
    @Mock
    private PasswordEncoder passwordEncoder;
    @Mock
    private JwtUtils jwtUtils;
    @Mock
    private AuthenticationManager authenticationManager;
    @Mock
    private OperationLogService logService;
    @Mock
    private LoginRateLimiter rateLimiter;

    private AuthService service() {
        return new AuthService(userRepository, passwordEncoder, jwtUtils,
                authenticationManager, logService, rateLimiter);
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    private RegisterRequest registerRequest() {
        RegisterRequest req = new RegisterRequest();
        req.setEmail("buyer@example.com");
        req.setPassword("secret123");
        req.setName("采购商");
        return req;
    }

    private User savedUser() {
        User u = new User();
        u.setId(1L);
        u.setEmail("buyer@example.com");
        u.setName("采购商");
        u.setRole("USER");
        u.setEnabled(false);
        u.setPassword("encoded");
        return u;
    }

    @Test
    @DisplayName("注册成功：role=USER、enabled=false（待管理员启用）")
    void register_success_savesPendingUser() {
        when(userRepository.existsByEmail("buyer@example.com")).thenReturn(false);
        when(passwordEncoder.encode("secret123")).thenReturn("encoded");
        when(userRepository.save(any(User.class))).thenReturn(savedUser());

        UserResponse resp = service().register(registerRequest());

        assertNotNull(resp);
        assertEquals("buyer@example.com", resp.getEmail());
        assertEquals("USER", resp.getRole());
        ArgumentCaptor<User> captor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(captor.capture());
        assertEquals(false, captor.getValue().getEnabled());
    }

    @Test
    @DisplayName("邮箱已注册 → 抛 EMAIL_ALREADY_EXISTS 且不重复落库")
    void register_emailExists_throwsAndSkipsSave() {
        when(userRepository.existsByEmail("buyer@example.com")).thenReturn(true);

        BusinessException ex = assertThrows(BusinessException.class, () -> service().register(registerRequest()));

        assertEquals("EMAIL_ALREADY_EXISTS", ex.getMessage());
        verify(userRepository, never()).save(any(User.class));
    }

    @Test
    @DisplayName("登录被限流 → 抛 RateLimitException 且不调用认证管理器")
    void login_lockedOut_throwsRateLimit() {
        LoginRequest req = new LoginRequest();
        req.setEmail("a@example.com");
        req.setPassword("pw");
        when(rateLimiter.checkAllowed(anyString())).thenReturn(60L);

        assertThrows(RateLimitException.class, () -> service().login(req));
        verifyNoInteractions(authenticationManager);
    }

    @Test
    @DisplayName("OP-51：IP 未超限但该账号已被锁定 → 同样拦截，且账号键做了归一化")
    void login_accountLockedOut_throwsRateLimit() {
        LoginRequest req = new LoginRequest();
        req.setEmail("  A@Example.com ");
        req.setPassword("pw");
        when(rateLimiter.checkAllowed("ip:unknown")).thenReturn(0L);
        when(rateLimiter.checkAllowed("account:a@example.com")).thenReturn(120L);

        assertThrows(RateLimitException.class, () -> service().login(req));
        verify(rateLimiter).checkAllowed("account:a@example.com");
        verifyNoInteractions(authenticationManager);
    }

    @Test
    @DisplayName("OP-51：凭据错误时 IP 与账号两个维度都要计数")
    void login_badCredentials_recordsBothDimensions() {
        LoginRequest req = new LoginRequest();
        req.setEmail("a@example.com");
        req.setPassword("wrong");
        when(rateLimiter.checkAllowed(anyString())).thenReturn(0L);
        when(authenticationManager.authenticate(any(UsernamePasswordAuthenticationToken.class)))
                .thenThrow(new BadCredentialsException("bad"));

        assertThrows(BadCredentialsException.class, () -> service().login(req));

        verify(rateLimiter).recordFailure("ip:unknown");
        verify(rateLimiter).recordFailure("account:a@example.com");
    }

    @Test
    @DisplayName("登录成功：签发 token、清理两个维度的限流并记录日志")
    void login_success_issuesToken() {
        LoginRequest req = new LoginRequest();
        req.setEmail("a@example.com");
        req.setPassword("pw");
        when(rateLimiter.checkAllowed(anyString())).thenReturn(0L);

        User user = savedUser();
        user.setEnabled(true);
        Authentication auth = new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities());
        when(authenticationManager.authenticate(any(UsernamePasswordAuthenticationToken.class))).thenReturn(auth);
        when(jwtUtils.generateTokenWithRole(eq(user), eq("USER"), eq(0L))).thenReturn("jwt-token");

        LoginResponse resp = service().login(req);

        assertEquals("jwt-token", resp.getAccessToken());
        verify(rateLimiter).clear("ip:unknown");
        verify(rateLimiter).clear("account:a@example.com");
        verify(logService).log(eq("LOGIN"), eq("USER"), eq(1L), any(), anyString());
    }

    @Test
    @DisplayName("管理员代重置密码：加密后保存并记录日志")
    void adminResetPassword_success_updatesEncodedPassword() {
        User user = savedUser();
        when(userRepository.findById(1L)).thenReturn(Optional.of(user));
        when(passwordEncoder.encode("NewPass123")).thenReturn("encoded-new");
        when(userRepository.save(any(User.class))).thenReturn(user);

        UserResponse resp = service().adminResetPassword(1L, "NewPass123");

        assertNotNull(resp);
        verify(passwordEncoder).encode("NewPass123");
        ArgumentCaptor<User> captor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(captor.capture());
        assertEquals("encoded-new", captor.getValue().getPassword());
        verify(logService).log(eq("UPDATE"), eq("USER"), eq(1L), any(), anyString());
    }

    @Test
    @DisplayName("重置不存在的用户 → 抛异常且不改动任何数据")
    void adminResetPassword_notFound_throws() {
        when(userRepository.findById(99L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> service().adminResetPassword(99L, "x12345"));

        verify(userRepository, never()).save(any(User.class));
        verifyNoInteractions(passwordEncoder);
    }
}
