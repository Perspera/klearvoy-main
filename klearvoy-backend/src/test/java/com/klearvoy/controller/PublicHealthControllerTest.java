package com.klearvoy.controller;

import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.util.AliOssUtil;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

/**
 * O6 可观测性：readiness 探针单测——DB/OSS 均 UP → 200；OSS 未配置 → 200 但 oss=DOWN；
 * DB 不可用 → 503 NOT_READY；原 liveness 端点行为不变。
 * 纯单元测试，不起 Spring 上下文。
 */
public class PublicHealthControllerTest {

    private PublicHealthController controllerWith(DataSource ds, AliOssUtil oss) {
        return new PublicHealthController(ds, oss);
    }

    private MockHttpServletRequest readinessRequest() {
        MockHttpServletRequest req = new MockHttpServletRequest();
        req.setRequestURI("/api/public/health/readiness");
        return req;
    }

    @Test
    @DisplayName("liveness：固定 200 UP（不依赖 DB/OSS）")
    void health_alwaysUp() {
        DataSource ds = mock(DataSource.class);
        AliOssUtil oss = mock(AliOssUtil.class);
        ResponseEntity<ApiResponse<Map<String, Object>>> resp = controllerWith(ds, oss).health();

        assertEquals(HttpStatus.OK, resp.getStatusCode());
        assertTrue(resp.getBody().isSuccess());
        assertEquals("UP", resp.getBody().getData().get("status"));
        verifyNoInteractions(ds);
        verifyNoInteractions(oss);
    }

    @Test
    @DisplayName("readiness：DB 与 OSS 均就绪 → 200 UP")
    void readiness_allUp_returns200() throws Exception {
        DataSource ds = mock(DataSource.class);
        Connection conn = mock(Connection.class);
        when(ds.getConnection()).thenReturn(conn);
        when(conn.isValid(2)).thenReturn(true);
        AliOssUtil oss = mock(AliOssUtil.class);
        when(oss.isConfigured()).thenReturn(true);

        ResponseEntity<ApiResponse<Map<String, Object>>> resp =
                controllerWith(ds, oss).readiness(readinessRequest());

        assertEquals(HttpStatus.OK, resp.getStatusCode());
        assertTrue(resp.getBody().isSuccess());
        @SuppressWarnings("unchecked")
        Map<String, String> checks = (Map<String, String>) resp.getBody().getData().get("checks");
        assertEquals("UP", checks.get("db"));
        assertEquals("UP", checks.get("oss"));
        assertEquals("UP", resp.getBody().getData().get("status"));
    }

    @Test
    @DisplayName("readiness：DB 就绪但 OSS 未配置 → 200，checks.oss=DOWN（OSS 仅为提示项）")
    void readiness_ossMissing_dbUp_returns200WithOssDown() throws Exception {
        DataSource ds = mock(DataSource.class);
        Connection conn = mock(Connection.class);
        when(ds.getConnection()).thenReturn(conn);
        when(conn.isValid(2)).thenReturn(true);
        AliOssUtil oss = mock(AliOssUtil.class);
        when(oss.isConfigured()).thenReturn(false);

        ResponseEntity<ApiResponse<Map<String, Object>>> resp =
                controllerWith(ds, oss).readiness(readinessRequest());

        assertEquals(HttpStatus.OK, resp.getStatusCode());
        @SuppressWarnings("unchecked")
        Map<String, String> checks = (Map<String, String>) resp.getBody().getData().get("checks");
        assertEquals("UP", checks.get("db"));
        assertEquals("DOWN", checks.get("oss"));
    }

    @Test
    @DisplayName("readiness：DB 不可用 → 503 NOT_READY")
    void readiness_dbDown_returns503() throws Exception {
        DataSource ds = mock(DataSource.class);
        when(ds.getConnection()).thenThrow(new SQLException("connection refused"));
        AliOssUtil oss = mock(AliOssUtil.class);

        ResponseEntity<ApiResponse<Map<String, Object>>> resp =
                controllerWith(ds, oss).readiness(readinessRequest());

        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, resp.getStatusCode());
        assertFalse(resp.getBody().isSuccess());
        assertEquals("NOT_READY", resp.getBody().getMessage());
    }
}
