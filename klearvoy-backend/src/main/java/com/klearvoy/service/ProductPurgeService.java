package com.klearvoy.service;

import com.klearvoy.entity.Product;
import com.klearvoy.repository.ProductRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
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
 * 其它产品的 {@code product_images} 规范化后仍引用同一 key 就跳过，这里不再删一遍。
 *
 * <p><b>为什么在凌晨跑</b>：purge 会删行 + 调 OSS，是重操作；避开运营时段。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ProductPurgeService {

    /** 软删除保留天数。与产品/运营口径一致：删错了有 30 天可恢复。 */
    public static final int RETENTION_DAYS = 30;

    private final ProductRepository productRepository;
    private final ProductService productService;

    /**
     * 每天 03:30 清理超过保留期的软删除产品。
     *
     * <p>幂等：purge 失败的产品 {@code deleted_at} 不变，下次调度会再次尝试。
     */
    @Scheduled(cron = "0 30 3 * * *")
    public void purgeExpiredProducts() {
        LocalDateTime cutoff = LocalDateTime.now().minusDays(RETENTION_DAYS);
        List<Product> expired;
        try {
            expired = productRepository.findDeletedBefore(cutoff);
        } catch (Exception e) {
            log.error("查询待清理产品失败（cutoff={}）", cutoff, e);
            return;
        }
        if (expired.isEmpty()) {
            return;
        }

        int ok = 0;
        int failed = 0;
        for (Product product : expired) {
            try {
                productService.purgeProduct(product.getId());
                ok++;
            } catch (Exception e) {
                failed++;
                // 单个失败不中断整批：可能是 OSS 暂时不可用，或该产品正被并发恢复
                log.error("清理过期产品失败 id={} code={}", product.getId(), product.getCompanyCode(), e);
            }
        }
        log.info("软删除清理完成：成功 {} 个，失败 {} 个（保留期 {} 天，cutoff={}）",
                ok, failed, RETENTION_DAYS, cutoff);
    }
}
