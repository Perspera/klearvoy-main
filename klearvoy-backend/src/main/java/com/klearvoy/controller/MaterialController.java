package com.klearvoy.controller;

import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.entity.Material;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.MaterialRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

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

    @PostMapping
    public ResponseEntity<ApiResponse<Material>> createMaterial(@RequestBody Map<String, String> body) {
        String code = body.get("code");
        String name = body.get("name");
        if (code == null || code.isBlank()) throw new BusinessException("编码不能为空");
        if (name == null || name.isBlank()) throw new BusinessException("名称不能为空");
        if (materialRepository.existsByCode(code)) throw new BusinessException("编码已存在");
        Material m = new Material();
        m.setCode(code);
        m.setName(name);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("创建成功", materialRepository.save(m)));
    }

    @PutMapping("/{id}")
    public ResponseEntity<ApiResponse<Material>> updateMaterial(@PathVariable Long id, @RequestBody Map<String, String> body) {
        Material m = materialRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("材质", "id", id));
        if (body.containsKey("code")) m.setCode(body.get("code"));
        if (body.containsKey("name")) m.setName(body.get("name"));
        return ResponseEntity.ok(ApiResponse.success("更新成功", materialRepository.save(m)));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Void>> deleteMaterial(@PathVariable Long id) {
        if (!materialRepository.existsById(id)) throw new ResourceNotFoundException("材质", "id", id);
        materialRepository.deleteById(id);
        return ResponseEntity.ok(ApiResponse.success("删除成功", null));
    }
}
