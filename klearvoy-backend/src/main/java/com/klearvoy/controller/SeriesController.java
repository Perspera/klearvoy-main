package com.klearvoy.controller;

import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.entity.Series;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.SeriesRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/series")
@RequiredArgsConstructor
public class SeriesController {

    private final SeriesRepository seriesRepository;

    @GetMapping
    @Cacheable(value = "series", key = "'all'")
    public ResponseEntity<ApiResponse<List<Series>>> getAllSeries() {
        System.out.println("从数据库查询系列数据...");
        List<Series> series = seriesRepository.findAll();
        return ResponseEntity.ok(ApiResponse.success("查询成功", series));
    }

    @PostMapping
    public ResponseEntity<ApiResponse<Series>> createSeries(@RequestBody Map<String, String> body) {
        String name = body.get("name");
        if (name == null || name.isBlank()) throw new BusinessException("系列名称不能为空");
        if (seriesRepository.existsByName(name)) throw new BusinessException("系列名称已存在");
        Series s = new Series();
        s.setName(name);
        s.setDescription(body.getOrDefault("description", ""));
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("创建成功", seriesRepository.save(s)));
    }

    @PutMapping("/{id}")
    public ResponseEntity<ApiResponse<Series>> updateSeries(@PathVariable Long id, @RequestBody Map<String, String> body) {
        Series s = seriesRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("系列", "id", id));
        if (body.containsKey("name")) s.setName(body.get("name"));
        if (body.containsKey("description")) s.setDescription(body.get("description"));
        return ResponseEntity.ok(ApiResponse.success("更新成功", seriesRepository.save(s)));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Void>> deleteSeries(@PathVariable Long id) {
        if (!seriesRepository.existsById(id)) throw new ResourceNotFoundException("系列", "id", id);
        seriesRepository.deleteById(id);
        return ResponseEntity.ok(ApiResponse.success("删除成功", null));
    }
}
