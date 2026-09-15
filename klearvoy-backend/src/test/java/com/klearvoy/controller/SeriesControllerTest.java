package com.klearvoy.controller;

import com.klearvoy.dto.request.DictCreateRequest;
import com.klearvoy.dto.request.DictUpdateRequest;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.DictResponse;
import com.klearvoy.service.SeriesService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.util.Arrays;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class SeriesControllerTest {

    @Mock
    private SeriesService seriesService;

    @InjectMocks
    private SeriesController seriesController;

    private List<DictResponse> testSeries;

    @BeforeEach
    void setUp() {
        DictResponse s1 = new DictResponse(1L, null, "1条形", "1-Bar Handle Series", "one-bar", "单条形拉手系列", 0L);
        DictResponse s2 = new DictResponse(2L, null, "2条形", "2-Bar Handle Series", "two-bar", "双条形拉手系列", 0L);
        DictResponse s3 = new DictResponse(3L, null, "Gola C型", null, null, "C型拉手系列", 0L);
        testSeries = Arrays.asList(s1, s2, s3);
    }

    @Test
    @DisplayName("获取所有系列 — 成功")
    void testGetAll_Success() {
        when(seriesService.getAll()).thenReturn(testSeries);
        ResponseEntity<ApiResponse<List<DictResponse>>> response = seriesController.getAll();
        assertNotNull(response);
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertTrue(response.getBody().isSuccess());
        assertEquals(3, response.getBody().getData().size());
        assertEquals("1条形", response.getBody().getData().get(0).getName());
        // V2 迁移新增的两个字段要能透传到前台（英文名 + URL 标识）
        assertEquals("1-Bar Handle Series", response.getBody().getData().get(0).getNameEn());
        assertEquals("one-bar", response.getBody().getData().get(0).getSlug());
    }

    @Test
    @DisplayName("获取所有系列 — 空列表")
    void testGetAll_Empty() {
        when(seriesService.getAll()).thenReturn(Arrays.asList());
        ResponseEntity<ApiResponse<List<DictResponse>>> response = seriesController.getAll();
        assertEquals(0, response.getBody().getData().size());
    }

    @Test
    @DisplayName("创建系列 — 成功")
    void testCreate_Success() {
        DictResponse resp = new DictResponse(4L, null, "新系列", "New Series", "new-series", "描述", 0L);
        when(seriesService.create(any(DictCreateRequest.class))).thenReturn(resp);
        ResponseEntity<ApiResponse<DictResponse>> response =
                seriesController.create(new DictCreateRequest("新系列", null, "New Series", "new-series", "描述"));
        assertEquals(HttpStatus.CREATED, response.getStatusCode());
        assertEquals("新系列", response.getBody().getData().getName());
    }

    @Test
    @DisplayName("更新系列 — 成功")
    void testUpdate_Success() {
        DictResponse resp = new DictResponse(1L, null, "更新名", "Renamed Series", "renamed", "更新描述", 0L);
        when(seriesService.update(eq(1L), any(DictUpdateRequest.class))).thenReturn(resp);
        ResponseEntity<ApiResponse<DictResponse>> response =
                seriesController.update(1L, new DictUpdateRequest("更新名", null, "Renamed Series", "renamed", "更新描述", 0L));
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals("更新名", response.getBody().getData().getName());
    }

    @Test
    @DisplayName("删除系列 — 成功")
    void testDelete_Success() {
        doNothing().when(seriesService).delete(1L);
        ResponseEntity<ApiResponse<Void>> response = seriesController.delete(1L);
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertTrue(response.getBody().isSuccess());
    }
}
