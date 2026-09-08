package com.klearvoy.controller;

import com.klearvoy.dto.response.ApiResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 轻量健康检查（零依赖自建版）：供 Nginx 探活/外部轮询使用。
 * 返回统一 ApiResponse 结构：{ success, message, data: { status, time } }。
 * 后续若引入 spring-boot-starter-actuator 可平替为本端点。
 */
@RestController
public class PublicHealthController {

    @GetMapping("/api/public/health")
    public ResponseEntity<ApiResponse<Map<String, Object>>> health() {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("status", "UP");
        data.put("time", Instant.now().toString());
        return ResponseEntity.ok(ApiResponse.success("ok", data));
    }
}
