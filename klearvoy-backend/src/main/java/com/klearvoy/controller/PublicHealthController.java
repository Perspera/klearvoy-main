package com.klearvoy.controller;

import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.util.AliOssUtil;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import javax.sql.DataSource;
import java.sql.Connection;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 轻量健康检查（零依赖自建版）：
 * <ul>
 *   <li>{@code GET /api/public/health} —— liveness：进程活着即 UP，供 Nginx/外部轮询探活。</li>
 *   <li>{@code GET /api/public/health/readiness} —— readiness：**只回整体聚合状态**
 *       {@code {status: "UP"|"DOWN"}}，不再暴露 DB/OSS 明细（公开面不泄露内部依赖拓扑）；
 *       DB 不可用返回 503。</li>
 *   <li>{@code GET /api/admin/health/readiness} —— 运维明细（ADMIN）：{@code status + checks + time}，
 *       供排障使用；走 {@code /api/admin/**} 的 ADMIN 兜底 + 方法注解两层。</li>
 * </ul>
 * 后续若引入 spring-boot-starter-actuator 可平替为本组端点。
 */
@RestController
public class PublicHealthController {

    private static final Logger log = LoggerFactory.getLogger(PublicHealthController.class);

    private final DataSource dataSource;
    private final AliOssUtil aliOssUtil;

    public PublicHealthController(DataSource dataSource, AliOssUtil aliOssUtil) {
        this.dataSource = dataSource;
        this.aliOssUtil = aliOssUtil;
    }

    @GetMapping("/api/public/health")
    public ResponseEntity<ApiResponse<Map<String, Object>>> health() {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("status", "UP");
        data.put("time", Instant.now().toString());
        return ResponseEntity.ok(ApiResponse.success("ok", data));
    }

    /**
     * 公开 readiness：**只返回聚合状态**，不暴露具体依赖项。
     *
     * <p>响应体（成功）：{@code {"success":true,"message":"ready","data":{"status":"UP"}}}
     * <br>响应体（失败）：HTTP 503，{@code data={"status":"DOWN"}}、{@code message=NOT_READY}、
     * {@code description=依赖未就绪}（不点名数据库或其它依赖）。
     * 需要 DB/OSS 明细请用 {@link #adminReadiness()}。
     */
    @GetMapping("/api/public/health/readiness")
    public ResponseEntity<ApiResponse<Map<String, Object>>> readiness(HttpServletRequest request) {
        boolean ready = "UP".equals(checkDb());
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("status", ready ? "UP" : "DOWN");

        if (ready) {
            return ResponseEntity.ok(ApiResponse.success("ready", data));
        }
        ApiResponse<Map<String, Object>> body = new ApiResponse<>();
        body.setSuccess(false);
        body.setMessage("NOT_READY");
        body.setDescription("依赖未就绪");
        body.setData(data);
        body.setTimestamp(Instant.now().toString());
        body.setPath(request.getRequestURI());
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(body);
    }

    /**
     * 运维明细 readiness（ADMIN）：保留 DB/OSS 逐项状态，语义与旧公开端点一致。
     *
     * <p>URL 层由 {@code SecurityConfig} 的 {@code /api/admin/**} 兜底为 ADMIN，
     * 方法注解再做一层，避免未来规则被误删时裸奔。
     */
    @PreAuthorize("hasRole('ADMIN')")
    @GetMapping("/api/admin/health/readiness")
    public ResponseEntity<ApiResponse<Map<String, Object>>> adminReadiness() {
        Map<String, Object> checks = new LinkedHashMap<>();
        String db = checkDb();
        String oss = aliOssUtil.isConfigured() ? "UP" : "DOWN";
        checks.put("db", db);
        checks.put("oss", oss);

        boolean ready = "UP".equals(db);
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("status", ready ? "UP" : "DOWN");
        data.put("checks", checks);
        data.put("time", Instant.now().toString());

        if (ready) {
            return ResponseEntity.ok(ApiResponse.success("ready", data));
        }
        ApiResponse<Map<String, Object>> body = new ApiResponse<>();
        body.setSuccess(false);
        body.setMessage("NOT_READY");
        body.setDescription("依赖未就绪：数据库不可用");
        body.setData(data);
        body.setTimestamp(Instant.now().toString());
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(body);
    }

    /** DB 连通探测：拿连接并 isValid(2s)；异常一律按 DOWN 处理，不让探针自身 500。 */
    private String checkDb() {
        try (Connection connection = dataSource.getConnection()) {
            return connection.isValid(2) ? "UP" : "DOWN";
        } catch (Exception e) {
            log.warn("readiness 检查 DB 失败: {}", e.getMessage());
            return "DOWN";
        }
    }
}
