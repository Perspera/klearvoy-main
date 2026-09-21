package com.klearvoy.controller;

import com.klearvoy.dto.request.SeriesCreateRequest;
import com.klearvoy.dto.request.SeriesTranslationRequest;
import com.klearvoy.dto.request.SeriesUpdateRequest;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.SeriesResponse;
import com.klearvoy.dto.response.SeriesTranslationResponse;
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
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/**
 * 系列控制器：{@code DictResponse} → {@code SeriesResponse} 拆分后的透传与公开读过滤。
 */
@ExtendWith(MockitoExtension.class)
public class SeriesControllerTest {

    @Mock
    private SeriesService seriesService;

    @InjectMocks
    private SeriesController seriesController;

    private List<SeriesResponse> testSeries;

    private static SeriesResponse series(Long id, String slug, String zhName, String enName, String reviewStatus) {
        Map<String, SeriesTranslationResponse> tr = new LinkedHashMap<>();
        tr.put("zh", new SeriesTranslationResponse(zhName, null, reviewStatus));
        if (enName != null) {
            tr.put("en", new SeriesTranslationResponse(enName, null, reviewStatus));
        }
        return new SeriesResponse(id, slug, 0L, tr);
    }

    @BeforeEach
    void setUp() {
        testSeries = Arrays.asList(
                series(1L, "one-bar", "1条形", "1-Bar Handle Series", "reviewed"),
                series(2L, "two-bar", "2条形", "2-Bar Handle Series", "reviewed"));
    }

    @Test
    @DisplayName("获取所有系列 — 成功，slug 与译文透传")
    void testGetAll_Success() {
        when(seriesService.getAll()).thenReturn(testSeries);

        ResponseEntity<ApiResponse<List<SeriesResponse>>> response = seriesController.getAll();

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertTrue(response.getBody().isSuccess());
        assertEquals(2, response.getBody().getData().size());
        assertEquals("one-bar", response.getBody().getData().get(0).getSlug());
        assertEquals("1条形", response.getBody().getData().get(0).getTranslations().get("zh").getName());
        assertEquals("1-Bar Handle Series",
                response.getBody().getData().get(0).getTranslations().get("en").getName());
    }

    @Test
    @DisplayName("公开读：draft 译文被过滤掉，只回 reviewed（前端据此走回退链）")
    void getAll_filtersDraftTranslations() {
        Map<String, SeriesTranslationResponse> tr = new LinkedHashMap<>();
        tr.put("zh", new SeriesTranslationResponse("中文", null, "reviewed"));
        tr.put("ru", new SeriesTranslationResponse("Черновик", null, "draft"));
        when(seriesService.getAll()).thenReturn(List.of(new SeriesResponse(9L, "draft-bar", 0L, tr)));

        List<SeriesResponse> data = seriesController.getAll().getBody().getData();

        assertFalse(data.get(0).getTranslations().containsKey("ru"),
                "draft 译文不得出现在公开接口：" + data.get(0).getTranslations());
        assertTrue(data.get(0).getTranslations().containsKey("zh"), "reviewed 的 zh 必须仍在");
    }

    @Test
    @DisplayName("获取所有系列 — 空列表")
    void testGetAll_Empty() {
        when(seriesService.getAll()).thenReturn(List.of());
        assertEquals(0, seriesController.getAll().getBody().getData().size());
    }

    @Test
    @DisplayName("创建系列 — 成功")
    void testCreate_Success() {
        SeriesResponse resp = series(4L, "new-series", "新系列", "New Series", "reviewed");
        when(seriesService.create(any(SeriesCreateRequest.class))).thenReturn(resp);

        ResponseEntity<ApiResponse<SeriesResponse>> response = seriesController.create(
                new SeriesCreateRequest("new-series", Map.of("zh", new SeriesTranslationRequest("新系列", "描述"))));

        assertEquals(HttpStatus.CREATED, response.getStatusCode());
        assertEquals("new-series", response.getBody().getData().getSlug());
        assertEquals("新系列", response.getBody().getData().getTranslations().get("zh").getName());
    }

    @Test
    @DisplayName("更新系列 — 成功")
    void testUpdate_Success() {
        SeriesResponse resp = series(1L, "renamed", "更新名", "Renamed Series", "reviewed");
        when(seriesService.update(eq(1L), any(SeriesUpdateRequest.class))).thenReturn(resp);

        ResponseEntity<ApiResponse<SeriesResponse>> response =
                seriesController.update(1L, new SeriesUpdateRequest("renamed", null, 0L));

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals("renamed", response.getBody().getData().getSlug());
        assertEquals("更新名", response.getBody().getData().getTranslations().get("zh").getName());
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
