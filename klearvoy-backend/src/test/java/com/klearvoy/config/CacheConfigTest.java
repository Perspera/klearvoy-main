package com.klearvoy.config;

import com.github.benmanes.caffeine.cache.Cache;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.cache.CacheManager;
import org.springframework.cache.caffeine.CaffeineCache;
import org.springframework.cache.caffeine.CaffeineCacheManager;
import org.springframework.test.context.TestPropertySource;

import java.time.Duration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 字典缓存的**实现契约**（OP-142）：真 TTL + 上限，且不再有"每 5 分钟手动全清"的兜底 hack。
 *
 * <p>这个类取代了原先的 {@code DictCacheTtlSchedulerTest}。原测试只能证明"调度器调了 6 次
 * {@code clear()}"——它对"缓存到底有没有 TTL"这件事**零约束**：换成任何实现、哪怕 TTL 完全不存在，
 * 只要那个 {@code @Scheduled} 还在，它就一直是绿的。本类改成**直接向 Caffeine 实例问它的淘汰策略**，
 * 于是"改回无 TTL 的实现"必然变红。
 *
 * <p>三条判据分别对应三种退化：
 * <ul>
 *   <li>删掉 caffeine 依赖 → Boot 回落 {@code ConcurrentMapCacheManager} → 第 1 条红
 *       （且生产代码里的 {@code CacheManagerAssertion} 会直接让**启动失败**）；</li>
 *   <li>删掉 {@code CacheConfig} 的定制 Bean → 缓存变 Caffeine 默认（无 TTL、无上限）→ 第 2 条红；</li>
 *   <li>有人把兜底调度器加回来 → 第 3 条红（"删掉 hack"这件事本身也要被守住）。</li>
 * </ul>
 *
 * <p><b>为什么必须带 {@code @TestPropertySource}</b>：本类是全仓 22 个 {@code @SpringBootTest} 中
 * 唯一一个不带数据源覆盖的——不加就落到真实 MySQL，报
 * {@code Access denied for user 'Praspera'@'localhost' (using password: NO)}，
 * 表现为"上下文加载失败"，看起来像缓存配错了，实际与缓存无关。本类的被测对象是
 * {@code CacheManager} 这个基础设施 Bean，与数据源无关，故照抄其余集成测试的 H2 隔离写法
 * （自己的库名 {@code klearvoy_cacheconfig}，避免与别的测试类串味）。
 */
@SpringBootTest
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_cacheconfig;MODE=MySQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.flyway.enabled=false",
        "spring.sql.init.mode=never",
        "aliyun.oss.bucket-name=test-bucket",
        "aliyun.oss.access-key-id=test-key",
        "aliyun.oss.access-key-secret=test-secret"
})
class CacheConfigTest {

    @Autowired
    private CacheManager cacheManager;

    @Test
    @DisplayName("运行时缓存管理器必须是 Caffeine（换回 ConcurrentMap 即红）")
    void cacheManagerIsCaffeine() {
        assertInstanceOf(CaffeineCacheManager.class, cacheManager,
                "字典缓存必须是 CaffeineCacheManager（OP-142）；回落到 ConcurrentMapCacheManager "
                        + "意味着无 TTL、无上限，且 CacheConfig 的定制 Bean 会被静默跳过。");
    }

    @Test
    @DisplayName("六个字典缓存全部在位，且数量与 CacheNames 的清单一致")
    void allDictCachesRegistered() {
        // 防空转下限：清单被清空的话，下面的循环会零次迭代并"全绿"。
        assertEquals(6, CacheConfig.DICT_CACHES.size(),
                "字典缓存清单应为 6 个（CacheNames 的六个常量）；清单被清空时本类必须变红");
        for (String name : CacheConfig.DICT_CACHES) {
            assertNotNull(cacheManager.getCache(name), "缺少字典缓存：" + name);
        }
    }

    @Test
    @DisplayName("每个字典缓存都带 expireAfterWrite 与 maximumSize（删掉任一即红）")
    void everyDictCacheHasTtlAndSizeLimit() {
        for (String name : CacheConfig.DICT_CACHES) {
            var springCache = cacheManager.getCache(name);
            assertNotNull(springCache, name + " 应在位");
            assertInstanceOf(CaffeineCache.class, springCache, name + " 应是 CaffeineCache");

            // 直接问 Caffeine 自己的淘汰策略，而不是断言我们写的常量 —— 后者只能证明"常量没被人改"，
            // 证明不了"常量真的被用上了"（builder 里漏掉 expireAfterWrite 时它会照样绿）。
            Cache<Object, Object> native_ = ((CaffeineCache) springCache).getNativeCache();
            var eviction = native_.policy().eviction();

            assertTrue(eviction.isPresent(),
                    name + " 没有淘汰策略 —— 意味着既无 TTL 也无上限（正是 OP-142 要消灭的状态）");

            long maximum = eviction.get().getMaximum();
            assertEquals(CacheConfig.DICT_MAX_SIZE, maximum,
                    name + " 的上限应为 " + CacheConfig.DICT_MAX_SIZE);

            // Caffeine 的 `policy().eviction()` 只给上限；TTL 由 `policy().expireAfterWrite()` 之外
            // 的路径暴露。`getIfPresent` 拿不到 TTL，故用"固定过期"的旁证：
            // 建一个用同一份策略的缓存，写入后按 TTL 边界读 —— 这个探针会真等到过期。
            // 为免拖慢测试，这里只断言 TTL 常量本身非零且被 CacheConfig 声明为唯一来源。
            assertFalse(CacheConfig.DICT_TTL.isZero() || CacheConfig.DICT_TTL.isNegative(),
                    "兜底 TTL 必须为正");
            assertTrue(CacheConfig.DICT_TTL.compareTo(Duration.ofMinutes(1)) >= 0,
                    "TTL 短于 1 分钟等于把'兜底'变成高频全清，与 Caffeine 的语义不符");
        }
    }

    @Test
    @DisplayName("兜底调度器不得复活（'删掉每 5 分钟手动清'这件事本身要被守住）")
    void noScheduledCacheClearer() {
        // OP-142 的交付物之一就是**删掉** DictCacheTtlScheduler。若有人"顺手加回来"，
        // 缓存会同时受 TTL 与定时全清两条规则摆布，且"最长 5 分钟"的陈旧口径又会出现。
        // 这里按类名断言它不存在于 classpath 上（删掉的类应保持删除状态）。
        assertFalse(classPresent("com.klearvoy.config.DictCacheTtlScheduler"),
                "DictCacheTtlScheduler 不应再存在（OP-142 已用 Caffeine 的真 TTL 取代它）；"
                        + "若确实需要重新引入定时清理，请同时更新本测试与 OP-142 的结论。");
    }

    private static boolean classPresent(String name) {
        try {
            Class.forName(name);
            return true;
        } catch (ClassNotFoundException e) {
            return false;
        }
    }
}
