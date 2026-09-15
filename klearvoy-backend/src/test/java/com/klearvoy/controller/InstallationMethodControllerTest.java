package com.klearvoy.controller;

import com.klearvoy.dto.request.DictCreateRequest;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.DictResponse;
import com.klearvoy.service.InstallationMethodService;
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
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class InstallationMethodControllerTest {

    @Mock
    private InstallationMethodService service;

    @InjectMocks
    private InstallationMethodController controller;

    private List<DictResponse> testData;

    @BeforeEach
    void setUp() {
        testData = Arrays.asList(
            new DictResponse(1L, "LM", "螺钉安装", null, null, null, 0L),
            new DictResponse(2L, "LQ", "粘接安装", null, null, null, 0L),
            new DictResponse(3L, "SM", "自攻螺丝安装", null, null, null, 0L)
        );
    }

    @Test
    @DisplayName("获取所有 — 成功")
    void testGetAll_Success() {
        when(service.getAll()).thenReturn(testData);
        var response = controller.getAll();
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(3, response.getBody().getData().size());
        assertEquals("LM", response.getBody().getData().get(0).getCode());
    }

    @Test
    @DisplayName("获取所有 — 空列表")
    void testGetAll_Empty() {
        when(service.getAll()).thenReturn(Arrays.asList());
        assertEquals(0, controller.getAll().getBody().getData().size());
    }

    @Test
    @DisplayName("创建 — 成功")
    void testCreate_Success() {
        DictResponse resp = new DictResponse(4L, "NEW", "新方式", null, null, null, 0L);
        when(service.create(any(DictCreateRequest.class))).thenReturn(resp);
        var response = controller.create(new DictCreateRequest("新方式", "NEW", null, null, null));
        assertEquals(HttpStatus.CREATED, response.getStatusCode());
    }

    @Test
    @DisplayName("删除 — 成功")
    void testDelete_Success() {
        doNothing().when(service).delete(1L);
        var response = controller.delete(1L);
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertTrue(response.getBody().isSuccess());
    }

    @Test
    @DisplayName("删除 — 不存在")
    void testDelete_NotFound() {
        doThrow(new com.klearvoy.exception.ResourceNotFoundException("安装方式", "id", 999L))
            .when(service).delete(999L);
        assertThrows(com.klearvoy.exception.ResourceNotFoundException.class, () -> controller.delete(999L));
    }
}
