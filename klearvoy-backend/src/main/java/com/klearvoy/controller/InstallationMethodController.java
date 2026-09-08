package com.klearvoy.controller;

import com.klearvoy.config.CacheNames;
import com.klearvoy.dto.request.DictCreateRequest;
import com.klearvoy.dto.request.DictUpdateRequest;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.DictResponse;
import com.klearvoy.service.InstallationMethodService;
import jakarta.validation.Valid;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/installation-methods")
public class InstallationMethodController {

    private final InstallationMethodService service;

    public InstallationMethodController(InstallationMethodService service) {
        this.service = service;
    }

    @GetMapping
    @Cacheable(value = CacheNames.INSTALLATION_METHODS, key = "'all'")
    public ResponseEntity<ApiResponse<List<DictResponse>>> getAll() {
        return ResponseEntity.ok(ApiResponse.success("查询成功", service.getAll()));
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    @CacheEvict(value = CacheNames.INSTALLATION_METHODS, allEntries = true)
    public ResponseEntity<ApiResponse<DictResponse>> create(@Valid @RequestBody DictCreateRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("创建成功", service.create(request)));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @CacheEvict(value = CacheNames.INSTALLATION_METHODS, allEntries = true)
    public ResponseEntity<ApiResponse<DictResponse>> update(@PathVariable Long id, @RequestBody DictUpdateRequest request) {
        return ResponseEntity.ok(ApiResponse.success("更新成功", service.update(id, request)));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @CacheEvict(value = CacheNames.INSTALLATION_METHODS, allEntries = true)
    public ResponseEntity<ApiResponse<Void>> delete(@PathVariable Long id) {
        service.delete(id);
        return ResponseEntity.ok(ApiResponse.success("删除成功", null));
    }
}
