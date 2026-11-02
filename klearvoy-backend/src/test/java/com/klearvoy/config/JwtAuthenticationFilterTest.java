package com.klearvoy.config;

import com.klearvoy.entity.User;
import com.klearvoy.service.CustomUserDetailsService;
import com.klearvoy.util.JwtUtils;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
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
import org.springframework.test.util.ReflectionTestUtils;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.Date;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.eq;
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
    @DisplayName("cookie MaxAge 由 jwt.expiration 推导，不再写死 86400")
    void cookieMaxAge_derivedFromJwtExpiration() {
        when(jwtUtils.getJwtExpiration()).thenReturn(3_600_000L); // 1 小时
        MockHttpServletResponse resp = new MockHttpServletResponse();

        filter.setJwtCookie(resp, "some.jwt.token");

        Cookie cookie = resp.getCookie("klearvoy_token");
        assertNotNull(cookie);
        assertEquals(3_600, cookie.getMaxAge(),
                "token 寿命调短后 Cookie 不能还活 24 小时（否则会产生只能 401 的死 Cookie）");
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

    // ===== OP-125：滑动续期的 X-New-Token 只在 dev 下发 =====

    /** 造一个"已过半衰期"的已认证请求，触发 sliding refresh。 */
    private MockHttpServletResponse runSlidingRefresh(JwtAuthenticationFilter target) throws Exception {
        User u = user("refresh@klearvoy.com", true);
        when(jwtUtils.extractUsername(TOKEN)).thenReturn(u.getEmail());
        when(userDetailsService.loadUserByUsername(u.getEmail())).thenReturn(u);
        when(jwtUtils.validateToken(TOKEN, u)).thenReturn(true);
        when(jwtUtils.extractTokenVersion(TOKEN)).thenReturn(0L);
        // 剩余寿命 < 半衰期 → 触发续期
        when(jwtUtils.extractExpiration(TOKEN)).thenReturn(new Date(System.currentTimeMillis() + 1_000L));
        when(jwtUtils.getJwtExpiration()).thenReturn(DAY_MS);
        Date sessionStart = new Date(System.currentTimeMillis() - DAY_MS);
        when(jwtUtils.extractSessionStartedAt(TOKEN)).thenReturn(sessionStart);
        when(jwtUtils.generateTokenWithRole(eq(u), eq("USER"), eq(0L), eq(sessionStart)))
                .thenReturn("refreshed.jwt.token");

        MockHttpServletResponse resp = new MockHttpServletResponse();
        target.doFilter(requestWithBearer(), resp, new MockFilterChain());
        return resp;
    }

    @Test
    @DisplayName("OP-125：cookie-secure=false（dev）→ 续期下发 X-New-Token")
    void slidingRefresh_dev_emitsNewTokenHeader() throws Exception {
        MockHttpServletResponse resp = runSlidingRefresh(filter);

        assertEquals("refreshed.jwt.token", resp.getHeader("X-New-Token"),
                "本地模式前端靠这个响应头刷 localStorage Bearer");
        assertNotNull(resp.getCookie("klearvoy_token"), "Cookie 也要同步续期");
    }

    @Test
    @DisplayName("OP-125：cookie-secure=true（生产）→ 续期不下发 X-New-Token，但 Cookie 仍续期")
    void slidingRefresh_prod_omitsNewTokenHeader() throws Exception {
        JwtAuthenticationFilter secureFilter = new JwtAuthenticationFilter(jwtUtils, userDetailsService, true);

        MockHttpServletResponse resp = runSlidingRefresh(secureFilter);

        assertNull(resp.getHeader("X-New-Token"),
                "生产同域靠 Cookie 续期；响应头里再带 token 等于把 HttpOnly 的防线又开一个口子");
        Cookie refreshed = resp.getCookie("klearvoy_token");
        assertNotNull(refreshed, "Cookie 续期不能因为不下发响应头就一并省掉");
        assertEquals("refreshed.jwt.token", refreshed.getValue());
    }

    // ===== 绝对会话寿命：滑动续期不能无限延长 =====

    private static final String REAL_SECRET = "test-secret-key-at-least-32-bytes-long-for-hs256!!";
    private static final long SEVEN_DAYS_MS = 7 * DAY_MS;

    private JwtUtils realJwt() {
        JwtUtils real = new JwtUtils();
        ReflectionTestUtils.setField(real, "jwtSecret", REAL_SECRET);
        ReflectionTestUtils.setField(real, "jwtExpiration", DAY_MS);
        ReflectionTestUtils.setField(real, "absoluteExpiration", SEVEN_DAYS_MS);
        return real;
    }

    /**
     * @param sessionStartedAtMs 写入 {@code sia}；{@code null} 表示存量 token，没有这个声明
     * @param expiresAtMs        token 自己的 exp。设成「很快到期」才会走进滑动续期
     */
    private String signedToken(String email, Long sessionStartedAtMs, long issuedAtMs, long expiresAtMs) {
        SecretKey key = Keys.hmacShaKeyFor(REAL_SECRET.getBytes(StandardCharsets.UTF_8));
        var builder = Jwts.builder()
                .subject(email)
                .claim("role", "USER")
                .claim("ver", 0L)
                .issuedAt(new Date(issuedAtMs))
                .expiration(new Date(expiresAtMs));
        if (sessionStartedAtMs != null) {
            builder.claim(JwtUtils.SESSION_STARTED_AT_CLAIM, sessionStartedAtMs);
        }
        return builder.signWith(key, Jwts.SIG.HS256).compact();
    }

    @Test
    @DisplayName("绝对寿命内、剩余不足一半 → 续期，新 token 保留原会话起点")
    void slidingRefresh_withinAbsoluteCap_keepsSessionStart() throws Exception {
        JwtUtils real = realJwt();
        JwtAuthenticationFilter realFilter = new JwtAuthenticationFilter(real, userDetailsService, false);
        User u = user("cap-ok@klearvoy.com", true);
        when(userDetailsService.loadUserByUsername(u.getEmail())).thenReturn(u);

        long start = System.currentTimeMillis() - 2 * DAY_MS;
        String token = signedToken(u.getEmail(), start,
                System.currentTimeMillis() - 20 * 60 * 60 * 1000L,
                System.currentTimeMillis() + 60_000L);
        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/auth/me");
        req.addHeader("Authorization", "Bearer " + token);

        MockHttpServletResponse resp = new MockHttpServletResponse();
        realFilter.doFilter(req, resp, new MockFilterChain());

        assertNotNull(SecurityContextHolder.getContext().getAuthentication(),
                "绝对寿命内的滑动续期仍应放行");
        assertNull(resp.getHeader("X-Auth-Error"));
        String renewed = resp.getHeader("X-New-Token");
        assertNotNull(renewed, "寿命内剩余不足一半时仍要续期");
        assertNotEquals(token, renewed);
        assertEquals(start, real.extractSessionStartedAt(renewed).getTime(),
                "续期后的会话起点必须仍是原来的，而不是这次重签的时间");
        Cookie cookie = resp.getCookie("klearvoy_token");
        assertNotNull(cookie);
        assertEquals(renewed, cookie.getValue());
        long remaining = real.extractExpiration(renewed).getTime() - System.currentTimeMillis();
        assertTrue(remaining > DAY_MS / 2, "续期后应重新获得一整段 jwt.expiration");
    }

    @Test
    @DisplayName("会话起点已超过绝对寿命 → 不续期、不认证，按 TOKEN_EXPIRED 清 cookie")
    void sessionStartPastAbsoluteCap_isRejectedWithoutRefresh() throws Exception {
        JwtUtils real = realJwt();
        JwtAuthenticationFilter realFilter = new JwtAuthenticationFilter(real, userDetailsService, false);
        User u = user("cap-past@klearvoy.com", true);
        when(userDetailsService.loadUserByUsername(u.getEmail())).thenReturn(u);

        long start = System.currentTimeMillis() - 8 * DAY_MS;
        // iat 很新、exp 还在将来：这正是滑动续期把寿命无限延长之后的形状。
        String token = signedToken(u.getEmail(), start,
                System.currentTimeMillis() - 60 * 60 * 1000L,
                System.currentTimeMillis() + 60_000L);
        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/auth/me");
        req.addHeader("Authorization", "Bearer " + token);

        MockHttpServletResponse resp = new MockHttpServletResponse();
        realFilter.doFilter(req, resp, new MockFilterChain());

        assertNull(SecurityContextHolder.getContext().getAuthentication(),
                "超过绝对寿命后不得写入认证上下文");
        assertEquals("TOKEN_EXPIRED", resp.getHeader("X-Auth-Error"));
        assertNull(resp.getHeader("X-New-Token"), "超过绝对寿命后不得再签发新 token");
        Cookie cleared = resp.getCookie("klearvoy_token");
        assertNotNull(cleared);
        assertEquals("", cleared.getValue());
        assertEquals(0, cleared.getMaxAge(), "与撤销一样清掉 cookie，迫使重新登录");
    }

    @Test
    @DisplayName("存量 token 没有会话起点、iat 已超过绝对寿命 → 同样拒绝且不续期")
    void legacyIatPastAbsoluteCap_isRejectedWithoutRefresh() throws Exception {
        JwtUtils real = realJwt();
        JwtAuthenticationFilter realFilter = new JwtAuthenticationFilter(real, userDetailsService, false);
        User u = user("cap-legacy@klearvoy.com", true);
        when(userDetailsService.loadUserByUsername(u.getEmail())).thenReturn(u);

        long issuedAt = System.currentTimeMillis() - 8 * DAY_MS;
        String token = signedToken(u.getEmail(), null, issuedAt, System.currentTimeMillis() + 60_000L);
        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/auth/me");
        req.addHeader("Authorization", "Bearer " + token);

        MockHttpServletResponse resp = new MockHttpServletResponse();
        realFilter.doFilter(req, resp, new MockFilterChain());

        assertNull(SecurityContextHolder.getContext().getAuthentication());
        assertEquals("TOKEN_EXPIRED", resp.getHeader("X-Auth-Error"));
        assertNull(resp.getHeader("X-New-Token"));
        Cookie cleared = resp.getCookie("klearvoy_token");
        assertNotNull(cleared);
        assertEquals(0, cleared.getMaxAge());
    }

    @Test
    @DisplayName("已过绝对寿命、剩余仍超过一半 → 同样不认证、不续期")
    void sessionPastCap_beforeRefreshWindow_isRejected() throws Exception {
        JwtUtils real = realJwt();
        JwtAuthenticationFilter realFilter = new JwtAuthenticationFilter(real, userDetailsService, false);
        User u = user("cap-early@klearvoy.com", true);
        when(userDetailsService.loadUserByUsername(u.getEmail())).thenReturn(u);

        long start = System.currentTimeMillis() - 8 * DAY_MS;
        // 剩余 20h > 半衰期 12h：若只在「准备续期」时检查，这条会被放行。
        String token = signedToken(u.getEmail(), start,
                System.currentTimeMillis() - 4 * 60 * 60 * 1000L,
                System.currentTimeMillis() + 20 * 60 * 60 * 1000L);
        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/auth/me");
        req.addHeader("Authorization", "Bearer " + token);

        MockHttpServletResponse resp = new MockHttpServletResponse();
        realFilter.doFilter(req, resp, new MockFilterChain());

        assertNull(SecurityContextHolder.getContext().getAuthentication());
        assertEquals("TOKEN_EXPIRED", resp.getHeader("X-Auth-Error"));
        assertNull(resp.getHeader("X-New-Token"), "还没到滑动窗口也不许补发新 token");
        Cookie cleared = resp.getCookie("klearvoy_token");
        assertNotNull(cleared);
        assertEquals(0, cleared.getMaxAge());
    }
}
