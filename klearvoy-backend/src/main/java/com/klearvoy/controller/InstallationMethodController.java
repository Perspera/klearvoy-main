package com.klearvoy.controller;

import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.entity.InstallationMethod;
import com.klearvoy.repository.InstallationMethodRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/installation-methods")
@RequiredArgsConstructor
public class InstallationMethodController {

    private final InstallationMethodRepository installationMethodRepository;

    @GetMapping
    @Cacheable(value = "installationMethods", key = "'all'")
    public ResponseEntity<ApiResponse<List<InstallationMethod>>> getAllInstallationMethods() {
        System.out.println("从数据库查询安装方式数据...");
        List<InstallationMethod> methods = installationMethodRepository.findAll();
        return ResponseEntity.ok(ApiResponse.success("查询成功", methods));
    }
}
