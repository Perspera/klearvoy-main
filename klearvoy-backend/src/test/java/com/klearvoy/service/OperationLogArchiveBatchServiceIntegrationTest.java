package com.klearvoy.service;

import com.klearvoy.repository.OperationLogRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.doThrow;

/**
 * 归档的事务语义（B-P2-1）：{@code archiveOneBatch} 必须在一个事务内「先插归档表、再删主表」，
 * 任一步失败都要整体回滚，不能出现"主表删了、归档没写"或"归档写了、主表没删"的半写入。
 *
 * <p>用真实 H2 + 真实事务（{@code @SpringBootTest} 而非 mock 仓储）：只有真事务才能验证回滚。
 * {@code operation_logs_archive} 在测试环境不存在（{@code ddl-auto=create-drop} 只建实体表，
 * Flyway 被关闭），故在 {@code @BeforeEach} 里按迁移 V22 的列清单手工建表——本测试关心的是
 * SQL 的事务边界，不是建表 DDL 的细节。
 *
 * <p>回滚用例用 {@code @MockitoSpyBean} 让 {@code deleteByIds} 抛异常：此时 INSERT 已在同一
 * 事务里执行过，若回滚失效，归档表会留下新增行。
 */
@SpringBootTest
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_archive;MODE=MySQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.flyway.enabled=false",
        "spring.sql.init.mode=never",
        "aliyun.oss.bucket-name=test-bucket",
        "aliyun.oss.endpoint=oss-cn-guangzhou.aliyuncs.com",
        "aliyun.oss.access-key-id=test-key",
        "aliyun.oss.access-key-secret=test-secret"
})
class OperationLogArchiveBatchServiceIntegrationTest {

    private static final LocalDateTime EXPIRED = LocalDateTime.now().minusMonths(13);

    @Autowired
    private OperationLogArchiveBatchService batchService;

    @Autowired
    private JdbcTemplate jdbc;

    @MockitoSpyBean
    private OperationLogRepository repositorySpy;

    @BeforeEach
    void setUp() {
        // 归档表按 V22 的列清单建（id 不是自增：归档行直接沿用主表 id）。
        jdbc.execute("CREATE TABLE IF NOT EXISTS operation_logs_archive ("
                + "id BIGINT NOT NULL PRIMARY KEY, "
                + "action VARCHAR(20) NOT NULL, "
                + "created_at TIMESTAMP NOT NULL, "
                + "detail CLOB, "
                + "ip VARCHAR(50), "
                + "operator_id BIGINT, "
                + "operator_name VARCHAR(100), "
                + "target_id BIGINT, "
                + "target_name VARCHAR(500), "
                + "target_type VARCHAR(30) NOT NULL)");
        jdbc.update("DELETE FROM operation_logs_archive");
        jdbc.update("DELETE FROM operation_logs");
    }

    @Test
    @DisplayName("一批归档：行同时出现在归档表、并从主表消失（先插后删都在同一事务里）")
    void archiveOneBatch_movesRowsToArchiveAndDeletesFromMain() {
        long first = insertLog(EXPIRED);
        long second = insertLog(EXPIRED);

        int moved = batchService.archiveOneBatch(EXPIRED.plusDays(1), 5000);

        assertEquals(2, moved);
        assertEquals(2, count("SELECT COUNT(*) FROM operation_logs_archive WHERE id IN (?, ?)", first, second));
        assertEquals(0, count("SELECT COUNT(*) FROM operation_logs WHERE id IN (?, ?)", first, second));
    }

    @Test
    @DisplayName("中途失败：归档 INSERT 随事务回滚，主表记录不被删除（无半写入）")
    void archiveOneBatch_rollsBackArchiveInsertWhenDeleteFails() {
        long id = insertLog(EXPIRED);
        doThrow(new IllegalStateException("模拟删除阶段失败")).when(repositorySpy).deleteByIds(anyList());

        assertThrows(RuntimeException.class,
                () -> batchService.archiveOneBatch(EXPIRED.plusDays(1), 5000));

        assertEquals(0, count("SELECT COUNT(*) FROM operation_logs_archive WHERE id IN (?)", id),
                "INSERT 必须随事务回滚：归档表不能留下半写入的行");
        assertEquals(1, count("SELECT COUNT(*) FROM operation_logs WHERE id IN (?)", id),
                "主表记录必须还在：失败的批次不能删掉源数据");
    }

    @Test
    @DisplayName("没有过期数据：返回 0，两边都不动")
    void archiveOneBatch_noExpiredRows_isNoOp() {
        long id = insertLog(LocalDateTime.now().minusMonths(1));

        assertEquals(0, batchService.archiveOneBatch(EXPIRED.plusDays(1), 5000));
        assertEquals(1, count("SELECT COUNT(*) FROM operation_logs WHERE id IN (?)", id));
        assertEquals(0, count("SELECT COUNT(*) FROM operation_logs_archive WHERE id IN (?)", id));
    }

    private long insertLog(LocalDateTime createdAt) {
        jdbc.update("INSERT INTO operation_logs "
                        + "(action, created_at, detail, ip, operator_id, operator_name, target_id, target_name, target_type) "
                        + "VALUES ('CREATE', ?, '测试审计', '127.0.0.1', 1, '管理员', 1, '目标', 'PRODUCT')",
                Timestamp.valueOf(createdAt));
        List<Long> ids = jdbc.queryForList("SELECT id FROM operation_logs ORDER BY id DESC LIMIT 1", Long.class);
        return ids.get(0);
    }

    private int count(String sql, Object... args) {
        Integer value = jdbc.queryForObject(sql, Integer.class, args);
        return value == null ? 0 : value;
    }
}
