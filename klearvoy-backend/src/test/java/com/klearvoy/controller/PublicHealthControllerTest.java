package com.klearvoy.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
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
import java.util.Locale;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

/**
 * O6 可观测性：readiness 探针单测。
 *
 * <p>公开面只回聚合状态：DB/OSS 均 UP → 200 {@code status=UP}；OSS 未配置不影响聚合状态；
 * DB 不可用 → 503 {@code status=DOWN}；任何情况下都不出现 {@code checks} 明细。
 * 明细收敛到 ADMIN 端点（{@code /api/admin/health/readiness}），由本类后两条用例覆盖。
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
    @DisplayName("公开 readiness：DB 与 OSS 均就绪 → 200 UP，且**不含依赖明细**")
    void readiness_allUp_returns200() throws Exception {
        DataSource ds = mock(DataSource.class);
        Connection conn = mock(Connection.class);
        when(ds.getConnection()).thenReturn(conn);
        when(conn.isValid(2)).thenReturn(true);
        AliOssUtil oss = mock(AliOssUtil.class);

        ResponseEntity<ApiResponse<Map<String, Object>>> resp =
                controllerWith(ds, oss).readiness(readinessRequest());

        assertEquals(HttpStatus.OK, resp.getStatusCode());
        assertTrue(resp.getBody().isSuccess());
        assertEquals("UP", resp.getBody().getData().get("status"));
        assertEquals(java.util.Set.of("status"), resp.getBody().getData().keySet(),
                "公开面只能暴露聚合状态，checks/db/oss/time 一律不得出现");
        verifyNoInteractions(oss);
    }

    @Test
    @DisplayName("公开 readiness：OSS 未配置不影响聚合状态（仍是 200 UP）")
    void readiness_ossUnconfigured_doesNotAffectAggregate() throws Exception {
        DataSource ds = mock(DataSource.class);
        Connection conn = mock(Connection.class);
        when(ds.getConnection()).thenReturn(conn);
        when(conn.isValid(2)).thenReturn(true);
        AliOssUtil oss = mock(AliOssUtil.class);

        ResponseEntity<ApiResponse<Map<String, Object>>> resp =
                controllerWith(ds, oss).readiness(readinessRequest());

        assertEquals(HttpStatus.OK, resp.getStatusCode());
        assertEquals("UP", resp.getBody().getData().get("status"));
        assertEquals(java.util.Set.of("status"), resp.getBody().getData().keySet());
        // 公开路径不再触碰 OSS，连"是否配置"都不应被查询（避免侧信道）
        verifyNoInteractions(oss);
    }

    @Test
    @DisplayName("公开 readiness：DB 不可用 → 503，正文不点名数据库或 db/oss")
    void readiness_dbDown_returns503() throws Exception {
        DataSource ds = mock(DataSource.class);
        when(ds.getConnection()).thenThrow(new SQLException("connection refused"));
        AliOssUtil oss = mock(AliOssUtil.class);

        ResponseEntity<ApiResponse<Map<String, Object>>> resp =
                controllerWith(ds, oss).readiness(readinessRequest());

        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, resp.getStatusCode());
        assertFalse(resp.getBody().isSuccess());
        assertEquals("NOT_READY", resp.getBody().getMessage());
        assertEquals("依赖未就绪", resp.getBody().getDescription());
        @SuppressWarnings("unchecked")
        Map<String, Object> data = resp.getBody().getData();
        assertEquals("DOWN", data.get("status"));
        assertEquals(java.util.Set.of("status"), data.keySet(), "503 也不得暴露依赖明细");

        String body = new ObjectMapper().writeValueAsString(resp.getBody());
        String lower = body.toLowerCase(Locale.ROOT);
        assertFalse(body.contains("数据库"), body);
        assertFalse(lower.contains("database"), body);
        assertFalse(lower.contains("db"), body);
        assertFalse(lower.contains("oss"), body);
        verifyNoInteractions(oss);
    }

    @Test
    @DisplayName("ADMIN 明细 readiness：DB/OSS 均 UP → 200，保留 checks 明细")
    void adminReadiness_allUp_exposesChecks() throws Exception {
        DataSource ds = mock(DataSource.class);
        Connection conn = mock(Connection.class);
        when(ds.getConnection()).thenReturn(conn);
        when(conn.isValid(2)).thenReturn(true);
        AliOssUtil oss = mock(AliOssUtil.class);
        when(oss.isConfigured()).thenReturn(true);

        ResponseEntity<ApiResponse<Map<String, Object>>> resp =
                controllerWith(ds, oss).adminReadiness();

        assertEquals(HttpStatus.OK, resp.getStatusCode());
        @SuppressWarnings("unchecked")
        Map<String, Object> checks = (Map<String, Object>) resp.getBody().getData().get("checks");
        assertEquals("UP", checks.get("db"));
        assertEquals("UP", checks.get("oss"));
        assertEquals("UP", resp.getBody().getData().get("status"));
    }

    @Test
    @DisplayName("ADMIN 明细 readiness：DB 不可用 → 503，checks.db=DOWN 便于排障")
    void adminReadiness_dbDown_returns503WithDetail() throws Exception {
        DataSource ds = mock(DataSource.class);
        when(ds.getConnection()).thenThrow(new SQLException("connection refused"));
        AliOssUtil oss = mock(AliOssUtil.class);
        when(oss.isConfigured()).thenReturn(false);

        ResponseEntity<ApiResponse<Map<String, Object>>> resp =
                controllerWith(ds, oss).adminReadiness();

        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, resp.getStatusCode());
        assertFalse(resp.getBody().isSuccess());
        assertEquals("依赖未就绪：数据库不可用", resp.getBody().getDescription());
        @SuppressWarnings("unchecked")
        Map<String, Object> checks = (Map<String, Object>) resp.getBody().getData().get("checks");
        assertEquals("DOWN", checks.get("db"));
        assertEquals("DOWN", checks.get("oss"));
        assertEquals("DOWN", resp.getBody().getData().get("status"));
    }
}
