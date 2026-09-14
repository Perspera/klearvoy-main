package com.klearvoy.config;

import com.klearvoy.entity.User;
import com.klearvoy.service.CustomUserDetailsService;
import com.klearvoy.util.JwtUtils;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.Date;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

/**
 * 禁用用户持有效 JWT 时不得被认证（旧 token 即时失效）。
 * 纯单元测试：不加载 Spring 上下文、不依赖数据库。
 */
@ExtendWith(MockitoExtension.class)
public class JwtAuthenticationFilterTest {

    private static final String TOKEN = "header.payload.signature";
    private static final long DAY_MS = 86_400_000L;

    @Mock
    private JwtUtils jwtUtils;

    @Mock
    private CustomUserDetailsService userDetailsService;

    private JwtAuthenticationFilter filter;

    @BeforeEach
    void setUp() {
        filter = new JwtAuthenticationFilter(jwtUtils, userDetailsService, false);
        SecurityContextHolder.clearContext();
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    private User user(String email, boolean enabled) {
        User u = new User();
        u.setEmail(email);
        u.setName("Tester");
        u.setRole("USER");
        u.setEnabled(enabled);
        return u;
    }

    private MockHttpServletRequest requestWithBearer() {
        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/auth/me");
        req.addHeader("Authorization", "Bearer " + TOKEN);
        return req;
    }

    @Test
    @DisplayName("禁用用户 + 有效JWT → 不被认证，置 ACCOUNT_DISABLED 并清 cookie")
    void disabledUserWithValidToken_isNotAuthenticated() throws Exception {
        User disabled = user("disabled@klearvoy.com", false);
        when(jwtUtils.extractUsername(TOKEN)).thenReturn(disabled.getEmail());
        when(userDetailsService.loadUserByUsername(disabled.getEmail())).thenReturn(disabled);
        when(jwtUtils.validateToken(TOKEN, disabled)).thenReturn(true);

        MockHttpServletResponse resp = new MockHttpServletResponse();
        filter.doFilter(requestWithBearer(), resp, new MockFilterChain());

        assertNull(SecurityContextHolder.getContext().getAuthentication(),
                "禁用用户不得被写入认证上下文");
        assertEquals("ACCOUNT_DISABLED", resp.getHeader("X-Auth-Error"));
        Cookie cleared = resp.getCookie("klearvoy_token");
        assertNotNull(cleared);
        assertEquals(0, cleared.getMaxAge(), "禁用时旧 cookie 应被清除");
    }

    @Test
    @DisplayName("启用用户 + 有效JWT → 正常认证")
    void enabledUserWithValidToken_isAuthenticated() throws Exception {
        User enabled = user("enabled@klearvoy.com", true);
        when(jwtUtils.extractUsername(TOKEN)).thenReturn(enabled.getEmail());
        when(userDetailsService.loadUserByUsername(enabled.getEmail())).thenReturn(enabled);
        when(jwtUtils.validateToken(TOKEN, enabled)).thenReturn(true);
        // 尚未过半衰期 → 不触发 sliding refresh
        when(jwtUtils.extractExpiration(TOKEN)).thenReturn(new Date(System.currentTimeMillis() + DAY_MS));
        when(jwtUtils.getJwtExpiration()).thenReturn(DAY_MS);

        MockHttpServletResponse resp = new MockHttpServletResponse();
        filter.doFilter(requestWithBearer(), resp, new MockFilterChain());

        var auth = SecurityContextHolder.getContext().getAuthentication();
        assertNotNull(auth);
        assertTrue(auth.isAuthenticated());
        assertSame(enabled, auth.getPrincipal());
        assertNull(resp.getHeader("X-Auth-Error"));
    }

    @Test
    @DisplayName("改密后旧版本 token → 不被认证，置 INVALID_TOKEN 并清 cookie（OP-33）")
    void staleTokenVersion_isRejected() throws Exception {
        User user = user("rotated@klearvoy.com", true);
        user.setTokenVersion(1L); // 重置密码后版本已 +1
        when(jwtUtils.extractUsername(TOKEN)).thenReturn(user.getEmail());
        when(userDetailsService.loadUserByUsername(user.getEmail())).thenReturn(user);
        when(jwtUtils.validateToken(TOKEN, user)).thenReturn(true);
        when(jwtUtils.extractTokenVersion(TOKEN)).thenReturn(0L); // 改密前签发的 token 携带旧版本

        MockHttpServletResponse resp = new MockHttpServletResponse();
        filter.doFilter(requestWithBearer(), resp, new MockFilterChain());

        assertNull(SecurityContextHolder.getContext().getAuthentication(),
                "版本不一致的旧 token 不得被写入认证上下文");
        assertEquals("INVALID_TOKEN", resp.getHeader("X-Auth-Error"));
        Cookie cleared = resp.getCookie("klearvoy_token");
        assertNotNull(cleared);
        assertEquals(0, cleared.getMaxAge(), "撤销时旧 cookie 应被清除");
    }

    @Test
    @DisplayName("token 校验失败 → 不被认证")
    void invalidToken_isNotAuthenticated() throws Exception {
        User user = user("user@klearvoy.com", true);
        when(jwtUtils.extractUsername(TOKEN)).thenReturn(user.getEmail());
        when(userDetailsService.loadUserByUsername(user.getEmail())).thenReturn(user);
        when(jwtUtils.validateToken(TOKEN, user)).thenReturn(false);

        MockHttpServletResponse resp = new MockHttpServletResponse();
        filter.doFilter(requestWithBearer(), resp, new MockFilterChain());

        assertNull(SecurityContextHolder.getContext().getAuthentication());
    }

    // ===== cookie Secure 由配置控制 =====

    @Test
    @DisplayName("cookie-secure=true → Set-Cookie 含 Secure")
    void cookieSecure_whenEnabled() {
        JwtAuthenticationFilter secureFilter = new JwtAuthenticationFilter(jwtUtils, userDetailsService, true);
        MockHttpServletResponse resp = new MockHttpServletResponse();

        secureFilter.setJwtCookie(resp, "some.jwt.token");

        Cookie cookie = resp.getCookie("klearvoy_token");
        assertNotNull(cookie);
        assertTrue(cookie.getSecure(), "生产配置下 cookie 必须带 Secure");
        assertTrue(cookie.isHttpOnly());
        assertEquals(86400, cookie.getMaxAge());
    }

    @Test
    @DisplayName("cookie-secure=false（dev 默认）→ Set-Cookie 不带 Secure")
    void cookieSecure_whenDisabled() {
        MockHttpServletResponse resp = new MockHttpServletResponse();

        filter.setJwtCookie(resp, "some.jwt.token");

        Cookie cookie = resp.getCookie("klearvoy_token");
        assertNotNull(cookie);
        assertFalse(cookie.getSecure(), "默认（dev）不应带 Secure");
    }

    @Test
    @DisplayName("清除 cookie 时 Secure 属性与写入一致")
    void clearCookie_matchesSecureFlag() {
        JwtAuthenticationFilter secureFilter = new JwtAuthenticationFilter(jwtUtils, userDetailsService, true);
        MockHttpServletResponse resp = new MockHttpServletResponse();

        secureFilter.clearJwtCookie(resp);

        Cookie cookie = resp.getCookie("klearvoy_token");
        assertNotNull(cookie);
        assertTrue(cookie.getSecure());
        assertEquals(0, cookie.getMaxAge());
    }
}
