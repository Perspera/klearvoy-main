package com.klearvoy.config;

import com.klearvoy.entity.User;
import com.klearvoy.repository.UserRepository;
import com.klearvoy.util.JwtUtils;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.http.HttpHeaders;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;

/**
 * 需要"真凭证"的集成测试的共用支撑（OP-76）。
 *
 * <p><b>为什么单独抽出来</b>：{@code AuthErrorChainIntegrationTest} 与 {@code FileConfirmIntegrationTest}
 * 都要"造一个真实用户 + 签一个真实 token"，而 token 的 claim 结构（{@code sub} = 邮箱、
 * {@code role}、{@code ver}、会话起点 {@code sia}）必须与 {@code JwtUtils.generateTokenWithRole}
 * **逐字一致**——抄成两份的话，哪天 claim 名改了只会修一份，另一份开始"莫名其妙 401"。
 * {@code sia} 取本次 {@code iat}：集成测试签的是「刚登录」的 token，不是滑动续出来的。
 *
 * <p>**为什么在测试里直接签 token 而不是调 {@code JwtUtils}**：要覆盖"签名不对"与"已过期"
 * 这两种失败，而生产方法只会签出有效 token；用同一套密钥手工签，才能把这两种状态造出来。
 * 密钥取自测试属性（{@code jwt.secret}），与运行时一致。
 */
final class AuthTestSupport {

    static final String TEST_SECRET = "test-secret-key-at-least-32-bytes-long-for-hs256!!";
    static final String ADMIN_EMAIL = "chain-admin@example.com";
    static final String USER_EMAIL = "chain-user@example.com";
    static final String DISABLED_EMAIL = "chain-disabled@example.com";
    /** R-03：登出链路专用账号——登出会把版本号自增，与别的用例共用邮箱会互相打乱版本预期。 */
    static final String LOGOUT_EMAIL = "chain-logout@example.com";

    private AuthTestSupport() {
    }

    /** 幂等造用户：同一个邮箱重复调用不会撞唯一约束（同一 Spring 上下文可能被多个测试类复用）。 */
    static User createUser(UserRepository repo, String email, String role, boolean enabled) {
        repo.findByEmail(email).ifPresent(repo::delete);
        User user = new User();
        user.setEmail(email);
        // 密码哈希不参与这条链路：鉴权走 JWT，过滤器只按邮箱取 UserDetails
        user.setPassword("$2a$10$integration-test-placeholder-hash");
        user.setName("链路测试-" + role);
        user.setRole(role);
        user.setEnabled(enabled);
        user.setTokenVersion(0L);
        return repo.save(user);
    }

    static String token(String email, String role, long tokenVersion, Duration validFor) {
        return token(email, role, tokenVersion, validFor, TEST_SECRET);
    }

    /** 用指定密钥签：{@code secret} 与 {@link #TEST_SECRET} 不同即造出"签名不对"的 token。 */
    static String token(String email, String role, long tokenVersion, Duration validFor, String secret) {
        Instant now = Instant.now();
        return Jwts.builder()
                .subject(email)
                .claim("role", role)
                .claim("ver", tokenVersion)
                .claim(JwtUtils.SESSION_STARTED_AT_CLAIM, now.toEpochMilli())
                .issuedAt(Date.from(now))
                .expiration(Date.from(now.plus(validFor)))
                .signWith(Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8)), Jwts.SIG.HS256)
                .compact();
    }

    static HttpHeaders bearer(String token) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        return headers;
    }
}
