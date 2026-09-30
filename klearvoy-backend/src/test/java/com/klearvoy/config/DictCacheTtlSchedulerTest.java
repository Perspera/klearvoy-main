package com.klearvoy.config;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;

import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 字典缓存兜底 TTL：定时清理全部字典缓存，避免异常写路径导致列表长期过期。
 *
 * <p>覆盖 6 个缓存（3 个旧字典 + T03 新增的类目 / 风格系列 / 表面处理）。
 */
@ExtendWith(MockitoExtension.class)
public class DictCacheTtlSchedulerTest {

    @Mock
    private CacheManager cacheManager;

    @Mock
    private Cache cache;

    @Test
    @DisplayName("定时清理覆盖全部 6 个字典缓存")
    void clearDictCaches_clearsAllDictCaches() {
        when(cacheManager.getCache(anyString())).thenReturn(cache);

        new DictCacheTtlScheduler(cacheManager).clearDictCaches();

        verify(cacheManager, times(6)).getCache(anyString());
        verify(cache, times(6)).clear();
    }
}
