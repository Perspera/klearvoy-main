package com.klearvoy.controller;

import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.entity.Series;
import com.klearvoy.repository.SeriesRepository;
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
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
public class SeriesControllerTest {

    @Mock
    private SeriesRepository seriesRepository;

    @InjectMocks
    private SeriesController seriesController;

    private List<Series> testSeries;

    @BeforeEach
    void setUp() {
        Series series1 = new Series();
        series1.setId(1L);
        series1.setName("1条形");
        series1.setDescription("单条形拉手系列");

        Series series2 = new Series();
        series2.setId(2L);
        series2.setName("2条形");
        series2.setDescription("双条形拉手系列");

        Series series3 = new Series();
        series3.setId(3L);
        series3.setName("Gola C型");
        series3.setDescription("C型拉手系列");

        testSeries = Arrays.asList(series1, series2, series3);
    }

    @Test
    @DisplayName("测试获取所有系列 - 成功")
    void testGetAllSeries_Success() {
        when(seriesRepository.findAll()).thenReturn(testSeries);

        ResponseEntity<ApiResponse<List<Series>>> response = seriesController.getAllSeries();

        assertNotNull(response);
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertNotNull(response.getBody());
        assertTrue(response.getBody().isSuccess());
        assertEquals("查询成功", response.getBody().getMessage());
        assertNotNull(response.getBody().getData());
        assertEquals(3, response.getBody().getData().size());
        assertEquals("1条形", response.getBody().getData().get(0).getName());
        assertEquals("2条形", response.getBody().getData().get(1).getName());
        assertEquals("Gola C型", response.getBody().getData().get(2).getName());
    }

    @Test
    @DisplayName("测试获取所有系列 - 空列表")
    void testGetAllSeries_Empty() {
        when(seriesRepository.findAll()).thenReturn(Arrays.asList());

        ResponseEntity<ApiResponse<List<Series>>> response = seriesController.getAllSeries();

        assertNotNull(response);
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertNotNull(response.getBody());
        assertTrue(response.getBody().isSuccess());
        assertNotNull(response.getBody().getData());
        assertEquals(0, response.getBody().getData().size());
    }

    @Test
    @DisplayName("测试获取所有系列 - 单个系列")
    void testGetAllSeries_Single() {
        Series singleSeries = new Series();
        singleSeries.setId(1L);
        singleSeries.setName("1条形");
        singleSeries.setDescription("单条形拉手系列");

        when(seriesRepository.findAll()).thenReturn(Arrays.asList(singleSeries));

        ResponseEntity<ApiResponse<List<Series>>> response = seriesController.getAllSeries();

        assertNotNull(response);
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertNotNull(response.getBody());
        assertEquals(1, response.getBody().getData().size());
        assertEquals("1条形", response.getBody().getData().get(0).getName());
    }

    @Test
    @DisplayName("测试获取所有系列 - 数据库异常")
    void testGetAllSeries_Exception() {
        when(seriesRepository.findAll()).thenThrow(new RuntimeException("数据库连接失败"));

        assertThrows(RuntimeException.class, () -> {
            seriesController.getAllSeries();
        });
    }

    @Test
    @DisplayName("测试系列名称包含特殊字符")
    void testGetAllSeries_SpecialCharacters() {
        Series seriesWithSpecialChar = new Series();
        seriesWithSpecialChar.setId(10L);
        seriesWithSpecialChar.setName("Gola C型-升级版");
        seriesWithSpecialChar.setDescription("C型拉手升级版");

        when(seriesRepository.findAll()).thenReturn(Arrays.asList(seriesWithSpecialChar));

        ResponseEntity<ApiResponse<List<Series>>> response = seriesController.getAllSeries();

        assertNotNull(response);
        assertEquals("Gola C型-升级版", response.getBody().getData().get(0).getName());
    }
}
