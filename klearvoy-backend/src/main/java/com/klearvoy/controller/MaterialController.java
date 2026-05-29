package com.klearvoy.controller;

import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.entity.Material;
import com.klearvoy.repository.MaterialRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/materials")
@RequiredArgsConstructor
public class MaterialController {

    private final MaterialRepository materialRepository;

    @GetMapping
    @Cacheable(value = "materials", key = "'all'")
    public ResponseEntity<ApiResponse<List<Material>>> getAllMaterials() {
        System.out.println("从数据库查询材质数据...");
        List<Material> materials = materialRepository.findAll();
        return ResponseEntity.ok(ApiResponse.success("查询成功", materials));
    }
}
