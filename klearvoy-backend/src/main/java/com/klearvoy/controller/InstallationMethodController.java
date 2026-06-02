package com.klearvoy.controller;

import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.entity.InstallationMethod;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.InstallationMethodRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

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

    @PostMapping
    public ResponseEntity<ApiResponse<InstallationMethod>> createInstallMethod(@RequestBody Map<String, String> body) {
        String code = body.get("code");
        String name = body.get("name");
        if (code == null || code.isBlank()) throw new BusinessException("编码不能为空");
        if (name == null || name.isBlank()) throw new BusinessException("名称不能为空");
        if (installationMethodRepository.existsByCode(code)) throw new BusinessException("编码已存在");
        InstallationMethod m = new InstallationMethod();
        m.setCode(code);
        m.setName(name);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("创建成功", installationMethodRepository.save(m)));
    }

    @PutMapping("/{id}")
    public ResponseEntity<ApiResponse<InstallationMethod>> updateInstallMethod(@PathVariable Long id, @RequestBody Map<String, String> body) {
        InstallationMethod m = installationMethodRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("安装方式", "id", id));
        if (body.containsKey("code")) m.setCode(body.get("code"));
        if (body.containsKey("name")) m.setName(body.get("name"));
        return ResponseEntity.ok(ApiResponse.success("更新成功", installationMethodRepository.save(m)));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Void>> deleteInstallMethod(@PathVariable Long id) {
        if (!installationMethodRepository.existsById(id)) throw new ResourceNotFoundException("安装方式", "id", id);
        installationMethodRepository.deleteById(id);
        return ResponseEntity.ok(ApiResponse.success("删除成功", null));
    }
}
