package com.klearvoy.config;

import jakarta.servlet.Filter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletRequest;
import jakarta.servlet.ServletResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.MDC;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.util.UUID;

/**
 * 为每个请求注入 requestId（O6 可观测性）：
 * <ul>
 *   <li>优先透传反向代理（Nginx）写入的 {@code X-Request-Id}（对应 nginx 的 {@code $request_id}）；
 *       缺失时生成 UUID。</li>
 *   <li>写入 SLF4J MDC（key={@code requestId}，见 logback pattern {@code %X{requestId:-}}），
 *       请求处理完在 finally 中清除，避免线程池复用串号。</li>
 *   <li>响应头回显同一 {@code X-Request-Id}，便于从前端/Nginx 访问日志一键串联整条调用链。</li>
 * </ul>
 * 取值只保留安全字符（字母/数字/._-），防止 header 注入脏字符污染日志与响应。
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class RequestIdFilter implements Filter {

    public static final String HEADER = "X-Request-Id";
    public static final String MDC_KEY = "requestId";

    private static final int MAX_LENGTH = 64;

    @Override
    public void doFilter(ServletRequest request, ServletResponse response, FilterChain chain)
            throws IOException, ServletException {
        String requestId = null;
        if (request instanceof HttpServletRequest httpRequest) {
            requestId = sanitize(httpRequest.getHeader(HEADER));
        }
        if (requestId == null || requestId.isEmpty()) {
            requestId = UUID.randomUUID().toString();
        }

        MDC.put(MDC_KEY, requestId);
        try {
            if (response instanceof HttpServletResponse httpResponse) {
                httpResponse.setHeader(HEADER, requestId);
            }
            chain.doFilter(request, response);
        } finally {
            MDC.remove(MDC_KEY);
        }
    }

    /** 只保留安全字符并截断，空/非法输入返回 null（由调用方生成 UUID）。 */
    private String sanitize(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String cleaned = raw.replaceAll("[^A-Za-z0-9._-]", "");
        if (cleaned.isEmpty()) {
            return null;
        }
        return cleaned.length() > MAX_LENGTH ? cleaned.substring(0, MAX_LENGTH) : cleaned;
    }
}
