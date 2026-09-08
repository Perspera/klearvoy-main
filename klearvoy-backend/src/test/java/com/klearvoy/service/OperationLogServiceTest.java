package com.klearvoy.service;

import com.klearvoy.entity.OperationLog;
import com.klearvoy.repository.OperationLogRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.lang.reflect.Method;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

/**
 * 审计日志自治：REQUIRES_NEW 独立事务，写入失败不影响主流程。
 */
@ExtendWith(MockitoExtension.class)
public class OperationLogServiceTest {

    @Mock
    private OperationLogRepository repository;

    private OperationLogService service() {
        return new OperationLogService(repository);
    }

    @Test
    @DisplayName("日志写入失败被吞并，不向主流程传播")
    void log_repositoryFailure_notPropagated() {
        doThrow(new RuntimeException("db down")).when(repository).save(any(OperationLog.class));

        assertDoesNotThrow(() -> service().log("CREATE", "PRODUCT", 1L, "产品A", "创建产品"));
    }

    @Test
    @DisplayName("log 使用 REQUIRES_NEW 传播（独立于调用方事务）")
    void log_requiresNewPropagation() throws Exception {
        Method method = OperationLogService.class.getMethod(
                "log", String.class, String.class, Long.class, String.class, String.class);
        Transactional tx = method.getAnnotation(Transactional.class);

        assertEquals(Propagation.REQUIRES_NEW, tx.propagation());
    }

    @Test
    @DisplayName("正常路径仍会写一条日志")
    void log_success_savesRecord() {
        service().log("LOGIN", "USER", 1L, "张三", "用户登录");

        verify(repository, times(1)).save(any(OperationLog.class));
    }
}
