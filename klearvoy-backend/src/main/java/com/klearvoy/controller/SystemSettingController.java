package com.klearvoy.controller;

import com.klearvoy.dto.request.SettingsUpdateRequest;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.SettingsResponse;
import com.klearvoy.service.SystemSettingService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
public class SystemSettingController {

    private final SystemSettingService settingService;

    public SystemSettingController(SystemSettingService settingService) {
        this.settingService = settingService;
    }

    /**
     * 公开接口 - 前端公开页面读取网站设置（仅返回 SITE 分组）
     */
    @GetMapping("/api/public/settings")
    public ResponseEntity<ApiResponse<SettingsResponse>> getPublicSettings() {
        return ResponseEntity.ok(ApiResponse.success("查询成功",
                settingService.getAll("SITE")));
    }

    /**
     * 管理端 - 获取所有设置（可按 group 筛选）
     */
    @GetMapping("/api/admin/settings")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<SettingsResponse>> getSettings(
            @RequestParam(required = false) String group) {
        return ResponseEntity.ok(ApiResponse.success("查询成功",
                settingService.getAll(group)));
    }

    /**
     * 管理端 - 批量更新设置
     */
    @PutMapping("/api/admin/settings")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<SettingsResponse>> updateSettings(
            @RequestBody SettingsUpdateRequest request) {
        return ResponseEntity.ok(ApiResponse.success("更新成功",
                settingService.batchUpdate(request.getSettings())));
    }
}
