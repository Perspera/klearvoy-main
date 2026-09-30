package com.klearvoy.config;

import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * 字典列表缓存的兜底 TTL：每 5 分钟清空一次全部字典缓存，
 * 防止任何未走写接口清理路径的变更导致列表长期过期（正常写路径由 {@code @CacheEvict} 即时失效）。
 *
 * <p>覆盖 6 个缓存：{@code series} / {@code materials} / {@code installationMethods} 三个旧字典，
 * 加 T03 新增的 {@code productCategories} / {@code productStyles} / {@code surfaceFinishes}。
 *
 * <p>后续若引入 Caffeine 等带过期能力的缓存实现，可删除本调度器、改由缓存自身的
 * expireAfterWrite 承担同等职责。
 */
@Component
@EnableScheduling
public class DictCacheTtlScheduler {

    private static final long CLEAR_INTERVAL_MS = 5 * 60 * 1000L;

    private final CacheManager cacheManager;

    public DictCacheTtlScheduler(CacheManager cacheManager) {
        this.cacheManager = cacheManager;
    }

    @Scheduled(fixedDelay = CLEAR_INTERVAL_MS)
    public void clearDictCaches() {
        for (String name : List.of(CacheNames.SERIES, CacheNames.MATERIALS, CacheNames.INSTALLATION_METHODS,
                CacheNames.PRODUCT_CATEGORIES, CacheNames.PRODUCT_STYLES, CacheNames.SURFACE_FINISHES)) {
            Cache cache = cacheManager.getCache(name);
            if (cache != null) {
                cache.clear();
            }
        }
    }
}
