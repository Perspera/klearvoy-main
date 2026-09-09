package com.klearvoy.controller;

import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.util.AliOssUtil;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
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
 *   <li>{@code GET /api/public/health/readiness} —— readiness：探测 DB 连通与 OSS 配置状态，
 *       供发布流程/Nginx 在"接流量前"判断依赖是否就绪；DB 不可用返回 503。</li>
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

    @GetMapping("/api/public/health/readiness")
    public ResponseEntity<ApiResponse<Map<String, Object>>> readiness(HttpServletRequest request) {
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
        body.setData(null);
        body.setTimestamp(Instant.now().toString());
        body.setPath(request.getRequestURI());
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
