package com.klearvoy.controller;

import com.klearvoy.dto.request.CaseRequest;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.CaseResponse;
import com.klearvoy.service.CaseService;
import jakarta.validation.Valid;
import org.springframework.data.domain.Page;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
public class CaseController {

    private final CaseService caseService;

    public CaseController(CaseService caseService) {
        this.caseService = caseService;
    }

    @GetMapping("/api/public/cases")
    public ResponseEntity<ApiResponse<List<CaseResponse>>> getPublicCases() {
        return ResponseEntity.ok(ApiResponse.success("查询成功", caseService.getPublished()));
    }

    @GetMapping("/api/admin/cases")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Page<CaseResponse>>> getAllCases(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ResponseEntity.ok(ApiResponse.success("查询成功", caseService.getAll(page, size)));
    }

    @GetMapping("/api/admin/cases/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<CaseResponse>> getCase(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.success("查询成功", caseService.getById(id)));
    }

    @PostMapping("/api/admin/cases")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<CaseResponse>> createCase(@Valid @RequestBody CaseRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("创建成功", caseService.create(request)));
    }

    @PutMapping("/api/admin/cases/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<CaseResponse>> updateCase(
            @PathVariable Long id, @RequestBody CaseRequest request) {
        return ResponseEntity.ok(ApiResponse.success("更新成功", caseService.update(id, request)));
    }

    @DeleteMapping("/api/admin/cases/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Void>> deleteCase(@PathVariable Long id) {
        caseService.delete(id);
        return ResponseEntity.ok(ApiResponse.success("删除成功", null));
    }
}
