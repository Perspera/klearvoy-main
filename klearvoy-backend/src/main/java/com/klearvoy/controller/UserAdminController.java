package com.klearvoy.controller;

import com.klearvoy.dto.request.UserRoleRequest;
import com.klearvoy.dto.request.UserStatusRequest;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.UserResponse;
import com.klearvoy.service.AuthService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/admin/users")
@PreAuthorize("hasRole('ADMIN')")
public class UserAdminController {

    private final AuthService authService;

    public UserAdminController(AuthService authService) {
        this.authService = authService;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<UserResponse>>> listUsers() {
        return ResponseEntity.ok(ApiResponse.success("查询成功", authService.getAllUsers()));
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
}
