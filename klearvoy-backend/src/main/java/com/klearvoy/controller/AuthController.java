
package com.klearvoy.controller;

import com.klearvoy.config.JwtAuthenticationFilter;
import com.klearvoy.dto.request.LoginRequest;
import com.klearvoy.dto.request.RegisterRequest;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.LoginResponse;
import com.klearvoy.dto.response.UserResponse;
import com.klearvoy.service.AuthService;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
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
                .body(ApiResponse.success("注册成功", user));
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

    @PostMapping("/logout")
    public ResponseEntity<ApiResponse<Void>> logout(HttpServletResponse response) {
        jwtAuthenticationFilter.clearJwtCookie(response);
        return ResponseEntity.ok(ApiResponse.success("已退出登录", null));
    }

    @GetMapping("/me")
    public ResponseEntity<ApiResponse<UserResponse>> getCurrentUser() {
        UserResponse user = authService.getCurrentUser();
        return ResponseEntity.ok(ApiResponse.success("获取成功", user));
    }
}
