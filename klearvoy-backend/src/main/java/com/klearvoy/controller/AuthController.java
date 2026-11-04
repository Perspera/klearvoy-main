
package com.klearvoy.controller;

import com.klearvoy.config.JwtAuthenticationFilter;
import com.klearvoy.dto.request.LoginRequest;
import com.klearvoy.dto.request.RegisterRequest;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.LoginResponse;
import com.klearvoy.dto.response.RegistrationAck;
import com.klearvoy.dto.response.UserResponse;
import com.klearvoy.entity.User;
import com.klearvoy.service.AuthService;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;
    private final JwtAuthenticationFilter jwtAuthenticationFilter;

    public AuthController(AuthService authService, JwtAuthenticationFilter jwtAuthenticationFilter) {
        this.authService = authService;
        this.jwtAuthenticationFilter = jwtAuthenticationFilter;
    }

    @PostMapping("/register")
    public ResponseEntity<ApiResponse<UserResponse>> register(@Valid @RequestBody RegisterRequest request) {
        UserResponse user = authService.register(request);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success(RegistrationAck.MESSAGE, user));
    }

    /**
     * 登录。
     *
     * <p><b>OP-125：token 只走 Cookie，不进响应体（prod）。</b>
     * {@link AuthService#loginAndIssueToken} 同时给出「写 Cookie 用的真 token」与
     * 「要发给客户端的响应体」——后者在 {@code app.jwt.cookie-secure=true}（生产）时
     * 不含 {@code accessToken}。controller 只负责把前者塞进 httpOnly Cookie，不读配置、
     * 也不做任何"抹掉字段"的动作，保持「controller 只做管道」这一层语义。
     */
    @PostMapping("/login")
    public ResponseEntity<ApiResponse<LoginResponse>> login(@Valid @RequestBody LoginRequest request,
                                                            HttpServletResponse response) {
        AuthService.LoginResult result = authService.loginAndIssueToken(request);
        // Set httpOnly cookie to prevent XSS token theft.
        // 这里用的是 tokenForCookie（真 token），不是响应体里那个（prod 为 null）。
        jwtAuthenticationFilter.setJwtCookie(response, result.tokenForCookie());
        return ResponseEntity.ok(ApiResponse.success("登录成功", result.response()));
    }

    /**
     * 登出。两件事：① 清 httpOnly Cookie（浏览器侧）；② 自增该用户的 {@code token_version}，
     * 让**已签发的 token 在服务端立即失效**——否则拿到过 cookie 副本的人（共用电脑、日志、代理）
     * 在有效期内仍能继续访问后台。
     *
     * <p>{@code authentication} 为空时（没带 token / token 已过期 / 无效）**只清 cookie**：
     * 登出必须是幂等且总能成功的动作，前端还要靠它清本地态。故本端点仍 {@code permitAll}，
     * 且不因"过期的 token"返回 401。
     */
    @PostMapping("/logout")
    public ResponseEntity<ApiResponse<Void>> logout(Authentication authentication,
                                                    HttpServletResponse response) {
        // 认证上下文为空不代表出错：匿名过滤器给的是字符串 principal，故这里按 User 类型判定。
        if (authentication != null && authentication.getPrincipal() instanceof User user) {
            authService.revokeTokensOnLogout(user.getId());
        }
        jwtAuthenticationFilter.clearJwtCookie(response);
        return ResponseEntity.ok(ApiResponse.success("已退出登录", null));
    }

    @GetMapping("/me")
    public ResponseEntity<ApiResponse<UserResponse>> getCurrentUser() {
        UserResponse user = authService.getCurrentUser();
        return ResponseEntity.ok(ApiResponse.success("获取成功", user));
    }
}
