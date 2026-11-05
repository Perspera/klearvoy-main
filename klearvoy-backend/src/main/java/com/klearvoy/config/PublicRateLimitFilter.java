package com.klearvoy.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.klearvoy.common.ProductQueryLimits;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.security.IpRateLimiter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Instant;
import java.util.Map;
import java.util.Set;

/**
 * 公开端点的按 IP 限流（联系表单 / 注册 / 公开搜索），防止脚本刷库、邮箱轰炸与全表扫。
 * 命中限流时返回 429 + {@code Retry-After}，与既有错误响应保持一致的 JSON 结构。
 *
 * <p><b>R-05 起也管公开搜索</b>。为什么是这只过滤器而不是别处：本类的职责就是「公开端点按 IP
 * 限流」，公开搜索正是公开端点；给它在控制器里另搭一套计数，等于把同一件事做两遍。
 *
 * <p><b>只对「真的贵」的请求计数</b>：{@code GET /api/products} 是首页与列表页的主查询，
 * 一天几万次都正常，给整条端点装配额会把正常浏览一起限掉。贵的是两类，并且共用这一只
 * IP 桶：
 * <ul>
 *   <li>{@code search} 非空：{@code LIKE '%kw%'}，前导通配，无法用索引；</li>
 *   <li>{@code materialCodes} / {@code finishCodes} / {@code installCodes} 里有会进查询的
 *       code：多段 {@code EXISTS} + {@code IN}。空白和 {@code "all"} 会被服务层丢掉，不计数
 *       （口径见 {@link ProductQueryLimits#hasEffectiveCode}）。</li>
 * </ul>
 * 只翻页，或只按类目 / 系列 / 尺寸这些等值、区间条件浏览，<b>完全不进限流器</b>。
 */
@Component
public class PublicRateLimitFilter extends OncePerRequestFilter {

    private static final ObjectMapper OBJECT_MAPPER = new ObjectMapper();

    /**
     * 一条限流规则。
     *
     * @param method       只对该 HTTP 方法生效（{@code GET} 的公开读与 {@code POST} 的写入口是两回事）
     * @param windowMs     窗口长度
     * @param limit        窗口内最大请求数
     * @param plainParams  这些查询参数里任意一个 trim 后非空，规则就生效。空集表示不看普通参数
     * @param codeParams   这些多值参数里任意一个含会进 SQL 的 code，规则就生效。空集表示不看 code。
     *                     两个集合都空 = 无条件限流；有一个非空而请求一个都不满足 = 不计数
     */
    private record Rule(String method, long windowMs, int limit,
                        Set<String> plainParams, Set<String> codeParams) {

        boolean appliesTo(HttpServletRequest request) {
            if (!method.equals(request.getMethod())) {
                return false;
            }
            if (plainParams.isEmpty() && codeParams.isEmpty()) {
                return true;
            }
            for (String name : plainParams) {
                String value = request.getParameter(name);
                if (value != null && !value.isBlank()) {
                    return true;
                }
            }
            for (String name : codeParams) {
                if (ProductQueryLimits.hasEffectiveCode(request.getParameterValues(name))) {
                    return true;
                }
            }
            return false;
        }
    }

    /**
     * 规则：路径 -> 规则（按 IP）。
     *
     * <p>OP-50：联系表单从 10 次/分下调到 5 次/分——正常访客一分钟内不会提交两次以上，
     * 主要防线是蜜罐（见 {@code ContactCreateRequest#isHoneypotTriggered()}），限流只兜底。
     *
     * <p>R-05：{@code /api/products/search} 与 {@code /api/products} 上的贵查询各 60 次/分/IP。
     * 前者是**没有消费者的遗留端点**（前端 {@code lib/api.ts} 零调用），一并装上是为了不让它成为
     * 「换个 URL 就绕过配额」的旁路；后者才是前端真正在用的入口（{@code getProducts}）。
     * {@code /api/products} 的 60 次由关键字搜索和多值 code 筛选<b>共用一个桶</b>：分开计数的话，
     * 不带 search、只堆 code 就是绕过。60 是「人工浏览上限」的量级，远超任何真实访客。
     * 普通翻页不进这个桶。
     */
    private static final Map<String, Rule> RULES = Map.of(
            "/api/contacts", new Rule("POST", 60_000L, 5, Set.of(), Set.of()),
            "/api/auth/register", new Rule("POST", 60_000L, 5, Set.of(), Set.of()),
            "/api/products/search", new Rule("GET", 60_000L, 60, Set.of(), Set.of()),
            "/api/products", new Rule("GET", 60_000L, 60,
                    Set.of("search"),
                    Set.of("materialCodes", "finishCodes", "installCodes"))
    );

    private final IpRateLimiter rateLimiter;

    public PublicRateLimitFilter(IpRateLimiter rateLimiter) {
        this.rateLimiter = rateLimiter;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        Rule rule = RULES.get(request.getRequestURI());
        return rule == null || !rule.appliesTo(request);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        // shouldNotFilter 已保证 rule 存在且适用于本请求；这里不重复判空，避免出现
        // 「两处判断不一致 → 某条路径悄悄不被限流」这种最难发现的失效。
        Rule rule = RULES.get(request.getRequestURI());
        // 有条件的规则只在参数真正生效时进来，因此 key 里不含参数值，也不会与
        // 「普通翻页」混桶——那些请求根本没进来计数。关键字和多值 code 走同一条
        // URI|IP，所以堆 code 不能另开一个 60 次的桶。
        String key = request.getRequestURI() + "|" + resolveClientIp(request);

        long retryAfterSeconds = rateLimiter.allow(key, rule.limit(), rule.windowMs());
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
