package com.klearvoy.controller;

import com.klearvoy.dto.request.AdminResetPasswordRequest;
import com.klearvoy.dto.request.UserRoleRequest;
import com.klearvoy.dto.request.UserStatusRequest;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.UserResponse;
import com.klearvoy.entity.User;
import com.klearvoy.service.AuthService;
import jakarta.validation.Valid;
import org.springframework.data.domain.Page;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/admin/users")
@PreAuthorize("hasRole('ADMIN')")
public class UserAdminController {

    private final AuthService authService;

    public UserAdminController(AuthService authService) {
        this.authService = authService;
    }

    /**
     * 用户列表分页（OP-49 遗留）：与其余后台列表同形，返回 Spring {@code Page}。
     *
     * @param status 审核状态。{@code pending} = 待审核（{@code enabled} 为 false 或 NULL），
     *               {@code enabled} = 已启用，{@code all} 或省略 = 不过滤。
     *               别的值 400，不能忽略后把全表交回去。
     */
    @GetMapping
    public ResponseEntity<ApiResponse<Page<UserResponse>>> listUsers(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String status) {
        return ResponseEntity.ok(ApiResponse.success("查询成功",
                authService.getAllUsers(page, size, search, status)));
    }

    /**
     * 待审核用户数（OP-127）。
     *
     * <p>⚠️ 路径必须是 {@code /pending-count}，**不能是 {@code /pending}**：本控制器下面有
     * {@code @GetMapping("/{id}")}，Spring 会在两者之间按"更具体的字面量路径优先"来选，
     * 但 {@code /pending} 这种单段字面量一旦与 {@code /{id}} 并存，语义上就是在赌
     * 路径匹配的优先级——而 {@code /pending} 看起来完全像个合法的 id 占位。用带短横线的
     * 双段路径把意图写死，读代码的人不必去回忆 Spring 的匹配顺序。
     *
     * <p>刻意做成**独立端点**而不是塞进列表响应的一个字段：待审核数要在管理后台的
     * **总览页**（{@code /admin}，它只调 {@code getUsers(0, 500)} 拿个大概）与用户列表页
     * 同时显示，而后者带分页/搜索参数——塞进列表响应意味着"没打开用户列表页就不知道该去审核"，
     * 恰好把这条链路最需要的主动提示给弄丢了。数值型端点也便于将来接告警。
     */
    @GetMapping("/pending-count")
    public ResponseEntity<ApiResponse<Long>> getPendingCount() {
        return ResponseEntity.ok(ApiResponse.success("查询成功", authService.getPendingApprovalCount()));
    }

    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<UserResponse>> getUser(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.success("查询成功", authService.getUserById(id)));
    }

    @PutMapping("/{id}/status")
    public ResponseEntity<ApiResponse<UserResponse>> updateStatus(
            @PathVariable Long id, @Valid @RequestBody UserStatusRequest request,
            Authentication authentication) {
        return ResponseEntity.ok(ApiResponse.success("更新成功",
                authService.updateUserStatus(id, request.getEnabled(), callerId(authentication))));
    }

    @PutMapping("/{id}/role")
    public ResponseEntity<ApiResponse<UserResponse>> updateRole(
            @PathVariable Long id, @RequestBody UserRoleRequest request,
            Authentication authentication) {
        return ResponseEntity.ok(ApiResponse.success("更新成功",
                authService.updateUserRole(id, request.getRole(), callerId(authentication))));
    }

    /** 管理员代重置密码（采购商忘记密码/账号被锁时的人工兜底）。 */
    @PutMapping("/{id}/password")
    public ResponseEntity<ApiResponse<UserResponse>> resetPassword(
            @PathVariable Long id, @Valid @RequestBody AdminResetPasswordRequest request,
            Authentication authentication) {
        return ResponseEntity.ok(ApiResponse.success("密码已重置",
                authService.adminResetPassword(id, request.getNewPassword(), callerId(authentication))));
    }

    /**
     * 取当前操作者 id（R-04）：服务层的三条授权不变量都要回答"谁在动谁"。
     *
     * <p>⚠️ 必须按**类型**判定，不能只判 {@code authentication != null} 再强转：
     * {@code @WithMockUser} 与匿名认证给的都是**字符串** principal，强转会
     * {@code ClassCastException}（{@code FileControllerTest:272} 记过同一个坑）。
     *
     * <p>取不到身份时**拒绝**而不是返回 null：null 会让三条不变量全部空转，而那正是
     * "静默放行"的形状。真实请求不会走到这里——类级 {@code @PreAuthorize} 之后 principal
     * 必然是本项目实体（{@code JwtAuthenticationFilter} 用 {@code CustomUserDetailsService}
     * 装载的 {@link User}）。
     * 连带后果：用 {@code @WithMockUser} 造主体的测试**无法**覆盖这三个端点，
     * 得用真 token，见 {@code UserAdminAuthorizationIntegrationTest}。
     */
    private Long callerId(Authentication authentication) {
        if (authentication != null && authentication.getPrincipal() instanceof User user) {
            return user.getId();
        }
        throw new AccessDeniedException("无法确定当前操作者身份，已拒绝");
    }
}
