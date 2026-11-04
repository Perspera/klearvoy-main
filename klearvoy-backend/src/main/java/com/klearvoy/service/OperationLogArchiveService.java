package com.klearvoy.service;

import com.klearvoy.repository.OperationLogRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;

/**
 * 审计日志归档（V22）：保留 12 个月，超期记录搬进 {@code operation_logs_archive} 后从主表删除。
 *
 * <p><b>为什么要归档而不是直接删</b>：{@code operation_logs} 是全库唯一只增不减的表，
 * 且审计有合规价值。归档表保留全量，主表只留热数据——后台审计页的翻页查询始终落在小表上。
 *
 * <p><b>为什么按 id 分批而不是一条 SQL 全删</b>：一次删几十万行会长时间持锁，
 * 期间所有业务写入的审计日志都会被阻塞（它们共用同一张表）。
 *
 * <p><b>事务边界在哪</b>：本类只是编排（循环 / 计数 / 日志），不带 {@code @Transactional}；
 * 单批的「先插后删」由独立 Bean {@link OperationLogArchiveBatchService} 承担，
 * 这样跨 Bean 调用才会经过 Spring 代理、事务才真正生效。
 * （同类自调用会绕过代理，事务不生效——这正是本类此前的缺陷。）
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

    private final OperationLogArchiveBatchService batchService;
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
                int moved = batchService.archiveOneBatch(cutoff, BATCH_SIZE);
                if (moved <= 0) {
                    break;
                }
                archived += moved;
                batches++;
            }
        } catch (Exception e) {
            // 归档失败不能当成功：主表只是暂时多留数据，但必须让人看见"这一轮失败了"。
            // 明确记 error 且带上已完成的批次数与 cutoff，便于判断是"没跑"还是"跑了一半中断"。
            log.error("审计日志归档失败：本轮归档失败，已归档 {} 行 / 已处理 {} 批（cutoff={}），"
                            + "剩余数据留待下次调度", archived, batches, cutoff, e);
            return;
        }
        if (batches >= MAX_BATCHES_PER_RUN) {
            // 触顶不等于跑完：余量要留到下个月，必须让人看见"没清干净"和大概还剩多少。
            long remaining = -1;
            try {
                remaining = repository.countByCreatedAtBefore(cutoff);
            } catch (Exception e) {
                // 只是统计，查不到不影响本轮已完成的归档结果。
                log.warn("查询剩余过期审计日志条数失败（cutoff={}）", cutoff, e);
            }
            log.warn("审计日志归档已达单轮上限：本轮归档 {} 行 / {} 批（上限 {} 批 × {} 行），"
                            + "剩余 {} 行未处理，留待下次调度（cutoff={}）",
                    archived, batches, MAX_BATCHES_PER_RUN, BATCH_SIZE,
                    remaining >= 0 ? remaining + " 行" : "未知条数", cutoff);
        } else if (archived > 0) {
            log.info("审计日志归档完成：{} 行（{} 批，保留 {} 个月，cutoff={}）",
                    archived, batches, RETENTION_MONTHS, cutoff);
        }
    }
}
