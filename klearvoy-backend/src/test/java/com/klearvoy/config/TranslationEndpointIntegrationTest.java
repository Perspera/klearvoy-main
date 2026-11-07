package com.klearvoy.config;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.entity.Series;
import com.klearvoy.entity.SeriesTranslation;
import com.klearvoy.repository.SeriesRepository;
import com.klearvoy.repository.SeriesTranslationRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.cache.CacheManager;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;

import java.time.Duration;
import java.util.List;
import java.util.Map;

import static com.klearvoy.config.AuthTestSupport.ADMIN_EMAIL;
import static com.klearvoy.config.AuthTestSupport.TEST_SECRET;
import static com.klearvoy.config.AuthTestSupport.USER_EMAIL;
import static com.klearvoy.config.AuthTestSupport.bearer;
import static com.klearvoy.config.AuthTestSupport.createUser;
import static com.klearvoy.config.AuthTestSupport.token;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 机翻 / 校对端点的**真实容器**接线测试（安全 + 未启用行为）。
 *
 * <p><b>为什么必须用真实容器而不是 MockMvc</b>：本组测的正是"安全匹配顺序"与"过滤器链"这类接线——
 * {@code SecurityConfig} 里 {@code /api/admin/translations/**} 一旦漏登记，就会落到末尾的
 * {@code anyRequest().authenticated()}，任何**已登录但非 ADMIN** 的用户都能触发机翻、改校对状态。
 * MockMvc 的装配顺序与真实容器不一致，容易测出假绿。属性与 {@code PublicContentIntegrationTest}
 * 保持一致以复用同一 Spring 上下文缓存。
 *
 * <p>本上下文**未**设置 {@code translation.*} → 默认 {@code enabled=false}，
 * 因此生成端点应返回 503 {@code TRANSLATION_NOT_CONFIGURED}（而不是假装成功）。
 */
@AutoConfigureTestRestTemplate
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_cors;MODE=MySQL;DB_CLOSE_DELAY=-1",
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
class TranslationEndpointIntegrationTest {

    private static final String GENERATE = "/api/admin/translations/product/1/generate";
    private static final String REVIEW = "/api/admin/translations/product/1/ru/review";
    private static final String PROVIDERS = "/api/admin/translations/providers";

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private com.klearvoy.repository.UserRepository userRepository;

    @Autowired
    private SeriesRepository seriesRepository;

    @Autowired
    private SeriesTranslationRepository seriesTranslationRepository;

    @Autowired
    private CacheManager cacheManager;

    private String adminToken;
    private String userToken;

    @BeforeEach
    void seed() {
        createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);
        createUser(userRepository, USER_EMAIL, "USER", true);
        adminToken = token(ADMIN_EMAIL, "ADMIN", 0L, Duration.ofHours(1));
        userToken = token(USER_EMAIL, "USER", 0L, Duration.ofHours(1));
    }

    private ResponseEntity<Map<String, Object>> post(String url, String token, Object body) {
        HttpEntity<Object> entity = token == null
                ? new HttpEntity<>(body)
                : new HttpEntity<>(body, bearer(token));
        return rest.exchange(url, HttpMethod.POST, entity, new ParameterizedTypeReference<>() {});
    }

    private ResponseEntity<Map<String, Object>> get(String url, String token) {
        HttpEntity<?> entity = token == null ? HttpEntity.EMPTY : new HttpEntity<>(bearer(token));
        return rest.exchange(url, HttpMethod.GET, entity, new ParameterizedTypeReference<>() {});
    }

    // ==================== 安全：ADMIN 独占 ====================

    @Test
    @DisplayName("生成端点：无凭证 → 401（不是 200，也不是 500）")
    void generateWithoutCredentialsIs401() {
        assertEquals(HttpStatus.UNAUTHORIZED, post(GENERATE, null, null).getStatusCode());
    }

    @Test
    @DisplayName("⚠️ 生成端点：已登录但非 ADMIN → 403（SecurityConfig 的 ADMIN 规则生效）")
    void generateAsNonAdminIs403() {
        ResponseEntity<Map<String, Object>> resp = post(GENERATE, userToken, null);

        assertEquals(HttpStatus.FORBIDDEN, resp.getStatusCode(),
                "普通用户不得触发机翻（烧钱）。若这里是 200/503，说明 /api/admin/translations/** "
                        + "没有被登记为 ADMIN，落到了 anyRequest().authenticated()。");
    }

    @Test
    @DisplayName("⚠️ 校对端点：非 ADMIN → 403（否则普通用户可把机翻草稿标成已校对 = 伪造已校对内容）")
    void reviewAsNonAdminIs403() {
        ResponseEntity<Map<String, Object>> resp = post(REVIEW, userToken, Map.of("approved", true));

        assertEquals(HttpStatus.FORBIDDEN, resp.getStatusCode());
    }

    @Test
    @DisplayName("provider 概览端点：非 ADMIN → 403；ADMIN → 200")
    void providersEndpointRequiresAdmin() {
        assertEquals(HttpStatus.FORBIDDEN, get(PROVIDERS, userToken).getStatusCode());

        ResponseEntity<Map<String, Object>> ok = get(PROVIDERS, adminToken);
        assertEquals(HttpStatus.OK, ok.getStatusCode());
        assertNotNull(ok.getBody());
        assertEquals(Boolean.TRUE, ok.getBody().get("success"));
        @SuppressWarnings("unchecked")
        Map<String, Object> data = (Map<String, Object>) ok.getBody().get("data");
        assertEquals(Boolean.FALSE, data.get("enabled"), "本上下文未启用机翻 → enabled=false");
    }

    // ==================== 未启用 → 503（不假装成功）====================

    @Test
    @DisplayName("生成端点：ADMIN + enabled=false → 503 TRANSLATION_NOT_CONFIGURED（不是 200）")
    void generateWhenDisabledIs503() {
        ResponseEntity<Map<String, Object>> resp = post(GENERATE, adminToken, null);

        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, resp.getStatusCode(),
                "未启用机翻应返回 503，而不是假装成功（否则后台显示\"已生成\"却什么都没落库）");
        assertNotNull(resp.getBody());
        assertEquals("TRANSLATION_NOT_CONFIGURED", resp.getBody().get("message"));
    }

    @Test
    @DisplayName("校对端点：ADMIN + enabled=false → 仍可用（校对是人工动作，与机翻是否启用无关）")
    void reviewWorksEvenWhenTranslationDisabled() {
        // 校对只改 review_status，不依赖上游；本用例断言它不被 503 误伤。
        // 该实体/语言行可能不存在 → 允许 404；关键是**不是** 503（说明没有被 enabled 校验拦下）。
        int status = post(REVIEW, adminToken, Map.of("approved", true)).getStatusCode().value();
        assertTrue(status != 503,
                "校对不应受 translation.enabled 影响，实际 " + status);
    }

    // ==================== G2：校对/生成必须清公开读缓存 ====================

    /**
     * G2（真 bug）：{@code review} 改 {@code review_status}，会**直接改变公开读的过滤结果**
     * （公开读只回 reviewed），但 {@code GET /api/series} 挂了 {@code @Cacheable}。
     * 若 {@code review} 端点漏 {@code @CacheEvict}，撤销校对后前台**仍展示**该语言，
     * 最长到兜底 TTL（5 分钟）才消失。
     *
     * <p>断言必须挂在"缓存已被预热"的前提上（先读一次把旧结果塞进缓存），否则即使不 evict
     * 也可能读到未缓存的正确结果，用例会**空转**（假绿）。故本用例三步：预热读 → 撤销 →
     * 再读必须变。删掉 {@code review} 的 {@code @CacheEvict} 会让第 3 步读到预热旧值 → 变红。
     */
    @Test
    @DisplayName("G2：撤销校对后公开读 GET /api/series 立即不再返回该语言（review 端点必须清缓存）")
    void unreviewEvictsPublicSeriesCache() {
        clearSeriesCache();
        Series series = new Series();
        series.setSlug("g2-cache-probe");
        Series saved = seriesRepository.save(series);
        Long id = saved.getId();
        saveSeriesTranslation(saved, "zh", "缓存探针系列", ReviewStatus.REVIEWED);
        saveSeriesTranslation(saved, "ru", "Русский", ReviewStatus.REVIEWED);

        try {
            // 1) 预热缓存：ru 是 reviewed → 公开读含 ru；此后该结果进入 @Cacheable 缓存。
            Map<String, Object> before = publicSeriesTranslations(id);
            assertTrue(before.containsKey("zh"), "预热读：zh 应可见");
            assertTrue(before.containsKey("ru"), "预热读：reviewed 的 ru 应可见");

            // 2) 撤销 ru 校对：改 review_status，触发 @CacheEvict（若缺失则缓存不失效）。
            ResponseEntity<Map<String, Object>> resp = post(
                    "/api/admin/translations/series/" + id + "/ru/review", adminToken, Map.of("approved", false));
            assertEquals(HttpStatus.OK, resp.getStatusCode());

            // 3) 再读：缓存已清 → 重新过滤 → ru 消失。
            //    若 @CacheEvict 缺失，这里会命中步骤 1 预热的旧值（仍含 ru）→ 用例变红。
            Map<String, Object> after = publicSeriesTranslations(id);
            assertTrue(after.containsKey("zh"), "zh 仍应为 reviewed");
            assertFalse(after.containsKey("ru"),
                    "撤销校对后 ru 必须立即从公开读消失；仍出现 = review 端点漏了 @CacheEvict");
        } finally {
            // 清理探针数据。用 `deleteAll(Iterable)` / `deleteById`（SimpleJpaRepository 自带事务）
            // 而不是派生的 `deleteBySeriesId`——后者没有事务、在测试线程里会抛
            // "No EntityManager with actual transaction available"。清完再清一次缓存，
            // 避免把"含本探针系列"的列表留在共享上下文里影响其他用例。
            try {
                seriesTranslationRepository.deleteAll(seriesTranslationRepository.findBySeriesId(id));
                seriesRepository.deleteById(id);
            } finally {
                clearSeriesCache();
            }
        }
    }

    private void clearSeriesCache() {
        var cache = cacheManager.getCache(CacheNames.SERIES);
        if (cache != null) {
            cache.clear();
        }
    }

    private void saveSeriesTranslation(Series series, String lang, String name, ReviewStatus status) {
        SeriesTranslation row = new SeriesTranslation();
        row.setSeries(series);
        row.setLang(lang);
        row.setName(name);
        row.setReviewStatus(status);
        seriesTranslationRepository.save(row);
    }

    /** 从公开读 {@code GET /api/series} 里取出指定系列的 translations 映射（缺则空表）。 */
    @SuppressWarnings("unchecked")
    private Map<String, Object> publicSeriesTranslations(Long id) {
        ResponseEntity<Map<String, Object>> resp = get("/api/series", null);
        assertEquals(HttpStatus.OK, resp.getStatusCode());
        assertNotNull(resp.getBody());
        List<Map<String, Object>> list = (List<Map<String, Object>>) resp.getBody().get("data");
        for (Map<String, Object> s : list) {
            if (((Number) s.get("id")).longValue() == id) {
                Map<String, Object> translations = (Map<String, Object>) s.get("translations");
                return translations == null ? Map.of() : translations;
            }
        }
        return Map.of();
    }

    @Test
    @DisplayName("守卫自身有效：测试密钥与运行时一致（防空转）")
    void testSecretMatchesRuntime() {
        assertEquals(TEST_SECRET, "test-secret-key-at-least-32-bytes-long-for-hs256!!");
    }
}
