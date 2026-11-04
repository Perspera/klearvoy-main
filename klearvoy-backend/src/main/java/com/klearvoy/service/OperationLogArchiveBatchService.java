package com.klearvoy.service;

import com.klearvoy.repository.OperationLogRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

/**
 * 审计日志归档的「单批事务边界」。
 *
 * <p><b>为什么必须独立成一个 Bean</b>：{@code @Transactional} 靠 Spring 代理生效。若把
 * {@code @Transactional} 方法放在 {@link OperationLogArchiveService} 里再由同类的
 * {@code @Scheduled} 方法直接调用（{@code this.archiveOneBatch(...)}），调用会绕过代理，
 * 事务根本不会开启；而 {@link OperationLogRepository} 的两个 {@code @Modifying} 方法本身
 * 不带事务，首条语句就会抛 {@code TransactionRequiredException}，归档静默失效。
 * 跨 Bean 调用才会经过代理，事务才真正生效。
 *
 * <p>这里刻意只承载「一批」的原子边界：分批循环、计数与日志仍留在编排层，
 * 两件事各归其位，也便于单独测试事务语义。
 */
@Service
@RequiredArgsConstructor
public class OperationLogArchiveBatchService {

    private final OperationLogRepository repository;

    /**
     * 归档一批，返回本批行数（0 表示没有更多过期数据）。
     *
     * <p>顺序不能反：**先**插归档表、**再**删主表。反过来的话，中途失败会直接丢数据
     * （主表已删、归档表没写进去）。整个方法在一个事务里，任一步失败都会整体回滚。
     */
    @Transactional
    public int archiveOneBatch(LocalDateTime cutoff, int batchSize) {
        List<Long> ids = repository.findExpiredIds(cutoff, batchSize);
        if (ids.isEmpty()) {
            return 0;
        }
        repository.archiveByIds(ids);
        repository.deleteByIds(ids);
        return ids.size();
    }
}
