package com.klearvoy.controller;

import com.klearvoy.dto.request.AdminResetPasswordRequest;
import com.klearvoy.dto.request.UserRoleRequest;
import com.klearvoy.dto.request.UserStatusRequest;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.UserResponse;
import com.klearvoy.service.AuthService;
import jakarta.validation.Valid;
import org.springframework.data.domain.Page;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/admin/users")
@PreAuthorize("hasRole('ADMIN')")
public class UserAdminController {

    private final AuthService authService;

    public UserAdminController(AuthService authService) {
        this.authService = authService;
    }

    /** 用户列表分页（OP-49 遗留）：与其余后台列表同形，返回 Spring {@code Page}。 */
    @GetMapping
    public ResponseEntity<ApiResponse<Page<UserResponse>>> listUsers(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(required = false) String search) {
        return ResponseEntity.ok(ApiResponse.success("查询成功", authService.getAllUsers(page, size, search)));
    }

    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<UserResponse>> getUser(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.success("查询成功", authService.getUserById(id)));
    }

    @PutMapping("/{id}/status")
    public ResponseEntity<ApiResponse<UserResponse>> updateStatus(
            @PathVariable Long id, @RequestBody UserStatusRequest request) {
        return ResponseEntity.ok(ApiResponse.success("更新成功",
                authService.updateUserStatus(id, request.getEnabled())));
    }

    @PutMapping("/{id}/role")
    public ResponseEntity<ApiResponse<UserResponse>> updateRole(
            @PathVariable Long id, @RequestBody UserRoleRequest request) {
        return ResponseEntity.ok(ApiResponse.success("更新成功",
                authService.updateUserRole(id, request.getRole())));
    }

    /** 管理员代重置密码（采购商忘记密码/账号被锁时的人工兜底）。 */
    @PutMapping("/{id}/password")
    public ResponseEntity<ApiResponse<UserResponse>> resetPassword(
            @PathVariable Long id, @Valid @RequestBody AdminResetPasswordRequest request) {
        return ResponseEntity.ok(ApiResponse.success("密码已重置",
                authService.adminResetPassword(id, request.getNewPassword())));
    }
}
