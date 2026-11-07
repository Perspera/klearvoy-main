package com.klearvoy.service;

import com.klearvoy.common.QueryGuard;
import com.klearvoy.dto.request.LoginRequest;
import com.klearvoy.dto.request.RegisterRequest;
import com.klearvoy.dto.response.LoginResponse;
import com.klearvoy.dto.response.RegistrationAck;
import com.klearvoy.dto.response.UserResponse;
import com.klearvoy.entity.User;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.RateLimitException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.UserRepository;
import com.klearvoy.security.LoginRateLimiter;
import com.klearvoy.service.mail.ReviewMailQueue;
import com.klearvoy.util.JwtUtils;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.nullable;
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
    @Mock
    private SystemSettingService systemSettingService;
    @Mock
    private ReviewMailQueue reviewMailQueue;

    private AuthService service() {
        return service(false);
    }

    /**
     * @param cookieSecure OP-125：模拟 {@code app.jwt.cookie-secure}。
     *                     {@code true} = 生产（不回传 accessToken），{@code false} = dev。
     */
    private AuthService service(boolean cookieSecure) {
        AuthService svc = new AuthService(userRepository, passwordEncoder, jwtUtils,
                authenticationManager, logService, rateLimiter, systemSettingService, reviewMailQueue);
        try {
            var field = AuthService.class.getDeclaredField("cookieSecure");
            field.setAccessible(true);
            field.setBoolean(svc, cookieSecure);
        } catch (ReflectiveOperationException e) {
            throw new IllegalStateException("无法设置 cookieSecure（字段被改名了？）", e);
        }
        return svc;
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

    /** 用给定的 registration_approval 原始值走一遍注册，返回落库用户的 enabled。 */
    private boolean enabledSavedForApproval(String raw) {
        when(userRepository.existsByEmail("buyer@example.com")).thenReturn(false);
        when(passwordEncoder.encode("secret123")).thenReturn("encoded");
        when(userRepository.save(any(User.class))).thenReturn(savedUser());
        when(systemSettingService.getValue("registration_approval", "true")).thenReturn(raw);

        service().register(registerRequest());

        ArgumentCaptor<User> captor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(captor.capture());
        return Boolean.TRUE.equals(captor.getValue().getEnabled());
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
    @DisplayName("注册成功：role=USER、enabled=false（开关开启审核 → 待管理员启用）")
    void register_success_savesPendingUser() {
        when(userRepository.existsByEmail("buyer@example.com")).thenReturn(false);
        when(passwordEncoder.encode("secret123")).thenReturn("encoded");
        when(userRepository.save(any(User.class))).thenReturn(savedUser());
        when(systemSettingService.getValue("registration_approval", "true")).thenReturn("true");

        UserResponse resp = service().register(registerRequest());

        assertEquals(RegistrationAck.user(true), resp,
                "公开响应必须是不含主键和资料的遮罩，不能把新建用户原样交出去");
        ArgumentCaptor<User> captor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(captor.capture());
        assertEquals("buyer@example.com", captor.getValue().getEmail());
        assertEquals(false, captor.getValue().getEnabled());
    }

    // ==================== A-08：registration_approval 开关接线 ====================
    //
    // 这组用例守的是**死开关**：SystemSettingService 从建表起就定义了 registration_approval
    // （"注册需审核"，默认 true），但 register() 一直硬编码 setEnabled(false)，全仓零读取点——
    // 后台能改、改完不生效。以下双向断言（true→待审核 / false→直接启用）是接线是否真的生效的
    // 唯一证据；变异验红时把 isRegistrationApprovalRequired() 换回硬编码 false，本组必须变红。

    @Test
    @DisplayName("A-08：开关=false → 注册直接启用（enabled=true，注册即可登录）")
    void register_approvalOff_enablesImmediately() {
        when(userRepository.existsByEmail("buyer@example.com")).thenReturn(false);
        when(passwordEncoder.encode("secret123")).thenReturn("encoded");
        when(userRepository.save(any(User.class))).thenReturn(savedUser());
        when(systemSettingService.getValue("registration_approval", "true")).thenReturn("false");

        UserResponse resp = service().register(registerRequest());

        assertEquals(RegistrationAck.user(false), resp,
                "审核关闭时 enabled 仍是遮罩；pendingReview 只反映开关，不能把真实 enabled 交出去");
        ArgumentCaptor<User> captor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(captor.capture());
        assertEquals(true, captor.getValue().getEnabled(),
                "registration_approval=false 时必须直接启用；落库仍为 false 说明开关没被读取（死开关）");
    }

    @Test
    @DisplayName("A-08：开关=TRUE（大写） → 仍按需审核，取值必须忽略大小写")
    void register_approvalOn_uppercase_treatedAsOn() {
        when(userRepository.existsByEmail("buyer@example.com")).thenReturn(false);
        when(passwordEncoder.encode("secret123")).thenReturn("encoded");
        when(userRepository.save(any(User.class))).thenReturn(savedUser());
        when(systemSettingService.getValue("registration_approval", "true")).thenReturn("TRUE");

        service().register(registerRequest());

        ArgumentCaptor<User> captor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(captor.capture());
        assertEquals(false, captor.getValue().getEnabled(),
                "\"TRUE\" 必须被识别为开启审核（忽略大小写），否则后台填 TRUE 会静默放行");
    }

    @Test
    @DisplayName("A-08：行存在但值为空白 → 按默认值（严）处理，不放行")
    void register_approvalBlankValue_failsClosed() {
        when(userRepository.existsByEmail("buyer@example.com")).thenReturn(false);
        when(passwordEncoder.encode("secret123")).thenReturn("encoded");
        when(userRepository.save(any(User.class))).thenReturn(savedUser());
        // 行存在、值为空串：getValue 不会回落默认值，会把空串原样透出
        when(systemSettingService.getValue("registration_approval", "true")).thenReturn("   ");

        service().register(registerRequest());

        ArgumentCaptor<User> captor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(captor.capture());
        assertEquals(false, captor.getValue().getEnabled(),
                "空值必须 fail-closed（按默认值\"需审核\"处理）；照 Boolean.parseBoolean(\"\") 会得到 false，静默放行");
    }

    @ParameterizedTest(name = "A-08：开关={0} 不是明确 false → 仍需审核（enabled=false）")
    @ValueSource(strings = {"yes", "1", "on", "no", "off", "0", "maybe", "truee", "YES", "falsey"})
    void register_unrecognizedApprovalValue_staysPending(String raw) {
        assertEquals(false, enabledSavedForApproval(raw),
                "\"" + raw + "\" 不是明确的 false，必须保持审核；Boolean.parseBoolean 会把它当成 false 并直接放行");
    }

    @ParameterizedTest(name = "A-08：开关={0} 去空白、忽略大小写后是 false → 直接启用")
    @ValueSource(strings = {"FALSE", "False", " false "})
    void register_explicitFalse_enablesImmediately(String raw) {
        assertEquals(true, enabledSavedForApproval(raw),
                "\"" + raw + "\" 必须关闭审核；只有明确 false 才放行");
    }

    @Test
    @DisplayName("A-08：行缺失 → getValue 回落默认 true → 待审核（与旧行为一致）")
    void register_approvalMissingRow_fallsBackToApproval() {
        when(userRepository.existsByEmail("buyer@example.com")).thenReturn(false);
        when(passwordEncoder.encode("secret123")).thenReturn("encoded");
        when(userRepository.save(any(User.class))).thenReturn(savedUser());
        // 未 stub → Mockito 返回 null；但 getValue 的 contract 是"未命中回落默认值"，
        // 这里显式模拟"回落后的值"以钉住 register 端不再做二次判断。
        when(systemSettingService.getValue("registration_approval", "true")).thenReturn("true");

        service().register(registerRequest());

        ArgumentCaptor<User> captor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(captor.capture());
        assertEquals(false, captor.getValue().getEnabled());
        // 关键契约：回落值必须是 "true" 这侧（严）。若有人把常量改成 "false"，
        // 删掉设置行的环境会静默变成"无需审核"，本断言即把该改动钉住。
        verify(systemSettingService).getValue("registration_approval", "true");
    }

    @Test
    @DisplayName("邮箱已注册 → 与新建同一受理体，不落库、不覆盖口令，并记撞邮箱伪成功")
    void register_emailExists_returnsSameAckAndSkipsSave() {
        when(userRepository.existsByEmail("buyer@example.com")).thenReturn(true);
        when(passwordEncoder.encode("secret123")).thenReturn("encoded-discarded");

        UserResponse resp = service().register(registerRequest());

        assertEquals(RegistrationAck.user(true), resp);
        verify(passwordEncoder).encode("secret123");
        verify(userRepository, never()).save(any(User.class));
        ArgumentCaptor<String> detail = ArgumentCaptor.forClass(String.class);
        verify(logService).logAfterCommit(eq("REGISTER"), eq("USER"), isNull(), eq("采购商"), detail.capture());
        assertTrue(detail.getValue().contains("撞邮箱伪成功"), detail.getValue());
        assertTrue(detail.getValue().contains("buyer@example.com"), detail.getValue());
        assertFalse(detail.getValue().contains("secret123"), "明文口令不得进审计");
        assertFalse(detail.getValue().contains("encoded-discarded"), "丢弃的口令哈希不得进审计");
    }

    @Test
    @DisplayName("审核关闭且邮箱已存在 → 与新建同一份 pendingReview=false，不暴露旧用户已启用")
    void register_emailExists_approvalOff_sameAckAsImmediateEnable() {
        when(passwordEncoder.encode("secret123")).thenReturn("encoded");
        when(systemSettingService.getValue("registration_approval", "true")).thenReturn("false");
        when(userRepository.existsByEmail("buyer@example.com")).thenReturn(false);
        when(userRepository.save(any(User.class))).thenReturn(savedUser());

        UserResponse created = service().register(registerRequest());

        when(userRepository.existsByEmail("buyer@example.com")).thenReturn(true);
        UserResponse collision = service().register(registerRequest());

        assertEquals(RegistrationAck.user(false), created);
        assertEquals(created, collision, "开关关闭时两条路都必须是 pendingReview=false，不能一个 true 一个 false");
        assertEquals(Boolean.FALSE, collision.getEnabled(), "enabled 仍是遮罩，不能改成库里那一行的真实启用状态");
        verify(userRepository, times(1)).save(any(User.class));
    }

    @Test
    @DisplayName("并发撞上 users.email 唯一键 → 同样返回受理体，不把 EMAIL_ALREADY_EXISTS 抛出去")
    void register_uniqueEmailViolation_returnsSameAck() {
        when(userRepository.existsByEmail("buyer@example.com")).thenReturn(false);
        when(passwordEncoder.encode("secret123")).thenReturn("encoded");
        when(systemSettingService.getValue("registration_approval", "true")).thenReturn("true");
        when(userRepository.save(any(User.class))).thenThrow(new DataIntegrityViolationException(
                "could not execute statement",
                new RuntimeException("Duplicate entry 'buyer@example.com' for key 'users.email'")));

        UserResponse resp = service().register(registerRequest());

        assertEquals(RegistrationAck.user(true), resp);
        ArgumentCaptor<String> detail = ArgumentCaptor.forClass(String.class);
        verify(logService, times(1)).logAfterCommit(
                eq("REGISTER"), eq("USER"), nullable(Long.class), nullable(String.class), detail.capture());
        assertTrue(detail.getValue().contains("撞邮箱伪成功"), detail.getValue());
        assertFalse(detail.getValue().contains("新用户注册"), detail.getValue());
    }

    @Test
    @DisplayName("注册落库遇到与邮箱无关的完整性错误 → 原样抛出，不当成伪成功")
    void register_otherIntegrityViolation_isNotMasked() {
        when(userRepository.existsByEmail("buyer@example.com")).thenReturn(false);
        when(passwordEncoder.encode("secret123")).thenReturn("encoded");
        when(systemSettingService.getValue("registration_approval", "true")).thenReturn("true");
        DataIntegrityViolationException boom = new DataIntegrityViolationException(
                "could not execute statement",
                new RuntimeException("Data truncation: Data too long for column 'name' at row 1"));
        when(userRepository.save(any(User.class))).thenThrow(boom);

        DataIntegrityViolationException ex = assertThrows(DataIntegrityViolationException.class,
                () -> service().register(registerRequest()));

        assertSame(boom, ex);
        verify(logService, never()).logAfterCommit(
                nullable(String.class), nullable(String.class), nullable(Long.class),
                nullable(String.class), nullable(String.class));
    }

    @Test
    @DisplayName("邮箱已存在但口令超 72 字节 → 仍是 PASSWORD_TOO_LONG，不暴露邮箱是否已注册")
    void register_existingEmail_overlongPassword_rejectedLikeNewEmail() {
        RegisterRequest req = registerRequest();
        req.setPassword("密".repeat(25));

        RuntimeException ex = assertThrows(RuntimeException.class, () -> service().register(req));

        assertEquals("PASSWORD_TOO_LONG", ex.getMessage());
        verify(passwordEncoder, never()).encode(any());
        verify(userRepository, never()).save(any());
    }

    @Test
    @DisplayName("注册邮箱先 trim + 小写归一化：查重与落库用同一个值，大小写变体不再绕过预检查")
    void register_normalizesEmailBeforeDedupAndSave() {
        RegisterRequest req = registerRequest();
        req.setEmail("  Buyer@Example.COM ");
        when(userRepository.existsByEmail("buyer@example.com")).thenReturn(false);
        when(passwordEncoder.encode("secret123")).thenReturn("encoded");
        when(userRepository.save(any(User.class))).thenReturn(savedUser());
        when(systemSettingService.getValue("registration_approval", "true")).thenReturn("true");

        service().register(req);

        verify(userRepository).existsByEmail("buyer@example.com");
        ArgumentCaptor<User> captor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(captor.capture());
        assertEquals("buyer@example.com", captor.getValue().getEmail(),
                "落库邮箱必须与查重用的是同一个归一化值，否则大小写变体会撞唯一键落到泛化 400");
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
    @DisplayName("OP-51：IP 未超限但该账号仍在递增延迟中 → 同样拦截，且账号键做了归一化")
    void login_accountLockedOut_throwsRateLimit() {
        LoginRequest req = new LoginRequest();
        req.setEmail("  A@Example.com ");
        req.setPassword("pw");
        when(rateLimiter.checkAllowed("ip:unknown")).thenReturn(0L);
        when(rateLimiter.checkAccountAllowed("account:a@example.com")).thenReturn(120L);

        assertThrows(RateLimitException.class, () -> service().login(req));
        verify(rateLimiter).checkAccountAllowed("account:a@example.com");
        verifyNoInteractions(authenticationManager);
    }

    @Test
    @DisplayName("OP-51：凭据错误时 IP 走硬锁计数、账号走递增延迟计数")
    void login_badCredentials_recordsBothDimensions() {
        LoginRequest req = new LoginRequest();
        req.setEmail("a@example.com");
        req.setPassword("wrong");
        when(rateLimiter.checkAllowed(anyString())).thenReturn(0L);
        when(authenticationManager.authenticate(any(UsernamePasswordAuthenticationToken.class)))
                .thenThrow(new BadCredentialsException("bad"));

        assertThrows(BadCredentialsException.class, () -> service().login(req));

        verify(rateLimiter).recordFailure("ip:unknown");
        verify(rateLimiter).recordAccountFailure("account:a@example.com");
    }

    @Test
    @DisplayName("未启用账号：DisabledException 与错误口令一样计入锁定，并改抛 BadCredentialsException")
    void login_disabledAccount_countsAsBadCredentials() {
        LoginRequest req = new LoginRequest();
        req.setEmail("  A@Example.com ");
        req.setPassword("the-real-password");
        when(rateLimiter.checkAllowed(anyString())).thenReturn(0L);
        when(authenticationManager.authenticate(any(UsernamePasswordAuthenticationToken.class)))
                .thenThrow(new DisabledException("User is disabled"));

        BadCredentialsException ex = assertThrows(BadCredentialsException.class, () -> service().login(req));

        assertFalse(ex.getMessage().toLowerCase(java.util.Locale.ROOT).contains("disabled"),
                "异常信息不得带出未启用");
        verify(rateLimiter).recordFailure("ip:unknown");
        verify(rateLimiter).recordAccountFailure("account:a@example.com");
        verify(rateLimiter, never()).clear(anyString());
        verifyNoInteractions(jwtUtils);
    }

    @Test
    @DisplayName("登录：UTF-8 超过 72 字节 → 在 authenticate 之前按错误口令记失败，不调用认证管理器")
    void login_passwordOver72Utf8Bytes_recordsFailureWithoutAuthenticate() {
        when(rateLimiter.checkAllowed(anyString())).thenReturn(0L);

        LoginRequest ascii = new LoginRequest();
        ascii.setEmail("a@example.com");
        ascii.setPassword("a".repeat(73));
        assertThrows(BadCredentialsException.class, () -> service().login(ascii));

        LoginRequest cjk = new LoginRequest();
        cjk.setEmail("  A@Example.com ");
        // 25 个汉字 = 75 字节，字符数仍不到 72，Bean Validation 挡不住。
        cjk.setPassword("密".repeat(25));
        assertThrows(BadCredentialsException.class, () -> service().login(cjk));

        verify(rateLimiter, times(2)).recordFailure("ip:unknown");
        verify(rateLimiter, times(2)).recordAccountFailure("account:a@example.com");
        verifyNoInteractions(authenticationManager);
    }

    @Test
    @DisplayName("登录：已锁定时超长口令仍是限流，不再记一次失败")
    void login_lockedOut_overlongPasswordDoesNotRecordAnotherFailure() {
        LoginRequest req = new LoginRequest();
        req.setEmail("a@example.com");
        req.setPassword("a".repeat(73));
        when(rateLimiter.checkAllowed(anyString())).thenReturn(60L);

        assertThrows(RateLimitException.class, () -> service().login(req));

        verify(rateLimiter, never()).recordFailure(anyString());
        verify(rateLimiter, never()).recordAccountFailure(anyString());
        verifyNoInteractions(authenticationManager);
    }

    @Test
    @DisplayName("登录：恰好 72 字节的正确口令仍走认证并成功")
    void login_passwordExactly72Utf8Bytes_stillAuthenticates() {
        LoginRequest req = new LoginRequest();
        req.setEmail("a@example.com");
        req.setPassword("a".repeat(72));
        when(rateLimiter.checkAllowed(anyString())).thenReturn(0L);

        User user = savedUser();
        user.setEnabled(true);
        Authentication auth = new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities());
        when(authenticationManager.authenticate(any(UsernamePasswordAuthenticationToken.class))).thenReturn(auth);
        when(jwtUtils.generateTokenWithRole(eq(user), eq("USER"), eq(0L))).thenReturn("jwt-token");

        LoginResponse resp = service().login(req);

        assertEquals("jwt-token", resp.getAccessToken());
        ArgumentCaptor<UsernamePasswordAuthenticationToken> captor =
                ArgumentCaptor.forClass(UsernamePasswordAuthenticationToken.class);
        verify(authenticationManager).authenticate(captor.capture());
        assertEquals("a".repeat(72), captor.getValue().getCredentials(),
                "恰好 72 字节必须原样交给认证，不能被当成超限口令丢掉");
        verify(rateLimiter).clear("ip:unknown");
        verify(rateLimiter).clear("account:a@example.com");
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
        verify(logService).logAfterCommit(eq("LOGIN"), eq("USER"), eq(1L), any(), anyString());
    }

    @Test
    @DisplayName("登录邮箱按注册口径归一化后再认证：库存 a@example.com 时，空格与大小写变体也能登录")
    void login_spacedOrCasedEmail_authenticatesWithNormalizedEmail() {
        LoginRequest req = new LoginRequest();
        req.setEmail("  A@Example.com ");
        req.setPassword("pw");
        when(rateLimiter.checkAllowed(anyString())).thenReturn(0L);

        User stored = savedUser();
        stored.setEmail("a@example.com");
        stored.setEnabled(true);
        Authentication auth = new UsernamePasswordAuthenticationToken(stored, null, stored.getAuthorities());
        when(authenticationManager.authenticate(any(UsernamePasswordAuthenticationToken.class))).thenReturn(auth);
        when(jwtUtils.generateTokenWithRole(eq(stored), eq("USER"), eq(0L))).thenReturn("jwt-token");

        LoginResponse resp = service().login(req);

        assertEquals("jwt-token", resp.getAccessToken());
        ArgumentCaptor<UsernamePasswordAuthenticationToken> captor =
                ArgumentCaptor.forClass(UsernamePasswordAuthenticationToken.class);
        verify(authenticationManager).authenticate(captor.capture());
        assertEquals("a@example.com", captor.getValue().getPrincipal(),
                "认证必须用与落库相同的归一化邮箱，否则精确查找会当成用户不存在");
        verify(rateLimiter).checkAccountAllowed("account:a@example.com");
        verify(rateLimiter).clear("account:a@example.com");
    }

    @Test
    @DisplayName("错误口令：仍是 BadCredentials，账号限流键保持归一化邮箱")
    void login_badCredentials_spacedEmail_recordsNormalizedAccountKey() {
        LoginRequest req = new LoginRequest();
        req.setEmail("  A@Example.com ");
        req.setPassword("wrong");
        when(rateLimiter.checkAllowed(anyString())).thenReturn(0L);
        when(authenticationManager.authenticate(any(UsernamePasswordAuthenticationToken.class)))
                .thenThrow(new BadCredentialsException("bad"));

        assertThrows(BadCredentialsException.class, () -> service().login(req));

        ArgumentCaptor<UsernamePasswordAuthenticationToken> captor =
                ArgumentCaptor.forClass(UsernamePasswordAuthenticationToken.class);
        verify(authenticationManager).authenticate(captor.capture());
        assertEquals("a@example.com", captor.getValue().getPrincipal());
        verify(rateLimiter).recordFailure("ip:unknown");
        verify(rateLimiter).recordAccountFailure("account:a@example.com");
        verify(rateLimiter, never()).clear(anyString());
        verifyNoInteractions(jwtUtils);
    }

    @Test
    @DisplayName("归一化后邮箱为空：仍走错误口令，且不建账号限流键")
    void login_blankAfterNormalize_staysBadCredentialsWithoutAccountKey() {
        LoginRequest req = new LoginRequest();
        req.setEmail("   ");
        req.setPassword("pw");
        when(rateLimiter.checkAllowed(anyString())).thenReturn(0L);
        when(authenticationManager.authenticate(any(UsernamePasswordAuthenticationToken.class)))
                .thenThrow(new BadCredentialsException("bad"));

        assertThrows(BadCredentialsException.class, () -> service().login(req));

        ArgumentCaptor<UsernamePasswordAuthenticationToken> captor =
                ArgumentCaptor.forClass(UsernamePasswordAuthenticationToken.class);
        verify(authenticationManager).authenticate(captor.capture());
        assertEquals("", captor.getValue().getPrincipal(),
                "空白归一化后仍交给认证，由查无此用户收成错误口令");
        verify(rateLimiter).recordFailure("ip:unknown");
        verify(rateLimiter, never()).recordAccountFailure(anyString());
        verify(rateLimiter, never()).checkAccountAllowed(anyString());
        verifyNoInteractions(jwtUtils);
    }

    /* ===== OP-125：prod 不回传 accessToken ===== */

    private LoginRequest loginRequest() {
        LoginRequest req = new LoginRequest();
        req.setEmail("a@example.com");
        req.setPassword("pw");
        when(rateLimiter.checkAllowed(anyString())).thenReturn(0L);
        User user = savedUser();
        user.setEnabled(true);
        Authentication auth = new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities());
        when(authenticationManager.authenticate(any(UsernamePasswordAuthenticationToken.class))).thenReturn(auth);
        when(jwtUtils.generateTokenWithRole(eq(user), eq("USER"), eq(0L))).thenReturn("jwt-token");
        return req;
    }

    @Test
    @DisplayName("OP-125：cookie-secure=true（生产）→ 返回体不含 accessToken，但 Cookie 用的 token 仍在")
    void login_prod_omitsAccessTokenFromBody() {
        AuthService.LoginResult result = service(true).loginAndIssueToken(loginRequest());

        assertNull(result.response().getAccessToken(),
                "生产不得把 token 放进响应体——否则 HttpOnly Cookie 的防 XSS 语义作废");
        assertEquals("jwt-token", result.tokenForCookie(),
                "写 Cookie 用的真 token 必须照常产出，否则 controller 写不出 Cookie、登录静默失效");
        assertNotNull(result.response().getUser(), "用户信息不受影响");
    }

    @Test
    @DisplayName("OP-125：cookie-secure=false（dev）→ 返回体仍带 accessToken")
    void login_dev_keepsAccessTokenInBody() {
        AuthService.LoginResult result = service(false).loginAndIssueToken(loginRequest());

        assertEquals("jwt-token", result.response().getAccessToken(),
                "本地跨端口（Cookie 过不去）靠响应体 token 走 localStorage Bearer，必须保留");
        assertEquals("jwt-token", result.tokenForCookie());
    }

    @Test
    @DisplayName("OP-125：旧签名 login() 语义不变，仍返回可用的 LoginResponse")
    void login_legacySignature_stillReturnsUsableResponse() {
        LoginResponse resp = service().login(loginRequest());

        assertEquals("jwt-token", resp.getAccessToken());
        assertNotNull(resp.getUser());
    }

    @Test
    @DisplayName("管理员代重置密码：加密后保存并记录日志")
    void adminResetPassword_success_updatesEncodedPassword() {
        User user = savedUser();
        when(userRepository.findById(1L)).thenReturn(Optional.of(user));
        when(passwordEncoder.encode("NewPass123")).thenReturn("encoded-new");
        when(userRepository.save(any(User.class))).thenReturn(user);

        UserResponse resp = service().adminResetPassword(1L, "NewPass123", 1L);

        assertNotNull(resp);
        verify(passwordEncoder).encode("NewPass123");
        ArgumentCaptor<User> captor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(captor.capture());
        assertEquals("encoded-new", captor.getValue().getPassword());
        verify(logService).logAfterCommit(eq("UPDATE"), eq("USER"), eq(1L), any(), anyString());
    }

    @Test
    @DisplayName("重置不存在的用户 → 抛异常且不改动任何数据")
    void adminResetPassword_notFound_throws() {
        when(userRepository.findById(99L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> service().adminResetPassword(99L, "x12345", 1L));

        verify(userRepository, never()).save(any(User.class));
        verifyNoInteractions(passwordEncoder);
    }

    @Test
    @DisplayName("登出：token_version 自增并落库（服务端吊销，旧 token 随即失效）")
    void revokeTokensOnLogout_incrementsVersion() {
        User user = savedUser();
        user.setTokenVersion(3L);
        when(userRepository.findById(1L)).thenReturn(Optional.of(user));
        when(userRepository.save(any(User.class))).thenReturn(user);

        service().revokeTokensOnLogout(1L);

        ArgumentCaptor<User> captor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(captor.capture());
        assertEquals(4L, captor.getValue().getTokenVersion(),
                "登出必须把版本号 +1；只清 cookie 的话，holder 手里的旧 token 在有效期内仍然能用");
    }

    @Test
    @DisplayName("登出：用户已不存在 → 不抛异常、不写库（登出必须幂等成功）")
    void revokeTokensOnLogout_userGone_isNoOp() {
        when(userRepository.findById(99L)).thenReturn(Optional.empty());

        assertDoesNotThrow(() -> service().revokeTokensOnLogout(99L));

        verify(userRepository, never()).save(any(User.class));
    }

    @Test
    @DisplayName("用户列表分页：返回 Page 而非全表 List，且按 createdAt 倒序")
    void getAllUsers_returnsPage() {
        User u = savedUser();
        when(userRepository.findForAdminList(eq("all"), eq(""), any(Pageable.class)))
                .thenReturn(new PageImpl<>(java.util.List.of(u), PageRequest.of(0, 10), 1));

        Page<UserResponse> result = service().getAllUsers(0, 10, null);

        assertEquals(1, result.getTotalElements());
        assertEquals("buyer@example.com", result.getContent().get(0).getEmail());

        ArgumentCaptor<Pageable> captor = ArgumentCaptor.forClass(Pageable.class);
        verify(userRepository).findForAdminList(eq("all"), eq(""), captor.capture());
        assertEquals(0, captor.getValue().getPageNumber());
        assertEquals(10, captor.getValue().getPageSize());
        // 分页必须有确定顺序，否则翻页会重复/漏行。
        // ⚠️ 只按 createdAt 是**不够**的——本断言此前正是这么写的，那恰好就是 OP-95 的缺陷口径：
        // users.created_at 在 DDL 里是**秒级** datetime（不是 datetime(6)），批量导入 / 并发注册 /
        // 脚本造数落在同一秒即并列，而并列部分的相对顺序由**执行计划**决定 → 页边界漂移。
        // 必须带唯一兜底键 id（收敛在 common/StableSort）。
        assertEquals(Sort.by(Sort.Direction.DESC, "createdAt", "id"), captor.getValue().getSort(),
                "排序必须带唯一兜底键 id；少了它，createdAt 并列时翻页会重复/漏行（OP-95）");
    }

    @Test
    @DisplayName("用户列表分页：负数页码与超大 size 经 QueryGuard 收敛，不透传给 PageRequest")
    void getAllUsers_clampsPageAndSize() {
        when(userRepository.findForAdminList(eq("all"), eq(""), any(Pageable.class)))
                .thenReturn(new PageImpl<>(java.util.List.of(), PageRequest.of(0, 10), 0));

        service().getAllUsers(-3, 100000, null);

        ArgumentCaptor<Pageable> captor = ArgumentCaptor.forClass(Pageable.class);
        verify(userRepository).findForAdminList(eq("all"), eq(""), captor.capture());
        assertEquals(0, captor.getValue().getPageNumber());
        assertEquals(500, captor.getValue().getPageSize());
    }

    @Test
    @DisplayName("用户列表分页：极大页号与极大 size 夹到上限，offset 不超过 MAX_OFFSET")
    void getAllUsers_clampsHugePage() {
        when(userRepository.findForAdminList(eq("all"), eq(""), any(Pageable.class)))
                .thenReturn(new PageImpl<>(java.util.List.of(), PageRequest.of(0, 10), 0));

        service().getAllUsers(Integer.MAX_VALUE, Integer.MAX_VALUE, null);

        ArgumentCaptor<Pageable> captor = ArgumentCaptor.forClass(Pageable.class);
        verify(userRepository).findForAdminList(eq("all"), eq(""), captor.capture());
        assertEquals(QueryGuard.MAX_PAGE, captor.getValue().getPageNumber());
        assertEquals(QueryGuard.MAX_SIZE, captor.getValue().getPageSize());
        assertEquals((long) QueryGuard.MAX_OFFSET, captor.getValue().getOffset());
    }

    @Test
    @DisplayName("用户列表搜索：走 DB 层过滤并转义 LIKE 通配符，不再全表取回后前端过滤")
    void getAllUsers_searchEscapesWildcards() {
        when(userRepository.findForAdminList(eq("all"), anyString(), any(Pageable.class)))
                .thenReturn(new PageImpl<>(java.util.List.of(), PageRequest.of(0, 10), 0));

        service().getAllUsers(0, 10, "  100%_a  ");

        ArgumentCaptor<String> kw = ArgumentCaptor.forClass(String.class);
        verify(userRepository).findForAdminList(eq("all"), kw.capture(), any(Pageable.class));
        // 两端空白去掉、转小写，% 与 _ 按字面量匹配（否则 `%` 会让查询退化成全表扫描）。
        // 转义符是 '!'（不是反斜杠）：Hibernate 把 JPQL 里的反斜杠渲染成两字符字面量，H2 会报错，
        // 故 LikePattern 改用 '!'——详见 LikePattern 类注释。
        assertEquals("100!%!_a", kw.getValue());
    }

    @Test
    @DisplayName("用户列表搜索：原文超过 255 字符直接 400，不先 trim，也不查库")
    void getAllUsers_keywordOver255_rejectedBeforeTrim() {
        String tooLong = "k".repeat(AuthService.MAX_USER_SEARCH_LENGTH + 1);
        String padded = " " + "k".repeat(AuthService.MAX_USER_SEARCH_LENGTH);
        String blanks = " ".repeat(AuthService.MAX_USER_SEARCH_LENGTH + 1);
        assertEquals(AuthService.MAX_USER_SEARCH_LENGTH + 1, padded.length());
        assertEquals(AuthService.MAX_USER_SEARCH_LENGTH, padded.trim().length());

        for (String keyword : List.of(tooLong, padded, blanks)) {
            BusinessException ex = assertThrows(BusinessException.class,
                    () -> service().getAllUsers(0, 10, keyword, "pending"));
            assertEquals("搜索关键字不能超过 " + AuthService.MAX_USER_SEARCH_LENGTH + " 个字符",
                    ex.getMessage());
        }
        verifyNoInteractions(userRepository);
    }

    @Test
    @DisplayName("用户列表搜索：刚好 255 字符仍搜索；刚好 255 个空格仍视为没有关键字")
    void getAllUsers_keywordAt255_stillAccepted() {
        String keyword = "K".repeat(AuthService.MAX_USER_SEARCH_LENGTH);
        when(userRepository.findForAdminList(eq("all"), eq(keyword.toLowerCase()), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(), PageRequest.of(0, 10), 0));

        service().getAllUsers(0, 10, keyword);

        verify(userRepository).findForAdminList(eq("all"), eq(keyword.toLowerCase()), any(Pageable.class));

        String padded = " " + "k".repeat(AuthService.MAX_USER_SEARCH_LENGTH - 1);
        assertEquals(AuthService.MAX_USER_SEARCH_LENGTH, padded.length());
        when(userRepository.findForAdminList(eq("all"), eq(padded.trim()), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(), PageRequest.of(0, 10), 0));
        service().getAllUsers(0, 10, padded);
        verify(userRepository).findForAdminList(eq("all"), eq(padded.trim()), any(Pageable.class));

        String blanks = " ".repeat(AuthService.MAX_USER_SEARCH_LENGTH);
        when(userRepository.findForAdminList(eq("all"), eq(""), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(), PageRequest.of(0, 10), 0));
        service().getAllUsers(0, 10, blanks, "all");
        verify(userRepository).findForAdminList(eq("all"), eq(""), any(Pageable.class));
    }

    @Test
    @DisplayName("用户列表搜索：空白关键字不带 LIKE 模式，状态保持 all")
    void getAllUsers_blankSearchFallsBackToUnfilteredKeyword() {
        when(userRepository.findForAdminList(eq("all"), eq(""), any(Pageable.class)))
                .thenReturn(new PageImpl<>(java.util.List.of(), PageRequest.of(0, 10), 0));

        service().getAllUsers(0, 10, "   ");

        verify(userRepository).findForAdminList(eq("all"), eq(""), any(Pageable.class));
    }

    @Test
    @DisplayName("用户列表：status=pending 连同搜索一起下推，不在内存里滤当前页")
    void getAllUsers_pendingStatus_passesFilterAndEscapedKeyword() {
        when(userRepository.findForAdminList(eq("pending"), anyString(), any(Pageable.class)))
                .thenReturn(new PageImpl<>(java.util.List.of(), PageRequest.of(0, 10), 0));

        service().getAllUsers(0, 10, " 100% ", " PENDING ");

        verify(userRepository).findForAdminList(eq("pending"), eq("100!%"), any(Pageable.class));
    }

    @Test
    @DisplayName("用户列表：status=enabled 归一成小写后下推")
    void getAllUsers_enabledStatus_normalized() {
        when(userRepository.findForAdminList(eq("enabled"), eq(""), any(Pageable.class)))
                .thenReturn(new PageImpl<>(java.util.List.of(), PageRequest.of(0, 10), 0));

        service().getAllUsers(0, 10, null, "Enabled");

        verify(userRepository).findForAdminList(eq("enabled"), eq(""), any(Pageable.class));
    }

    @Test
    @DisplayName("用户列表：未知 status 在查库之前拒绝，避免当成没传而返回全表")
    void getAllUsers_unknownStatus_rejectedBeforeQuery() {
        BusinessException ex = assertThrows(BusinessException.class,
                () -> service().getAllUsers(0, 10, "buyer", "false"));

        assertTrue(ex.getMessage().contains("无效的用户状态"));
        assertTrue(ex.getMessage().contains("false"));
        verifyNoInteractions(userRepository);
    }

    // ---------- OP-127：注册 → 审核闭环的非邮件部分 ----------

    @Test
    @DisplayName("OP-127 幂等：待审核用户被启用 → 落库并记一条审计")
    void updateUserStatus_pendingToEnabled_persistsAndLogs() {
        User u = savedUser(); // enabled=false（待审核）
        when(userRepository.findById(1L)).thenReturn(Optional.of(u));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        UserResponse resp = service().updateUserStatus(1L, true, 2L);

        assertTrue(resp.getEnabled(), "启用后响应里的 enabled 必须是 true");
        assertTrue(u.getEnabled(), "实体必须被真的改写，不能只改响应");
        verify(userRepository).save(u);
        verify(logService).logAfterCommit(eq("UPDATE"), eq("USER"), eq(1L), eq("采购商"),
                contains("启用用户"));
    }

    @Test
    @DisplayName("KV-39：角色没变 → 不落库、不记账（重复提交不留假审计）")
    void updateUserRole_sameRole_isNoOp() {
        User u = savedUser();
        u.setRole("USER");
        when(userRepository.findById(1L)).thenReturn(Optional.of(u));

        UserResponse resp = service().updateUserRole(1L, "USER", 2L);

        assertEquals("USER", resp.getRole());
        verify(userRepository, never()).save(any(User.class));
        verify(logService, never()).logAfterCommit(eq("UPDATE"), eq("USER"), any(), any(), anyString());
    }

    @Test
    @DisplayName("OP-127 幂等：已启用的用户再启用 → 不落库、不记账（重复点击不留假审计）")
    void updateUserStatus_alreadyEnabled_isNoOp() {
        User u = savedUser();
        u.setEnabled(true);
        when(userRepository.findById(1L)).thenReturn(Optional.of(u));

        UserResponse resp = service().updateUserStatus(1L, true, 2L);

        assertTrue(resp.getEnabled(), "幂等分支仍要返回当前状态，不能返回 null");
        // 审计的价值在于"每次记录都对应一次真实的状态迁移"；重复记账会摧毁这个前提。
        verify(userRepository, never()).save(any(User.class));
        verifyNoInteractions(logService);
    }

    @Test
    @DisplayName("OP-127 幂等：已禁用的用户再禁用 → 同样不落库、不记账")
    void updateUserStatus_alreadyDisabled_isNoOp() {
        User u = savedUser(); // enabled=false
        when(userRepository.findById(1L)).thenReturn(Optional.of(u));

        service().updateUserStatus(1L, false, 2L);

        verify(userRepository, never()).save(any(User.class));
        verifyNoInteractions(logService);
    }

    @Test
    @DisplayName("OP-127 幂等：enabled 为 null 时按「未启用」处理 —— 不确定的状态算待办，不算已完成")
    void updateUserStatus_nullEnabled_treatedAsDisabled() {
        User u = savedUser();
        u.setEnabled(null);
        when(userRepository.findById(1L)).thenReturn(Optional.of(u));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        service().updateUserStatus(1L, true, 2L);

        // null 不等于目标值，所以这是一次**真实的状态迁移**，必须落库并记账。
        // 若把 null 当作"已经是 true"，就会静默跳过 —— 与 countPendingApproval() 把
        // NULL 算作待审核的口径直接冲突（一边说待办、一边说已办）。
        verify(userRepository).save(u);
        verify(logService).logAfterCommit(eq("UPDATE"), eq("USER"), eq(1L), eq("采购商"),
                contains("启用用户"));
    }

    @Test
    @DisplayName("OP-127 待审计数：直接透传仓储计数，不做二次过滤")
    void getPendingApprovalCount_delegatesToRepository() {
        when(userRepository.countPendingApproval()).thenReturn(3L);

        assertEquals(3L, service().getPendingApprovalCount());
        verify(userRepository).countPendingApproval();
    }

    @Test
    @DisplayName("OP-127 邮件：待审核的新注册通知管理员，审核关闭则不发")
    void register_pendingReview_enqueuesAdminMail() {
        when(userRepository.existsByEmail("buyer@example.com")).thenReturn(false);
        when(passwordEncoder.encode("secret123")).thenReturn("encoded");
        when(userRepository.save(any(User.class))).thenReturn(savedUser());
        when(systemSettingService.getValue("registration_approval", "true")).thenReturn("true");

        service().register(registerRequest());

        ArgumentCaptor<User> mailed = ArgumentCaptor.forClass(User.class);
        verify(reviewMailQueue).enqueuePendingReviewAfterCommit(mailed.capture());
        assertEquals(1L, mailed.getValue().getId());
        assertEquals("buyer@example.com", mailed.getValue().getEmail());
    }

    @Test
    @DisplayName("OP-127 邮件：审核开关关闭时不入队（用户已经能登录，没有待办）")
    void register_approvalOff_doesNotEnqueueMail() {
        when(userRepository.existsByEmail("buyer@example.com")).thenReturn(false);
        when(passwordEncoder.encode("secret123")).thenReturn("encoded");
        when(userRepository.save(any(User.class))).thenReturn(savedUser());
        when(systemSettingService.getValue("registration_approval", "true")).thenReturn("false");

        service().register(registerRequest());

        verify(reviewMailQueue, never()).enqueuePendingReviewAfterCommit(any());
    }

    @Test
    @DisplayName("OP-127 邮件：撞邮箱伪成功不入队（没有新建用户）")
    void register_duplicateEmail_doesNotEnqueueMail() {
        when(userRepository.existsByEmail("buyer@example.com")).thenReturn(true);
        when(passwordEncoder.encode("secret123")).thenReturn("encoded");
        when(systemSettingService.getValue("registration_approval", "true")).thenReturn("true");

        service().register(registerRequest());

        verify(reviewMailQueue, never()).enqueuePendingReviewAfterCommit(any());
        verify(userRepository, never()).save(any(User.class));
    }

    @Test
    @DisplayName("OP-127 邮件：启用与停用各通知用户一次；状态没变则不发")
    void updateUserStatus_realTransition_enqueuesUserMail() {
        User pending = savedUser();
        when(userRepository.findById(1L)).thenReturn(Optional.of(pending));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        service().updateUserStatus(1L, true, 2L);
        verify(reviewMailQueue).enqueueStatusChangeAfterCommit(pending, true);

        User enabled = savedUser();
        enabled.setEnabled(true);
        when(userRepository.findById(1L)).thenReturn(Optional.of(enabled));
        service().updateUserStatus(1L, false, 2L);
        verify(reviewMailQueue).enqueueStatusChangeAfterCommit(enabled, false);

        clearInvocations(reviewMailQueue);
        service().updateUserStatus(1L, false, 2L);
        verify(reviewMailQueue, never()).enqueueStatusChangeAfterCommit(any(), anyBoolean());
    }

    @Test
    @DisplayName("OP-127 审核审计带开关快照：事后能看出他为什么在等审核")
    void register_auditRecordsApprovalSwitchSnapshot() {
        when(userRepository.existsByEmail("buyer@example.com")).thenReturn(false);
        when(passwordEncoder.encode("secret123")).thenReturn("encoded");
        when(userRepository.save(any(User.class))).thenReturn(savedUser());
        when(systemSettingService.getValue("registration_approval", "true")).thenReturn("false");

        service().register(registerRequest());

        ArgumentCaptor<String> detail = ArgumentCaptor.forClass(String.class);
        verify(logService).logAfterCommit(eq("REGISTER"), eq("USER"), any(), any(), detail.capture());
        // 开关是可被管理员随时改的，且改的是**行为**而不是某一条记录 ——
        // 只记"某人注册了"，事后无法解释他为什么直接可登录。
        assertTrue(detail.getValue().contains("注册审核开关=false"),
                "审计必须记下当时的开关值，实际：" + detail.getValue());
        assertTrue(detail.getValue().contains("已直接启用"),
                "还应说明该开关当时意味着什么，实际：" + detail.getValue());
    }

    // ---------- R-04：管理员操作的三条授权不变量 ----------

    /** 造一个管理员账号（角色 / 启用状态显式传，避免用例之间靠默认值猜）。 */
    private User admin(long id, String email, boolean enabled) {
        User u = new User();
        u.setId(id);
        u.setEmail(email);
        u.setName("管理员" + id);
        u.setPassword("encoded");
        u.setRole("ADMIN");
        u.setEnabled(enabled);
        return u;
    }

    @Test
    @DisplayName("R-04 不变量一：管理员降级自己 → 拒绝，且不落库、不记账")
    void updateUserRole_selfDemote_denied() {
        User me = admin(1L, "me@example.com", true);
        when(userRepository.findById(1L)).thenReturn(Optional.of(me));

        assertThrows(AccessDeniedException.class, () -> service().updateUserRole(1L, "USER", 1L));

        // 拒绝必须是"什么都没发生"：只抛异常但已经写库，等于既报错又生效。
        verify(userRepository, never()).save(any(User.class));
        verifyNoInteractions(logService);
    }

    @Test
    @DisplayName("R-04 不变量一：管理员禁用自己 → 拒绝，且不落库")
    void updateUserStatus_selfDisable_denied() {
        User me = admin(1L, "me@example.com", true);
        when(userRepository.findById(1L)).thenReturn(Optional.of(me));

        assertThrows(AccessDeniedException.class, () -> service().updateUserStatus(1L, false, 1L));

        verify(userRepository, never()).save(any(User.class));
        verifyNoInteractions(logService);
    }

    @Test
    @DisplayName("R-04 不变量一：启用自己不受影响（只拦「摧毁入口」的方向）")
    void updateUserStatus_selfEnable_allowed() {
        User me = admin(1L, "me@example.com", true);
        me.setEnabled(false);
        when(userRepository.findById(1L)).thenReturn(Optional.of(me));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        assertTrue(service().updateUserStatus(1L, true, 1L).getEnabled());
    }

    @Test
    @DisplayName("R-04 不变量二：可用管理员只剩 1 个时降级 → 拒绝（服务层不依赖调用方是 ADMIN）")
    void updateUserRole_lastUsableAdmin_denied() {
        User last = admin(1L, "last@example.com", true);
        when(userRepository.findById(1L)).thenReturn(Optional.of(last));
        // 悲观锁返回的就是当下最新的 ADMIN 行；其中只有 1 个 enabled=true → 必须拒绝。
        when(userRepository.lockByRole("ADMIN")).thenReturn(List.of(last));

        // callerId=9L 模拟"入口换成非管理员调用方"的情形：今天 HTTP 上走不到（自降会先被
        // 不变量一拦下），但这正是"上位规则要能独立成立"的意思——否则换入口时会静默失守。
        assertThrows(AccessDeniedException.class, () -> service().updateUserRole(1L, "USER", 9L));

        verify(userRepository, never()).save(any(User.class));
    }

    @Test
    @DisplayName("R-04 不变量二：可用管理员只剩 1 个时禁用 → 拒绝（禁用与降级共用同一临界区）")
    void updateUserStatus_lastUsableAdmin_denied() {
        User last = admin(1L, "last@example.com", true);
        when(userRepository.findById(1L)).thenReturn(Optional.of(last));
        when(userRepository.lockByRole("ADMIN")).thenReturn(List.of(last));

        assertThrows(AccessDeniedException.class, () -> service().updateUserStatus(1L, false, 9L));

        verify(userRepository, never()).save(any(User.class));
    }

    @Test
    @DisplayName("R-04 不变量二：还有别的可用管理员时，降级另一个管理员放行（交接流程靠它）")
    void updateUserRole_otherAdminWithPeer_persists() {
        User other = admin(2L, "other@example.com", true);
        when(userRepository.findById(2L)).thenReturn(Optional.of(other));
        // 锁内看到两个 enabled=true 的 ADMIN → 移除其中一个不会让系统失去最后一个可用管理员。
        when(userRepository.lockByRole("ADMIN"))
                .thenReturn(List.of(other, admin(1L, "caller@example.com", true)));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        UserResponse resp = service().updateUserRole(2L, "USER", 1L);

        assertEquals("USER", resp.getRole());
        verify(logService).logAfterCommit(eq("UPDATE"), eq("USER"), eq(2L), any(), contains("变更用户角色"));
    }

    @Test
    @DisplayName("R-04 不变量二：已禁用的旧管理员被降级不占名额，连锁都不加")
    void updateUserRole_disabledAdmin_notCounted() {
        User stale = admin(2L, "stale@example.com", false);
        when(userRepository.findById(2L)).thenReturn(Optional.of(stale));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        service().updateUserRole(2L, "USER", 1L);

        // 一个登不进来的 ADMIN 本来就不该拦住这次降级；顺带证明加锁不是无脑执行——
        // 只有"真的可能减少可用管理员"时才付这一次 FOR UPDATE。
        verify(userRepository, never()).lockByRole(anyString());
    }

    @Test
    @DisplayName("R-04 不变量三：重置同级（另一个 ADMIN）的密码 → 拒绝，且不碰密码编码器")
    void adminResetPassword_peerAdmin_denied() {
        User peer = admin(2L, "peer@example.com", true);
        when(userRepository.findById(2L)).thenReturn(Optional.of(peer));

        assertThrows(AccessDeniedException.class,
                () -> service().adminResetPassword(2L, "NewPass1234", 1L));

        verifyNoInteractions(passwordEncoder);
        verify(userRepository, never()).save(any(User.class));
    }

    @Test
    @DisplayName("注册：UTF-8 超过 72 字节 → 在 encode 之前拒绝，不落库")
    void register_passwordOver72Utf8Bytes_rejectedBeforeEncode() {
        // 25 个汉字 = 75 字节，字符数仍落在 @Size(min=12) 内，Bean Validation 挡不住。
        RegisterRequest req = registerRequest();
        req.setPassword("密".repeat(25));

        RuntimeException ex = assertThrows(RuntimeException.class, () -> service().register(req));

        assertEquals("PASSWORD_TOO_LONG", ex.getMessage());
        verify(passwordEncoder, never()).encode(any());
        verify(userRepository, never()).save(any());
    }

    @Test
    @DisplayName("注册：恰好 72 字节 → 仍交给编码器")
    void register_passwordExactly72Utf8Bytes_encoded() {
        RegisterRequest req = registerRequest();
        req.setPassword("a".repeat(72));
        when(userRepository.existsByEmail("buyer@example.com")).thenReturn(false);
        when(passwordEncoder.encode("a".repeat(72))).thenReturn("encoded-72");
        when(userRepository.save(any(User.class))).thenReturn(savedUser());
        when(systemSettingService.getValue("registration_approval", "true")).thenReturn("true");

        service().register(req);

        verify(passwordEncoder).encode("a".repeat(72));
    }

    @Test
    @DisplayName("管理员重置：UTF-8 超过 72 字节 → 哈希与版本号都不动")
    void adminResetPassword_passwordOver72Utf8Bytes_leavesHashUntouched() {
        User buyer = savedUser();
        String before = buyer.getPassword();
        Long versionBefore = buyer.getTokenVersion();
        when(userRepository.findById(1L)).thenReturn(Optional.of(buyer));

        RuntimeException ex = assertThrows(RuntimeException.class,
                () -> service().adminResetPassword(1L, "密".repeat(25), 2L));

        assertEquals("PASSWORD_TOO_LONG", ex.getMessage());
        assertEquals(before, buyer.getPassword(), "超长口令不得改写库中哈希");
        assertEquals(versionBefore, buyer.getTokenVersion(), "拒绝时不得自增 token 版本");
        verify(passwordEncoder, never()).encode(any());
        verify(userRepository, never()).save(any());
    }

    @Test
    @DisplayName("管理员重置：恰好 72 字节 → 照常加密")
    void adminResetPassword_passwordExactly72Utf8Bytes_encoded() {
        User buyer = savedUser();
        when(userRepository.findById(1L)).thenReturn(Optional.of(buyer));
        when(passwordEncoder.encode("a".repeat(72))).thenReturn("encoded-72");
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        service().adminResetPassword(1L, "a".repeat(72), 2L);

        verify(passwordEncoder).encode("a".repeat(72));
    }

    @Test
    @DisplayName("R-04 不变量三：重置下级（USER）的密码照常放行")
    void adminResetPassword_subordinate_allowed() {
        User buyer = savedUser(); // role=USER
        when(userRepository.findById(1L)).thenReturn(Optional.of(buyer));
        when(passwordEncoder.encode("NewPass1234")).thenReturn("encoded-new");
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        service().adminResetPassword(1L, "NewPass1234", 2L);

        verify(passwordEncoder).encode("NewPass1234");
    }
}
