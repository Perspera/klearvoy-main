package com.klearvoy.controller;

import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.entity.Series;
import com.klearvoy.repository.SeriesRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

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
}
