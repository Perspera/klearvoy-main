package com.klearvoy.util;

import com.klearvoy.entity.User;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.Date;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 绝对会话寿命：滑动续期必须保住首次签发的起点，不能靠重写 {@code iat} 把会话无限延长。
 *
 * <p>不起 Spring 上下文。{@code JwtUtils} 的 {@code @Value} 字段用 {@link ReflectionTestUtils}
 * 直接设，和 {@code AliOssUtilTest} 同一做法。
 */
class JwtUtilsTest {

    private static final String SECRET = "test-secret-key-at-least-32-bytes-long-for-hs256!!";
    private static final long DAY_MS = 86_400_000L;
    private static final long SEVEN_DAYS_MS = 7 * DAY_MS;

    private JwtUtils jwt;

    @BeforeEach
    void setUp() {
        jwt = new JwtUtils();
        ReflectionTestUtils.setField(jwt, "jwtSecret", SECRET);
        ReflectionTestUtils.setField(jwt, "jwtExpiration", DAY_MS);
        ReflectionTestUtils.setField(jwt, "absoluteExpiration", SEVEN_DAYS_MS);
    }

    @Test
    @DisplayName("登录签发：会话起点就是现在，未超过绝对寿命")
    void loginToken_sessionStartsNow() {
        String token = jwt.generateTokenWithRole(user(), "USER", 0L);

        long started = jwt.extractSessionStartedAt(token).getTime();
        assertTrue(Math.abs(started - System.currentTimeMillis()) < 5_000,
                "首次签发的会话起点应是当前时间");
        assertFalse(jwt.isAbsoluteSessionExceeded(token));
        long remaining = jwt.extractExpiration(token).getTime() - System.currentTimeMillis();
        assertTrue(remaining > DAY_MS - 5_000 && remaining <= DAY_MS);
    }

    @Test
    @DisplayName("绝对寿命内续期：新 token 的 exp 滑动，会话起点不变")
    void refreshWithinCap_preservesSessionStartAndSlidesExp() {
        Date start = new Date(System.currentTimeMillis() - 2 * DAY_MS);
        String original = jwt.generateTokenWithRole(user(), "USER", 3L, start);

        String refreshed = jwt.generateTokenWithRole(
                user(), "USER", 3L, jwt.extractSessionStartedAt(original));

        assertEquals(start.getTime(), jwt.extractSessionStartedAt(refreshed).getTime(),
                "续期必须拷贝原会话起点，不能改成这次重签的时间");
        assertFalse(jwt.isAbsoluteSessionExceeded(refreshed));
        long remaining = jwt.extractExpiration(refreshed).getTime() - System.currentTimeMillis();
        assertTrue(remaining > DAY_MS - 5_000 && remaining <= DAY_MS,
                "寿命内的滑动续期仍应给出完整的 jwt.expiration");
        long issuedAt = jwt.extractClaim(refreshed, claims -> claims.getIssuedAt().getTime());
        assertTrue(issuedAt - start.getTime() > DAY_MS,
                "单枚 token 的 iat 仍是本次签发时间；绝对寿命看会话起点，不看 iat");
    }

    @Test
    @DisplayName("会话起点已超过绝对寿命：即使 exp 还在将来，也判定为超出")
    void sessionStartPastCap_isExceededEvenIfExpRemains() {
        Date start = new Date(System.currentTimeMillis() - 8 * DAY_MS);
        String token = jwt.generateTokenWithRole(user(), "USER", 0L, start);

        assertTrue(jwt.extractExpiration(token).after(new Date()),
                "这枚 token 的 exp 仍在将来——单靠 exp 看不出会话已经滑过绝对上限");
        assertTrue(jwt.isAbsoluteSessionExceeded(token));
    }

    @Test
    @DisplayName("存量 token 没有会话起点声明：回落到 iat；过旧的 iat 视为超出")
    void legacyToken_fallsBackToIat() {
        String stale = legacyToken(System.currentTimeMillis() - 8 * DAY_MS);
        String fresh = legacyToken(System.currentTimeMillis() - 60 * 60 * 1000L);

        assertTrue(jwt.isAbsoluteSessionExceeded(stale),
                "没有 sia 时用 iat 当会话起点，超过绝对寿命必须拒绝");
        assertFalse(jwt.isAbsoluteSessionExceeded(fresh));

        Date carried = jwt.extractSessionStartedAt(fresh);
        String refreshed = jwt.generateTokenWithRole(user(), "USER", 0L, carried);
        assertEquals(carried.getTime(), jwt.extractSessionStartedAt(refreshed).getTime(),
                "第一次续期要把回落得到的 iat 写进 sia，之后不能再被新 iat 冲掉");
    }

    @Test
    @DisplayName("jwt.secret 为空 → 启动阶段即失败（不再拖到首个登录请求）")
    void emptySecret_failsAtStartup() {
        JwtUtils withoutSecret = new JwtUtils();
        ReflectionTestUtils.setField(withoutSecret, "jwtSecret", "");
        assertThrows(IllegalStateException.class, withoutSecret::validateSecret);

        ReflectionTestUtils.setField(withoutSecret, "jwtSecret", (Object) null);
        assertThrows(IllegalStateException.class, withoutSecret::validateSecret);
    }

    @Test
    @DisplayName("jwt.secret 不足 32 字节 → 启动阶段即失败（HS256 需要 256 bit）")
    void shortSecret_failsAtStartup() {
        JwtUtils shortSecret = new JwtUtils();
        ReflectionTestUtils.setField(shortSecret, "jwtSecret", "too-short-secret");
        assertThrows(IllegalStateException.class, shortSecret::validateSecret);
    }

    @Test
    @DisplayName("jwt.secret 恰好 32 字节 → 校验通过")
    void validSecret_passes() {
        JwtUtils valid = new JwtUtils();
        ReflectionTestUtils.setField(valid, "jwtSecret", "12345678901234567890123456789012");
        assertDoesNotThrow(valid::validateSecret);
    }

    private static User user() {
        User user = new User();
        user.setEmail("session@klearvoy.com");
        user.setName("Session");
        user.setRole("USER");
        user.setEnabled(true);
        user.setTokenVersion(0L);
        return user;
    }

    /** 部署前签发的 token：只有 iat / exp，没有会话起点声明。exp 故意留在将来。 */
    private static String legacyToken(long issuedAtMs) {
        SecretKey key = Keys.hmacShaKeyFor(SECRET.getBytes(StandardCharsets.UTF_8));
        return Jwts.builder()
                .subject("session@klearvoy.com")
                .claim("role", "USER")
                .claim("ver", 0L)
                .issuedAt(new Date(issuedAtMs))
                .expiration(new Date(System.currentTimeMillis() + 60 * 60 * 1000L))
                .signWith(key, Jwts.SIG.HS256)
                .compact();
    }
}
