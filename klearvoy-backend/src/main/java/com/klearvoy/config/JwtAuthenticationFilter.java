
package com.klearvoy.config;

import com.klearvoy.service.CustomUserDetailsService;
import com.klearvoy.util.JwtUtils;
import io.jsonwebtoken.ExpiredJwtException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.lang.NonNull;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Arrays;

@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private final JwtUtils jwtUtils;
    private final CustomUserDetailsService userDetailsService;
    private final boolean cookieSecure;

    public JwtAuthenticationFilter(JwtUtils jwtUtils,
                                   CustomUserDetailsService userDetailsService,
                                   @Value("${app.jwt.cookie-secure:false}") boolean cookieSecure) {
        this.jwtUtils = jwtUtils;
        this.userDetailsService = userDetailsService;
        this.cookieSecure = cookieSecure;
    }

    @Override
    protected void doFilterInternal(@NonNull HttpServletRequest request,
                                    @NonNull HttpServletResponse response,
                                    @NonNull FilterChain filterChain) throws ServletException, IOException {
        String jwt = extractJwtFromRequest(request);
        if (jwt == null) {
            filterChain.doFilter(request, response);
            return;
        }

        try {
            String userEmail = jwtUtils.extractUsername(jwt);

            if (userEmail != null && SecurityContextHolder.getContext().getAuthentication() == null) {
                UserDetails userDetails = this.userDetailsService.loadUserByUsername(userEmail);

                if (jwtUtils.validateToken(jwt, userDetails)) {
                    // 被禁用用户即使持有效且未过期的 JWT 也不再放行——旧 token 即时失效。
                    // 不写入认证，交由 RestAuthErrorHandler 依据 X-Auth-Error 返回 401 + ACCOUNT_DISABLED。
                    if (!userDetails.isEnabled()) {
                        clearJwtCookie(response);
                        response.setHeader("X-Auth-Error", "ACCOUNT_DISABLED");
                    } else if (!isTokenVersionCurrent(jwt, userDetails)) {
                        // OP-33：改密/重置密码后 token_version 递增，旧 token 在此被拒（撤销机制）。
                        clearJwtCookie(response);
                        response.setHeader("X-Auth-Error", "INVALID_TOKEN");
                    } else if (jwtUtils.isAbsoluteSessionExceeded(jwt)) {
                        // 滑动续期会重签 iat。不设绝对上限的话，只要有人持续使用，会话就永不结束。
                        // 从 sia（存量 token 回落 iat）起超过 jwt.absolute-expiration 后，
                        // 即使这枚 token 的 exp 还在将来、甚至还没到续期窗口，也不再认证、不再签发。
                        // 出口与过期 token 相同：清 cookie + TOKEN_EXPIRED，前端走重新登录。
                        clearJwtCookie(response);
                        response.setHeader("X-Auth-Error", "TOKEN_EXPIRED");
                    } else {
                        UsernamePasswordAuthenticationToken authToken = new UsernamePasswordAuthenticationToken(
                                userDetails,
                                null,
                                userDetails.getAuthorities()
                        );
                        authToken.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
                        SecurityContextHolder.getContext().setAuthentication(authToken);

                        // Sliding expiration：只在绝对寿命之内。新 token 必须带上原来的会话起点。
                        long remaining = jwtUtils.extractExpiration(jwt).getTime() - System.currentTimeMillis();
                        long halfLife = jwtUtils.getJwtExpiration() / 2;
                        if (remaining < halfLife) {
                            String role = userDetails.getAuthorities().stream()
                                    .findFirst()
                                    .map(a -> a.getAuthority().replace("ROLE_", ""))
                                    .orElse("USER");
                            String newToken = jwtUtils.generateTokenWithRole(
                                    userDetails, role, getTokenVersion(userDetails),
                                    jwtUtils.extractSessionStartedAt(jwt));
                            // OP-125：X-New-Token 只在 dev 下发。
                            // 生产同域靠 Cookie 自动续期，响应头里再带一份新 token 对浏览器客户端
                            // 毫无用处，却把 token 又暴露给了「任何能读响应头的脚本」——正是 OP-125
                            // 要消灭的那个 XSS 面。web 侧读它的地方在 lib/api.ts（仅 localStorage 模式落库）。
                            if (!cookieSecure) {
                                response.setHeader("X-New-Token", newToken);
                            }
                            // Also update cookie
                            setJwtCookie(response, newToken);
                        }
                    }
                }
            }
        } catch (ExpiredJwtException e) {
            clearJwtCookie(response);
            response.setHeader("X-Auth-Error", "TOKEN_EXPIRED");
        } catch (Exception e) {
            clearJwtCookie(response);
            response.setHeader("X-Auth-Error", "INVALID_TOKEN");
        }

        filterChain.doFilter(request, response);
    }

    /** OP-33：token 的 ver 声明须与 users.token_version 一致；改密/重置密码后版本递增即撤销旧 token。 */
    private boolean isTokenVersionCurrent(String jwt, UserDetails userDetails) {
        return jwtUtils.extractTokenVersion(jwt).equals(getTokenVersion(userDetails));
    }

    private Long getTokenVersion(UserDetails userDetails) {
        return userDetails instanceof com.klearvoy.entity.User user
                ? user.getTokenVersion()
                : 0L;
    }

    /** Extract JWT from Authorization header or httpOnly cookie */
    private String extractJwtFromRequest(HttpServletRequest request) {
        // 1. Try Authorization header first (API clients)
        String authHeader = request.getHeader("Authorization");
        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            return authHeader.substring(7);
        }
        // 2. Try httpOnly cookie (browser clients)
        if (request.getCookies() != null) {
            return Arrays.stream(request.getCookies())
                    .filter(c -> "klearvoy_token".equals(c.getName()))
                    .map(Cookie::getValue)
                    .findFirst()
                    .orElse(null);
        }
        return null;
    }

    /**
     * 写入 httpOnly JWT cookie。
     * Secure 属性由配置 {@code app.jwt.cookie-secure} 控制——
     * dev 缺省 false，生产置 true（部署经 HTTPS 终止）。
     * 覆盖用环境变量 {@code APP_JWT_COOKIE_SECURE}，**不是** {@code JWT_COOKIE_SECURE}：
     * Spring 的松散绑定只把 {@code APP_JWT_COOKIE_SECURE} 映射到 {@code app.jwt.cookie-secure}；
     * 写 {@code JWT_COOKIE_SECURE} 会映射成 {@code jwt.cookie-secure}、无人读取，
     * 不报错也不生效（纯空操作）。该开关用于「证书还没签下来、纯 HTTP 阶段登录拿不到 Cookie」的救急场景。
     */
    public void setJwtCookie(HttpServletResponse response, String token) {
        Cookie cookie = new Cookie("klearvoy_token", token);
        cookie.setHttpOnly(true);
        cookie.setSecure(cookieSecure);
        cookie.setPath("/");
        // MaxAge 由 jwt.expiration 推导，不再写死 86400：否则把 token 寿命调成 1 小时或 7 天时，
        // 浏览器侧 Cookie 的存活时间会和 token 脱钩（Cookie 还在、请求却已被 401 拒绝）。
        // 除以 1000 取秒；null/非正（仅测试里未注入配置时）回落到 24 小时。
        long expirationMs = jwtUtils.getJwtExpiration() == null ? 0L : jwtUtils.getJwtExpiration();
        long maxAgeSeconds = expirationMs > 0 ? expirationMs / 1000 : 86400L;
        cookie.setMaxAge((int) Math.min(Integer.MAX_VALUE, Math.max(1L, maxAgeSeconds)));
        cookie.setAttribute("SameSite", "Lax");
        response.addCookie(cookie);
    }

    /**
     * 清除 JWT cookie。Secure 属性需与写入时一致，否则浏览器（Secure cookie）可能拒绝删除。
     */
    public void clearJwtCookie(HttpServletResponse response) {
        Cookie cookie = new Cookie("klearvoy_token", "");
        cookie.setHttpOnly(true);
        cookie.setSecure(cookieSecure);
        cookie.setPath("/");
        cookie.setMaxAge(0);
        cookie.setAttribute("SameSite", "Lax");
        response.addCookie(cookie);
    }
}
