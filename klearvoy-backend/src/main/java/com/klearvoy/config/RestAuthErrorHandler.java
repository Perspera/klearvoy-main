package com.klearvoy.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.klearvoy.common.ErrorCode;
import com.klearvoy.dto.response.ApiResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.time.Instant;

/**
 * 安全过滤器层的统一错误出口。
 *
 * <ul>
 *   <li>{@link #commence}：未认证（或认证被拒）访问受保护接口 → 401 + 结构化 {@link ApiResponse} JSON；
 *       依据 {@code JwtAuthenticationFilter} 先行写入的 {@code X-Auth-Error} 区分
 *       TOKEN_EXPIRED / INVALID_TOKEN / ACCOUNT_DISABLED，缺省为 UNAUTHORIZED。</li>
 *   <li>{@link #handle}：已认证但权限不足 → 403 + 结构化 {@link ApiResponse} JSON（ACCESS_DENIED）。</li>
 * </ul>
 *
 * 修复前：无自定义 AuthenticationEntryPoint/AccessDeniedHandler，未认证/越权请求返回空 body 403。
 */
@Component
public class RestAuthErrorHandler implements AuthenticationEntryPoint, AccessDeniedHandler {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Override
    public void commence(HttpServletRequest request, HttpServletResponse response,
                         AuthenticationException authException) throws IOException {
        ErrorCode code = resolveByXAuthError(response.getHeader("X-Auth-Error"));
        write(response, HttpServletResponse.SC_UNAUTHORIZED, code, request.getRequestURI());
    }

    @Override
    public void handle(HttpServletRequest request, HttpServletResponse response,
                       AccessDeniedException accessDeniedException) throws IOException {
        write(response, HttpServletResponse.SC_FORBIDDEN, ErrorCode.ACCESS_DENIED, request.getRequestURI());
    }

    private ErrorCode resolveByXAuthError(String xAuthError) {
        if (ErrorCode.TOKEN_EXPIRED.getCode().equals(xAuthError)) return ErrorCode.TOKEN_EXPIRED;
        if (ErrorCode.INVALID_TOKEN.getCode().equals(xAuthError)) return ErrorCode.INVALID_TOKEN;
        if (ErrorCode.ACCOUNT_DISABLED.getCode().equals(xAuthError)) return ErrorCode.ACCOUNT_DISABLED;
        return ErrorCode.UNAUTHORIZED;
    }

    private void write(HttpServletResponse response, int status, ErrorCode code, String path) throws IOException {
        ApiResponse<Object> body = new ApiResponse<>();
        body.setSuccess(false);
        body.setMessage(code.getCode());
        body.setDescription(code.getZh());
        body.setData(null);
        body.setTimestamp(Instant.now().toString());
        body.setPath(path);

        response.setStatus(status);
        response.setContentType("application/json");
        response.setCharacterEncoding("UTF-8");
        response.getWriter().write(objectMapper.writeValueAsString(body));
    }
}
