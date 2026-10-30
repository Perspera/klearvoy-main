package com.klearvoy.service;

import com.klearvoy.repository.OperationLogRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

/**
 * 审计日志归档（V22）：保留 12 个月，超期记录搬进 {@code operation_logs_archive} 后从主表删除。
 *
 * <p><b>为什么要归档而不是直接删</b>：{@code operation_logs} 是全库唯一只增不减的表，
 * 且审计有合规价值。归档表保留全量，主表只留热数据——后台审计页的翻页查询始终落在小表上。
 *
 * <p><b>为什么按 id 分批而不是一条 SQL 全删</b>：一次删几十万行会长时间持锁，
 * 期间所有业务写入的审计日志都会被阻塞（它们共用同一张表）。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class OperationLogArchiveService {

    /** 审计日志保留月数。与合规口径一致。 */
    public static final int RETENTION_MONTHS = 12;

    /** 单批处理行数。取 5000 是"一次事务够短"与"总批次数不太多"的折中。 */
    private static final int BATCH_SIZE = 5000;

    /** 单次调度最多处理多少批，防止一次跑太久影响其它任务。 */
    private static final int MAX_BATCHES_PER_RUN = 20;

    private final OperationLogRepository repository;

    /**
     * 每月 1 日 04:00 归档一次。
     *
     * <p>为什么按月而不是每天：审计量很小（日增 &lt; 100 条），每天跑只是多几次空转；
     * 按月跑一次，单次最多处理一个月的增量，批次数可控。
     *
     * <p>为什么在 04:00 而不是 03:30：与产品清理任务错开，避免同时占用连接与 IO。
     */
    @Scheduled(cron = "0 0 4 1 * *")
    public void archiveExpiredLogs() {
        LocalDateTime cutoff = LocalDateTime.now().minusMonths(RETENTION_MONTHS);
        int archived = 0;
        int batches = 0;
        try {
            while (batches < MAX_BATCHES_PER_RUN) {
                int moved = archiveOneBatch(cutoff);
                if (moved <= 0) {
                    break;
                }
                archived += moved;
                batches++;
            }
        } catch (Exception e) {
            // 归档失败不影响业务：主表只是暂时多留一些数据，下次调度会重试
            log.error("审计日志归档中断（已归档 {} 行，cutoff={}）", archived, cutoff, e);
            return;
        }
        if (archived > 0) {
            log.info("审计日志归档完成：{} 行（保留 {} 个月，cutoff={}）",
                    archived, RETENTION_MONTHS, cutoff);
        }
    }

    /**
     * 归档一批，返回本批行数（0 表示没有更多过期数据）。
     *
     * <p>顺序不能反：**先**插归档表、**再**删主表。反过来的话，中途失败会直接丢数据
     * （主表已删、归档表没写进去）。
     */
    @Transactional
    public int archiveOneBatch(LocalDateTime cutoff) {
        List<Long> ids = repository.findExpiredIds(cutoff, BATCH_SIZE);
        if (ids.isEmpty()) {
            return 0;
        }
        repository.archiveByIds(ids);
        repository.deleteByIds(ids);
        return ids.size();
    }
}
