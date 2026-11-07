package com.klearvoy.config;

import com.github.benmanes.caffeine.cache.Caffeine;
import org.springframework.boot.cache.autoconfigure.CacheManagerCustomizer;
import org.springframework.cache.CacheManager;
import org.springframework.cache.annotation.EnableCaching;
import org.springframework.cache.caffeine.CaffeineCacheManager;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Duration;
import java.util.List;

/**
 * 字典缓存实现（OP-142）：Caffeine，带**真 TTL 与上限**。
 *
 * <p><b>为什么换</b>：此前用 Spring Boot 默认的 {@code ConcurrentMapCacheManager} ——
 * 无 TTL、无上限（架构评审 A-34 / P1-17）。写路径的 {@code @CacheEvict(allEntries=true)}
 * 是即时失效的，所以正常改字典前台立刻可见；那个 TTL 是**兜底**：万一有哪条写路径漏了
 * 失效注解（或直接改了库），列表最多脏这么久。原先的兜底是
 * {@code DictCacheTtlScheduler} —— 一个每 5 分钟把六个字典缓存**整体清空**的
 * {@code @Scheduled}，代价是"最长 5 分钟不生效"且定时任务与真实过期语义无关。
 * 换成 Caffeine 后兜底由缓存自身的 {@code expireAfterWrite} 承担，调度器随之删除
 * （它的类注释当初就写着"后续若引入 Caffeine，可删除本调度器"）。
 *
 * <p><b>为什么 TTL 是 10 分钟而不是更短</b>：正常路径根本不依赖它（写后即时 evict），
 * 它只在"漏了一条 evict"时决定脏读窗口。定得比原来的 5 分钟更长是有意的取舍：
 * 缓存命中省下的是一次全表查询 + 序列化，而漏 evict 是缺陷、该由测试去抓
 * （{@code CacheEvictionAnnotationTest} 就是干这个的），不该靠"频繁全清"掩盖。
 * 真要立刻生效，改字典走后台接口即可 —— 那条路是即时失效的。
 *
 * <p><b>为什么不配 {@code maximumSize} 之外的淘汰策略</b>：六个字典都是几十行的全量列表，
 * 上限 1000 只是给"某种前缀查询爆炸"兜个底，正常永远到不了。
 *
 * <p><b>单实例前提未变</b>：缓存仍在**进程内存**里，各实例各一份（架构评审 A-07 的第一条）。
 * 换 Caffeine 不改变这一点 —— 上第二实例前仍须先把缓存外置。
 */
@Configuration
@EnableCaching
public class CacheConfig {

    /** 兜底 TTL：仅用于"异常写路径"导致的脏读上限，正常写路径由 @CacheEvict 即时失效。 */
    public static final Duration DICT_TTL = Duration.ofMinutes(10);

    /** 单个字典缓存的条目上限：字典是几十行的全量列表，这个数字只是防爆炸的兜底。 */
    public static final long DICT_MAX_SIZE = 1000L;

    /** 全部字典缓存名（与 {@link CacheNames} 同源，避免两处各列一份而漂移）。 */
    public static final List<String> DICT_CACHES = List.of(
            CacheNames.SERIES,
            CacheNames.MATERIALS,
            CacheNames.INSTALLATION_METHODS,
            CacheNames.PRODUCT_CATEGORIES,
            CacheNames.PRODUCT_STYLES,
            CacheNames.SURFACE_FINISHES);

    /**
     * 把 Boot 自动配置出来的 Caffeine 缓存管理器**就地**定制成字典缓存策略。
     *
     * <p>用 {@link CacheManagerCustomizer} 而不是自己 {@code new CaffeineCacheManager()}：
     * 前者在 Boot 已装配好的实例上改配置，`spring.cache.*` 之类的标准属性仍然生效；
     * 后者会绕开自动配置，日后再加缓存（或改配置项）就会出现"两处都以为自己在管事"。
     */
    @Bean
    public CacheManagerCustomizer<CaffeineCacheManager> dictCacheCustomizer() {
        return cacheManager -> {
            cacheManager.setCaffeine(Caffeine.newBuilder()
                    .expireAfterWrite(DICT_TTL)
                    .maximumSize(DICT_MAX_SIZE)
                    .recordStats());
            // 显式登记缓存名：不登记则第一个访问的缓存名会套用上面的全局策略，
            // 但"有哪些字典缓存"就没有单一来源了。这里与 CacheNames 保持同一份清单。
            cacheManager.setCacheNames(DICT_CACHES);
        };
    }

    /**
     * 编译期护栏：这段配置只对 {@link CaffeineCacheManager} 有意义。
     *
     * <p>若哪天有人把 caffeine 依赖删掉，Boot 会回落到 {@code ConcurrentMapCacheManager}，
     * 而 {@code CacheManagerCustomizer<CaffeineCacheManager>} 那个 Bean **不会被调用**
     * ——它不会报错，只是静默失效：TTL 又没了，且没有任何迹象。
     * 下面这个 Bean 按类型强制要求 Caffeine 缓存管理器在位上，缺了就是启动失败（loud 优于 silent）。
     */
    @Bean
    public CacheManagerAssertion caffeineRequired(CacheManager cacheManager) {
        return new CacheManagerAssertion(cacheManager);
    }

    /** 见 {@link #caffeineRequired(CacheManager)}：启动即断言缓存实现正确。 */
    public static class CacheManagerAssertion {
        public CacheManagerAssertion(CacheManager cacheManager) {
            if (!(cacheManager instanceof CaffeineCacheManager)) {
                throw new IllegalStateException(
                        "字典缓存必须是 CaffeineCacheManager（OP-142），实际是 "
                                + cacheManager.getClass().getName()
                                + " —— 请检查 com.github.ben-manes.caffeine:caffeine 依赖是否还在。"
                                + "回落实现无 TTL、无上限，且本类的定制 Bean 会被静默跳过。");
            }
        }
    }
}
