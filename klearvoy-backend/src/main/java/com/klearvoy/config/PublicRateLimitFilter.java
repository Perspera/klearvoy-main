package com.klearvoy.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.security.IpRateLimiter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpMethod;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Instant;
import java.util.Map;

/**
 * 公开端点的按 IP 限流（联系表单 / 注册），防止脚本刷库与邮箱轰炸。
 * 命中限流时返回 429 + {@code Retry-After}，与既有错误响应保持一致的 JSON 结构。
 */
@Component
public class PublicRateLimitFilter extends OncePerRequestFilter {

    private static final ObjectMapper OBJECT_MAPPER = new ObjectMapper();

    /**
     * 规则：路径 -> [窗口毫秒, 窗口内最大请求数]（按 IP）。
     *
     * <p>OP-50：联系表单从 10 次/分下调到 5 次/分——正常访客一分钟内不会提交两次以上，
     * 主要防线是蜜罐（见 {@code ContactCreateRequest#isHoneypotTriggered()}），限流只兜底。
     */
    private static final Map<String, long[]> RULES = Map.of(
            "/api/contacts", new long[]{60_000L, 5L},
            "/api/auth/register", new long[]{60_000L, 5L}
    );

    private final IpRateLimiter rateLimiter;

    public PublicRateLimitFilter(IpRateLimiter rateLimiter) {
        this.rateLimiter = rateLimiter;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        if (!HttpMethod.POST.name().equals(request.getMethod())) {
            return true;
        }
        return !RULES.containsKey(request.getRequestURI());
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        long[] rule = RULES.get(request.getRequestURI());
        String key = request.getRequestURI() + "|" + resolveClientIp(request);

        long retryAfterSeconds = rateLimiter.allow(key, (int) rule[1], rule[0]);
        if (retryAfterSeconds > 0) {
            writeRateLimited(response, retryAfterSeconds, request.getRequestURI());
            return;
        }

        filterChain.doFilter(request, response);
    }

    /**
     * 优先取反向代理（Nginx）强制写入的 X-Real-IP；其次 X-Forwarded-For 首值；最后直连地址。
     * 直接暴露 8080 时客户端可伪造上述头，部署必须经 Nginx 覆盖（见部署文档）。
     */
    private String resolveClientIp(HttpServletRequest request) {
        String realIp = request.getHeader("X-Real-IP");
        if (realIp != null && !realIp.isBlank()) {
            return realIp.trim();
        }
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        return request.getRemoteAddr();
    }

    private void writeRateLimited(HttpServletResponse response, long retryAfterSeconds, String path) throws IOException {
        ApiResponse<Object> body = new ApiResponse<>();
        body.setSuccess(false);
        body.setMessage("RATE_LIMITED");
        body.setDescription("请求过于频繁，请 " + retryAfterSeconds + " 秒后重试");
        body.setData(null);
        body.setTimestamp(Instant.now().toString());
        body.setPath(path);

        response.setStatus(429);
        response.setHeader("Retry-After", String.valueOf(retryAfterSeconds));
        response.setContentType("application/json");
        response.setCharacterEncoding("UTF-8");
        response.getWriter().write(OBJECT_MAPPER.writeValueAsString(body));
    }
}
