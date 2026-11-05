package com.klearvoy.service;

import com.klearvoy.common.StableSort;
import com.klearvoy.repository.ProductRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.List;

/**
 * 软删除产品的过期清理（V22）。
 *
 * <p><b>为什么需要它</b>：软删除只写 {@code deleted_at}，不删子行、不删 OSS 对象——
 * 这是"30 天内能完整恢复"的前提。但保留期过后必须有人真正清掉，否则数据库和 OSS
 * 都会无限增长，而 {@code product_images} 里的路径一旦删行就再也取不到了。
 *
 * <p><b>为什么逐个产品独立事务</b>：一条失败（如 OSS 删除报错）不应回滚整批。
 * 所以这里循环调用 {@link ProductService#purgeProduct}（它自带 {@code @Transactional}），
 * 而不是在本类上开一个大事务。OSS 删不删也只在那里判断：复制产品与原产品共用对象，
 * 其它产品的 {@code product_images} 或 {@code files.file_path} 规范化后仍引用同一 key 就跳过，这里不再删一遍。
 *
 * <p><b>为什么在凌晨跑</b>：purge 会删行 + 调 OSS，是重操作；避开运营时段。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ProductPurgeService {

    /** 软删除保留天数。与产品/运营口径一致：删错了有 30 天可恢复。 */
    public static final int RETENTION_DAYS = 30;

    /** 单批处理的产品数。只取 id，避免把所有实体（含关联集合）一次性载入持久化上下文。 */
    private static final int BATCH_SIZE = 200;

    /** 单次调度最多处理多少批，防止一次跑太久影响其它任务；触顶会打 warn 日志。 */
    private static final int MAX_BATCHES_PER_RUN = 20;

    private final ProductRepository productRepository;
    private final ProductService productService;

    /**
     * 每天 03:30 清理超过保留期的软删除产品。
     *
     * <p>幂等：purge 失败的产品 {@code deleted_at} 不变，下次调度会再次尝试。
     *
     * <p>分页方式：**按 id 游标推进**（{@code id > lastId}），不用 offset 翻页——
     * 每批成功后会删掉这些行，offset 会随删除前移，导致后续页被整段跳过。
     */
    @Scheduled(cron = "0 30 3 * * *")
    public void purgeExpiredProducts() {
        LocalDateTime cutoff = LocalDateTime.now().minusDays(RETENTION_DAYS);
        long lastId = 0L;
        int ok = 0;
        int failed = 0;
        int batches = 0;
        boolean exhausted = false;

        while (batches < MAX_BATCHES_PER_RUN) {
            List<Long> ids;
            try {
                // 排序走 StableSort（分页口径守卫 OP-95 要求）：主键升序即游标推进方向。
                ids = productRepository.findDeletedIdsBefore(cutoff, lastId,
                        PageRequest.of(0, BATCH_SIZE, StableSort.by("id", Sort.Direction.ASC)));
            } catch (Exception e) {
                log.error("查询待清理产品失败（cutoff={}，afterId={}）", cutoff, lastId, e);
                break;
            }
            if (ids.isEmpty()) {
                exhausted = true;
                break;
            }
            for (Long id : ids) {
                try {
                    productService.purgeProduct(id);
                    ok++;
                } catch (Exception e) {
                    failed++;
                    // 单个失败不中断整批：可能是 OSS 暂时不可用，或该产品正被并发恢复
                    log.error("清理过期产品失败 id={}", id, e);
                }
            }
            lastId = ids.get(ids.size() - 1);
            batches++;
            if (ids.size() < BATCH_SIZE) {
                exhausted = true;
                break;
            }
        }

        if (!exhausted && batches >= MAX_BATCHES_PER_RUN) {
            // 触顶不是跑完：余量留到下次调度，必须让人看见。
            log.warn("软删除清理已达单轮上限（{} 批 × {} 个）：本轮成功 {} 个，失败 {} 个，"
                            + "剩余产品留待下次调度（保留期 {} 天，cutoff={}）",
                    MAX_BATCHES_PER_RUN, BATCH_SIZE, ok, failed, RETENTION_DAYS, cutoff);
            return;
        }
        if (ok == 0 && failed == 0) {
            return;
        }
        log.info("软删除清理完成：成功 {} 个，失败 {} 个（保留期 {} 天，cutoff={}）",
                ok, failed, RETENTION_DAYS, cutoff);
    }
}
