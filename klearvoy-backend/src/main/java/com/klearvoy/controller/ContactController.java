package com.klearvoy.controller;

import com.klearvoy.dto.request.ContactCreateRequest;
import com.klearvoy.dto.request.ContactReplyRequest;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.ContactResponse;
import com.klearvoy.service.ContactService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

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
    public ResponseEntity<ApiResponse<Page<ContactResponse>>> getAllContacts(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size) {
        Page<ContactResponse> contacts = contactService.getAllContacts(page, size);
        return ResponseEntity.ok(ApiResponse.success("查询成功", contacts));
    }
    
    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<ContactResponse>> getContactById(@PathVariable Long id) {
        ContactResponse response = contactService.getContactById(id);
        return ResponseEntity.ok(ApiResponse.success("查询成功", response));
    }
    
    @PutMapping("/{id}")
    public ResponseEntity<ApiResponse<ContactResponse>> updateContact(
            @PathVariable Long id,
            @RequestBody ContactReplyRequest request) {
        ContactResponse response = contactService.updateContactStatus(id, request);
        return ResponseEntity.ok(ApiResponse.success("更新成功", response));
    }
    
    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Void>> deleteContact(@PathVariable Long id) {
        contactService.deleteContact(id);
        return ResponseEntity.ok(ApiResponse.success("删除成功", null));
    }
    
    @GetMapping("/status/{status}")
    public ResponseEntity<ApiResponse<Page<ContactResponse>>> getContactsByStatus(
            @PathVariable String status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size) {
        Page<ContactResponse> contacts = contactService.getContactsByStatus(status, page, size);
        return ResponseEntity.ok(ApiResponse.success("查询成功", contacts));
    }
}
