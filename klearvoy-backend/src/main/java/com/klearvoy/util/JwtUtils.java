
package com.klearvoy.util;

import io.jsonwebtoken.*;
import io.jsonwebtoken.security.Keys;
import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.HashMap;
import java.util.Map;
import java.util.function.Function;

@Component
public class JwtUtils {

    /**
     * 会话起点（epoch millis）。滑动续期会重写 {@code iat}，这个声明原样拷贝，
     * 用来执行 {@code jwt.absolute-expiration}。存量 token 没有它时回落到 {@code iat}。
     */
    public static final String SESSION_STARTED_AT_CLAIM = "sia";

    /** 与 {@code application.yml} 的 {@code jwt.absolute-expiration} 默认值一致：7 天。 */
    public static final long DEFAULT_ABSOLUTE_EXPIRATION_MS = 7L * 24 * 60 * 60 * 1000;

    @Value("${jwt.secret}")
    private String jwtSecret;

    /** 单枚 token 寿命（毫秒）。只认 {@code jwt.expiration}，不读 system_settings.jwt_expiration_hours。 */
    @Value("${jwt.expiration}")
    private Long jwtExpiration;

    @Value("${jwt.absolute-expiration:" + DEFAULT_ABSOLUTE_EXPIRATION_MS + "}")
    private Long absoluteExpiration;

    /** HS256 的最短密钥长度（256 bit）。低于它就签不出/验不了安全强度的 JWT。 */
    private static final int MIN_SECRET_BYTES = 32;

    /**
     * 启动即校验密钥。此前 {@code jwt.secret} 默认空串，问题被推迟到第一个登录请求：
     * {@code Keys.hmacShaKeyFor} 对空串抛 {@code WeakKeyException}，表现为 500。
     * 现在让应用在启动阶段就失败，配置问题在部署时暴露，而不是等用户登录。
     */
    @PostConstruct
    void validateSecret() {
        if (jwtSecret == null || jwtSecret.isBlank()) {
            throw new IllegalStateException(
                    "jwt.secret 未配置：请设置环境变量 JWT_SECRET（至少 32 字节），否则应用无法签发/校验登录令牌");
        }
        int bytes = jwtSecret.getBytes(StandardCharsets.UTF_8).length;
        if (bytes < MIN_SECRET_BYTES) {
            throw new IllegalStateException(
                    "jwt.secret 长度不足：按 UTF-8 计为 " + bytes + " 字节，HS256 至少需要 "
                            + MIN_SECRET_BYTES + " 字节");
        }
    }

    public Long getJwtExpiration() {
        return jwtExpiration;
    }

    private SecretKey getSigningKey() {
        byte[] keyBytes = jwtSecret.getBytes(StandardCharsets.UTF_8);
        return Keys.hmacShaKeyFor(keyBytes);
    }

    public String extractUsername(String token) {
        return extractClaim(token, Claims::getSubject);
    }

    public Date extractExpiration(String token) {
        return extractClaim(token, Claims::getExpiration);
    }

    public <T> T extractClaim(String token, Function<Claims, T> claimsResolver) {
        final Claims claims = extractAllClaims(token);
        return claimsResolver.apply(claims);
    }

    private Claims extractAllClaims(String token) {
        return Jwts.parser()
                .verifyWith(getSigningKey())
                .build()
                .parseSignedClaims(token)
                .getPayload();
    }

    private Boolean isTokenExpired(String token) {
        return extractExpiration(token).before(new Date());
    }

    public String generateToken(UserDetails userDetails) {
        Map<String, Object> claims = new HashMap<>();
        return createToken(claims, userDetails.getUsername(), null);
    }

    /**
     * OP-33：签发携带撤销版本号（ver 声明）。version 为 null（理论不发生）按 0 签，
     * 与 filter 对存量无 ver 声明 token 的处理一致。
     * 会话起点取当前时间（登录签发）。
     */
    public String generateTokenWithRole(UserDetails userDetails, String role, Long tokenVersion) {
        return generateTokenWithRole(userDetails, role, tokenVersion, null);
    }

    /**
     * @param sessionStartedAt 原 token 的会话起点。null 表示这次登录就是起点。
     *                         滑动续期要传入 {@link #extractSessionStartedAt} 的结果；
     *                         传 now 会把绝对寿命清零。
     */
    public String generateTokenWithRole(UserDetails userDetails, String role, Long tokenVersion,
                                        Date sessionStartedAt) {
        Map<String, Object> claims = new HashMap<>();
        claims.put("role", role);
        claims.put("ver", tokenVersion == null ? 0L : tokenVersion);
        return createToken(claims, userDetails.getUsername(), sessionStartedAt);
    }

    /** OP-33：提取撤销版本号；存量 token 无 ver 声明时按 0（与 token_version 默认值一致，平滑发布）。 */
    public Long extractTokenVersion(String token) {
        Long ver = extractClaim(token, claims -> claims.get("ver", Long.class));
        return ver == null ? 0L : ver;
    }

    /**
     * 会话起点。优先 {@code sia}；没有这个声明时回落 {@code iat}
     * （只发生在本次改动之前签发的 token 上）。
     */
    public Date extractSessionStartedAt(String token) {
        Claims claims = extractAllClaims(token);
        Long startedAt = longClaim(claims, SESSION_STARTED_AT_CLAIM);
        if (startedAt != null) {
            return new Date(startedAt);
        }
        return claims.getIssuedAt();
    }

    /**
     * 从会话起点算起是否已超过 {@code jwt.absolute-expiration}。
     * 只比较起点，不看这枚 token 自己的 exp——滑动续期会把 exp 不断往后推。
     * 没有起点也没有 iat 时拒绝（否则可以造一张没有时钟的 token 一直续）。
     */
    public boolean isAbsoluteSessionExceeded(String token) {
        Date started = extractSessionStartedAt(token);
        if (started == null) {
            return true;
        }
        return System.currentTimeMillis() - started.getTime() > absoluteExpiration;
    }

    private String createToken(Map<String, Object> claims, String subject, Date sessionStartedAt) {
        long now = System.currentTimeMillis();
        Date started = sessionStartedAt != null ? sessionStartedAt : new Date(now);
        claims.put(SESSION_STARTED_AT_CLAIM, started.getTime());
        return Jwts.builder()
                .claims(claims)
                .subject(subject)
                .issuedAt(new Date(now))
                .expiration(new Date(now + jwtExpiration))
                .signWith(getSigningKey(), Jwts.SIG.HS256)
                .compact();
    }

    private static Long longClaim(Claims claims, String name) {
        Object raw = claims.get(name);
        if (raw instanceof Number number) {
            return number.longValue();
        }
        return null;
    }

    public Boolean validateToken(String token, UserDetails userDetails) {
        final String username = extractUsername(token);
        return (username.equals(userDetails.getUsername()) && !isTokenExpired(token));
    }
}
