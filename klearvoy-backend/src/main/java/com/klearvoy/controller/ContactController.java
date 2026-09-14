package com.klearvoy.controller;

import com.klearvoy.dto.request.ContactCreateRequest;
import com.klearvoy.dto.request.ContactReplyRequest;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.ContactResponse;
import com.klearvoy.service.ContactService;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;
import java.io.PrintWriter;
import java.util.List;

@RestController
@RequestMapping("/api/contacts")
@RequiredArgsConstructor
public class ContactController {
    
    private final ContactService contactService;
    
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
    public void exportContacts(HttpServletResponse response) throws IOException {
        response.setContentType("text/csv;charset=UTF-8");
        response.setHeader(HttpHeaders.CONTENT_DISPOSITION,
                "attachment; filename=contacts-" + java.time.LocalDate.now() + ".csv");
        // BOM for Excel UTF-8 compatibility
        response.getOutputStream().write(0xef);
        response.getOutputStream().write(0xbb);
        response.getOutputStream().write(0xbf);

        PrintWriter writer = response.getWriter();
        writer.println("姓名,邮箱,电话,公司,主题,留言,状态,提交时间");
        List<ContactResponse> list = contactService.getAllContactsForExport();
        for (ContactResponse c : list) {
            writer.printf("%s,%s,%s,%s,%s,\"%s\",%s,%s%n",
                    csvEscape(c.getName()),
                    csvEscape(c.getEmail()),
                    csvEscape(c.getPhone() != null ? c.getPhone() : ""),
                    csvEscape(c.getCompany() != null ? c.getCompany() : ""),
                    csvEscape(c.getSubject() != null ? c.getSubject() : ""),
                    (c.getMessage() != null ? c.getMessage().replace("\"", "\"\"") : ""),
                    csvEscape(c.getStatus()),
                    c.getCreatedAt() != null ? c.getCreatedAt().toString() : "");
        }
        writer.flush();
    }

    private String csvEscape(String val) {
        if (val == null || val.isEmpty()) return "";
        if (val.contains(",") || val.contains("\"")) return "\"" + val.replace("\"", "\"\"") + "\"";
        return val;
    }
}
