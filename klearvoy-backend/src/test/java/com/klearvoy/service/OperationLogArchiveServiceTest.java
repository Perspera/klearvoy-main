package com.klearvoy.service;

import com.klearvoy.repository.OperationLogRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 归档编排层：达到单轮上限时必须留下可观测的 warn（含剩余条数），不能看起来像跑完了。
 */
@ExtendWith({MockitoExtension.class, OutputCaptureExtension.class})
class OperationLogArchiveServiceTest {

    @Mock
    private OperationLogArchiveBatchService batchService;

    @Mock
    private OperationLogRepository repository;

    private OperationLogArchiveService service() {
        return new OperationLogArchiveService(batchService, repository);
    }

    @Test
    @DisplayName("达到单轮上限：打 warn 日志并查询剩余条数")
    void archive_reachingCap_logsWarningWithRemaining(CapturedOutput output) {
        when(batchService.archiveOneBatch(any(), anyInt())).thenReturn(5000);
        when(repository.countByCreatedAtBefore(any())).thenReturn(12_000L);

        service().archiveExpiredLogs();

        verify(batchService, times(20)).archiveOneBatch(any(), anyInt());
        verify(repository).countByCreatedAtBefore(any());
        assertTrue(output.getOut().contains("已达单轮上限"), "触顶时必须留下 warn 日志");
        assertTrue(output.getOut().contains("12000"), "触顶日志应带上剩余条数");
    }

    @Test
    @DisplayName("未触顶（数据已取空）：不查剩余条数")
    void archive_belowCap_doesNotQueryRemaining() {
        when(batchService.archiveOneBatch(any(), anyInt())).thenReturn(10, 0);

        service().archiveExpiredLogs();

        verify(repository, never()).countByCreatedAtBefore(any());
    }
}
