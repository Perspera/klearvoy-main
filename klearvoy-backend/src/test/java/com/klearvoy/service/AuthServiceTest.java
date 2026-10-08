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
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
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
    @Mock
    private SystemSettingService systemSettingService;

    private AuthService service() {
        return service(false);
    }

    /**
     * @param cookieSecure OP-125：模拟 {@code app.jwt.cookie-secure}。
     *                     {@code true} = 生产（不回传 accessToken），{@code false} = dev。
     */
    private AuthService service(boolean cookieSecure) {
        AuthService svc = new AuthService(userRepository, passwordEncoder, jwtUtils,
                authenticationManager, logService, rateLimiter, systemSettingService);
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

        assertNotNull(resp);
        assertEquals("buyer@example.com", resp.getEmail());
        assertEquals("USER", resp.getRole());
        ArgumentCaptor<User> captor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(captor.capture());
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

        service().register(registerRequest());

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

    @Test
    @DisplayName("用户列表分页：返回 Page 而非全表 List，且按 createdAt 倒序")
    void getAllUsers_returnsPage() {
        User u = savedUser();
        when(userRepository.findAll(any(Pageable.class)))
                .thenReturn(new PageImpl<>(java.util.List.of(u), PageRequest.of(0, 10), 1));

        Page<UserResponse> result = service().getAllUsers(0, 10, null);

        assertEquals(1, result.getTotalElements());
        assertEquals("buyer@example.com", result.getContent().get(0).getEmail());

        ArgumentCaptor<Pageable> captor = ArgumentCaptor.forClass(Pageable.class);
        verify(userRepository).findAll(captor.capture());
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
        when(userRepository.findAll(any(Pageable.class)))
                .thenReturn(new PageImpl<>(java.util.List.of(), PageRequest.of(0, 10), 0));

        service().getAllUsers(-3, 100000, null);

        ArgumentCaptor<Pageable> captor = ArgumentCaptor.forClass(Pageable.class);
        verify(userRepository).findAll(captor.capture());
        assertEquals(0, captor.getValue().getPageNumber());
        assertEquals(500, captor.getValue().getPageSize());
    }

    @Test
    @DisplayName("用户列表搜索：走 DB 层过滤并转义 LIKE 通配符，不再全表取回后前端过滤")
    void getAllUsers_searchEscapesWildcards() {
        when(userRepository.searchByKeyword(anyString(), any(Pageable.class)))
                .thenReturn(new PageImpl<>(java.util.List.of(), PageRequest.of(0, 10), 0));

        service().getAllUsers(0, 10, "  100%_a  ");

        ArgumentCaptor<String> kw = ArgumentCaptor.forClass(String.class);
        verify(userRepository).searchByKeyword(kw.capture(), any(Pageable.class));
        // 两端空白去掉、转小写，% 与 _ 按字面量匹配（否则 `%` 会让查询退化成全表扫描）。
        // 转义符是 '!'（不是反斜杠）：Hibernate 把 JPQL 里的反斜杠渲染成两字符字面量，H2 会报错，
        // 故 LikePattern 改用 '!'——详见 LikePattern 类注释。
        assertEquals("100!%!_a", kw.getValue());
        verify(userRepository, never()).findAll(any(Pageable.class));
    }

    @Test
    @DisplayName("用户列表搜索：空白关键字退回全量分页，不做无谓的 LIKE 查询")
    void getAllUsers_blankSearchFallsBackToFindAll() {
        when(userRepository.findAll(any(Pageable.class)))
                .thenReturn(new PageImpl<>(java.util.List.of(), PageRequest.of(0, 10), 0));

        service().getAllUsers(0, 10, "   ");

        verify(userRepository, never()).searchByKeyword(anyString(), any(Pageable.class));
    }
}
