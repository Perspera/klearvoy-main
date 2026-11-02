package com.klearvoy.controller;

import com.klearvoy.dto.request.ContactCreateRequest;
import com.klearvoy.dto.request.ContactReplyRequest;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.ContactResponse;
import com.klearvoy.entity.User;
import com.klearvoy.security.QuotaService;
import com.klearvoy.service.ContactService;
import com.klearvoy.util.Csv;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;

@RestController
@RequestMapping("/api/contacts")
@RequiredArgsConstructor
public class ContactController {

    private final ContactService contactService;
    private final QuotaService quotaService;

    @PostMapping
    public ResponseEntity<ApiResponse<ContactResponse>> createContact(@Valid @RequestBody ContactCreateRequest request) {
        ContactResponse response = contactService.createContact(request);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("联系表单提交成功", response));
    }

    @GetMapping
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Page<ContactResponse>>> getAllContacts(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size) {
        Page<ContactResponse> contacts = contactService.getAllContacts(page, size);
        return ResponseEntity.ok(ApiResponse.success("查询成功", contacts));
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<ContactResponse>> getContactById(@PathVariable Long id) {
        ContactResponse response = contactService.getContactById(id);
        return ResponseEntity.ok(ApiResponse.success("查询成功", response));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<ContactResponse>> updateContact(
            @PathVariable Long id,
            @Valid @RequestBody ContactReplyRequest request) {
        ContactResponse response = contactService.updateContactStatus(id, request);
        return ResponseEntity.ok(ApiResponse.success("更新成功", response));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Void>> deleteContact(@PathVariable Long id) {
        contactService.deleteContact(id);
        return ResponseEntity.ok(ApiResponse.success("删除成功", null));
    }

    @GetMapping("/status/{status}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Page<ContactResponse>>> getContactsByStatus(
            @PathVariable String status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size) {
        Page<ContactResponse> contacts = contactService.getContactsByStatus(status, page, size);
        return ResponseEntity.ok(ApiResponse.success("查询成功", contacts));
    }

    @GetMapping("/export")
    @PreAuthorize("hasRole('ADMIN')")
    public void exportContacts(HttpServletResponse response, Authentication authentication) throws IOException {
        // R-05 配额。**必须放在任何 response 写入之前**：本方法直接操作 HttpServletResponse，
        // setContentType / 写 BOM 之后响应即已提交，此时再抛 429 只会得到
        // "Cannot call sendError() after the response has been committed"，客户端收到截断的 CSV。
        quotaService.checkExportQuota(currentUserId(authentication));

        response.setContentType("text/csv; charset=UTF-8");
        response.setHeader(HttpHeaders.CONTENT_DISPOSITION,
                "attachment; filename=contacts-" + java.time.LocalDate.now() + ".csv");
        // OP-46：BOM 收敛到 Csv.writeUtf8Bom（原两处各手写三个字节）
        Csv.writeUtf8Bom(response.getOutputStream());

        // 分块查询 + 行数上限在服务内完成；触顶时 CSV 末尾会带一行显式截断提示。
        contactService.exportContactsCsv(response.getOutputStream());
    }

    /**
     * 取当前登录用户 id（配额键）。只认 {@link com.klearvoy.entity.User} 主体——{@code @WithMockUser}
     * 给的是字符串 principal，强转会 {@code ClassCastException}。取不到时配额层放行（成本控制，
     * 不是授权；授权已由 {@code @PreAuthorize} 判过）。
     */
    private static Long currentUserId(Authentication authentication) {
        return authentication != null && authentication.getPrincipal() instanceof User user
                ? user.getId()
                : null;
    }
}
