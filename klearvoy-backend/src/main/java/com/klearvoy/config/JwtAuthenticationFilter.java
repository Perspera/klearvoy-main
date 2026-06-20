
package com.klearvoy.config;

import com.klearvoy.service.CustomUserDetailsService;
import com.klearvoy.util.JwtUtils;
import io.jsonwebtoken.ExpiredJwtException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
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

    public JwtAuthenticationFilter(JwtUtils jwtUtils, CustomUserDetailsService userDetailsService) {
        this.jwtUtils = jwtUtils;
        this.userDetailsService = userDetailsService;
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
                    UsernamePasswordAuthenticationToken authToken = new UsernamePasswordAuthenticationToken(
                            userDetails,
                            null,
                            userDetails.getAuthorities()
                    );
                    authToken.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
                    SecurityContextHolder.getContext().setAuthentication(authToken);

                    // Sliding expiration
                    long remaining = jwtUtils.extractExpiration(jwt).getTime() - System.currentTimeMillis();
                    long halfLife = jwtUtils.getJwtExpiration() / 2;
                    if (remaining < halfLife) {
                        String role = userDetails.getAuthorities().stream()
                                .findFirst()
                                .map(a -> a.getAuthority().replace("ROLE_", ""))
                                .orElse("USER");
                        String newToken = jwtUtils.generateTokenWithRole(userDetails, role);
                        response.setHeader("X-New-Token", newToken);
                        // Also update cookie
                        setJwtCookie(response, newToken);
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

    public static void setJwtCookie(HttpServletResponse response, String token) {
        Cookie cookie = new Cookie("klearvoy_token", token);
        cookie.setHttpOnly(true);
        cookie.setSecure(false); // Set true in production with HTTPS
        cookie.setPath("/");
        cookie.setMaxAge(86400); // 24 hours
        cookie.setAttribute("SameSite", "Lax");
        response.addCookie(cookie);
    }

    public static void clearJwtCookie(HttpServletResponse response) {
        Cookie cookie = new Cookie("klearvoy_token", "");
        cookie.setHttpOnly(true);
        cookie.setSecure(false);
        cookie.setPath("/");
        cookie.setMaxAge(0);
        cookie.setAttribute("SameSite", "Lax");
        response.addCookie(cookie);
    }
}
