package com.klearvoy.config;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.klearvoy.common.ReviewStatus;
import com.klearvoy.entity.ProductCategory;
import com.klearvoy.entity.ProductCategoryTranslation;
import com.klearvoy.repository.ProductCategoryRepository;
import com.klearvoy.repository.ProductCategoryTranslationRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * T03：新增字典（以**产品类目**为代表）的读写契约端到端接线。
 *
 * <p>三件事一起守：
 * <ol>
 *   <li><b>公开读只回 reviewed</b>：draft 机翻对前台视为"不存在"（与产品 / 系列 / 材质同口径）；</li>
 *   <li><b>管理端读回全部</b>：{@code /admin/list} 含 draft，供翻译管理页校对（且必须 ADMIN-only，
 *       否则未校对的机翻会提前泄漏给普通登录用户）；</li>
 *   <li><b>写端点清缓存</b>：{@code @Cacheable} 的公开列表在写（{@code @CacheEvict(allEntries=true)}）
 *       后必须立刻反映新数据——漏了 evict 会出现"新增了但前台看不到"的静默脏读。</li>
 * </ol>
 *
 * <p><b>为什么用 MockMvc 而非真实容器</b>：本类要分别以匿名 / ADMIN 身份打同一端点验证鉴权，
 * MockMvc 的 {@code user(...)} 无需真实登录换取 JWT，最直接。字典隔离在自己的 H2 库
 * （{@code klearvoy_dictcat}），断言用"按 code 认领"而非全量计数，避免与共享库里的数据串味。
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_dictcat;MODE=MySQL;DB_CLOSE_DELAY=-1",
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
class ProductCategoryDictIntegrationTest {

    /** 目标类目：zh=draft、en=reviewed，用来区分公开/管理两种口径。 */
    private static final String MIXED_CODE = "it-dictcat-mixed";
    /** 写入用例用的类目（每个用例前清理）。 */
    private static final String WRITE_CODE = "it-dictcat-write";

    private static final ObjectMapper JSON = new ObjectMapper();

    @Autowired private MockMvc mockMvc;
    @Autowired private ProductCategoryRepository categoryRepository;
    @Autowired private ProductCategoryTranslationRepository translationRepository;
    @Autowired private CacheManager cacheManager;
    @Autowired private PlatformTransactionManager transactionManager;

    @BeforeEach
    void seed() {
        // 清空全部缓存：@Cacheable 的公开列表可能被上一个用例捂热，不清理会读到脏快照。
        clearCaches();

        Long id = ensureCategory(MIXED_CODE);
        ensureTranslation(id, "zh", "IT 字典类目 中文（草稿）", ReviewStatus.DRAFT);
        ensureTranslation(id, "en", "IT dict category (reviewed)", ReviewStatus.REVIEWED);

        // 清理写入用例可能残留的数据（上下文复用 / 用例重跑）。派生删除必须包在事务里，
        // 否则 SimpleJpaRepository 会抛 "No EntityManager with actual transaction available"。
        deleteCategoryIfPresent(WRITE_CODE);
    }

    private void deleteCategoryIfPresent(String code) {
        new TransactionTemplate(transactionManager).executeWithoutResult(status ->
                categoryRepository.findByCode(code).ifPresent(c -> {
                    translationRepository.deleteByCategoryId(c.getId());
                    categoryRepository.deleteById(c.getId());
                }));
    }

    private void clearCaches() {
        for (String name : cacheManager.getCacheNames()) {
            Cache cache = cacheManager.getCache(name);
            if (cache != null) {
                cache.clear();
            }
        }
    }

    // ==================== 幂等 seeding ====================

    private Long ensureCategory(String code) {
        return categoryRepository.findByCode(code).map(ProductCategory::getId).orElseGet(() -> {
            ProductCategory c = new ProductCategory();
            c.setCode(code);
            c.setSortOrder(0);
            c.setVersion(0L);
            return categoryRepository.save(c).getId();
        });
    }

    private void ensureTranslation(Long categoryId, String lang, String name, ReviewStatus status) {
        for (ProductCategoryTranslation row : translationRepository.findByCategoryId(categoryId)) {
            if (lang.equals(row.getLang())) {
                if (row.getReviewStatus() != status) {
                    row.setReviewStatus(status);
                    translationRepository.save(row);
                }
                return;
            }
        }
        ProductCategoryTranslation t = new ProductCategoryTranslation();
        t.setCategory(categoryRepository.getReferenceById(categoryId));
        t.setLang(lang);
        t.setName(name);
        t.setReviewStatus(status);
        translationRepository.save(t);
    }

    // ==================== HTTP 辅助 ====================

    private String publicList() throws Exception {
        return mockMvc.perform(get("/api/product-categories"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
    }

    private String adminList() throws Exception {
        return mockMvc.perform(get("/api/product-categories/admin/list")
                        .with(user("admin@example.invalid").roles("ADMIN")))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
    }

    /** 在响应体 {@code data[]} 里按 code 找节点（找不到返回 null）。 */
    private static JsonNode findNode(String body, String code) {
        try {
            for (JsonNode node : JSON.readTree(body).path("data")) {
                if (code.equals(node.path("code").asText())) {
                    return node;
                }
            }
            return null;
        } catch (Exception e) {
            throw new AssertionError("响应不是合法 JSON：" + body, e);
        }
    }

    // ==================== 断言 ====================

    @Test
    @DisplayName("公开读只回 reviewed 译文：draft 的 zh 被剥掉，reviewed 的 en 保留")
    void publicReturnsOnlyReviewed() throws Exception {
        JsonNode node = findNode(publicList(), MIXED_CODE);

        assertNotNull(node, "公开列表应含 " + MIXED_CODE);
        JsonNode translations = node.path("translations");
        assertTrue(translations.has("en"), "reviewed 的 en 应保留，实际：" + translations);
        assertFalse(translations.has("zh"), "draft 的 zh 应被公开读剥掉，实际：" + translations);
        assertFalse(node.has("version"), "公开读不该带乐观锁 version：" + node);
    }

    @Test
    @DisplayName("管理端读回全部译文（含 draft），供翻译管理页校对")
    void adminReturnsAllTranslations() throws Exception {
        JsonNode node = findNode(adminList(), MIXED_CODE);

        assertNotNull(node, "管理端列表应含 " + MIXED_CODE);
        JsonNode translations = node.path("translations");
        assertTrue(translations.has("zh"), "管理端应含 draft 的 zh，实际：" + translations);
        assertTrue(translations.has("en"), "管理端应含 reviewed 的 en，实际：" + translations);
        assertTrue(node.has("version") && node.path("version").isNumber(),
                "管理端列表必须仍返回 version（字典页更新靠它 409）：" + node);
    }

    @Test
    @DisplayName("匿名访问管理端字典列表被拒（不得泄漏 draft 译文）")
    void adminListRejectsAnonymous() throws Exception {
        mockMvc.perform(get("/api/product-categories/admin/list"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("匿名写字典被拒（写端点 ADMIN-only）")
    void anonymousCreateRejected() throws Exception {
        mockMvc.perform(post("/api/product-categories")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"it-dictcat-anon\",\"translations\":{\"zh\":{\"name\":\"x\"}}}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("新增类目后公开缓存被清空：新类目立刻出现在公开列表里（@CacheEvict allEntries）")
    void createEvictsPublicCache() throws Exception {
        // 先读一次公开列表，把 @Cacheable 的缓存捂热（此时不含 WRITE_CODE）。
        assertNull(findNode(publicList(), WRITE_CODE), "写入前公开列表不应含 " + WRITE_CODE);

        mockMvc.perform(post("/api/product-categories")
                        .with(user("admin@example.invalid").roles("ADMIN"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"" + WRITE_CODE + "\",\"sortOrder\":1,"
                                + "\"translations\":{\"zh\":{\"name\":\"IT 新类目\"},"
                                + "\"en\":{\"name\":\"IT new category\"}}}"))
                .andExpect(status().isCreated());

        assertNotNull(findNode(publicList(), WRITE_CODE),
                "新增后公开列表应含 " + WRITE_CODE + "——若缺，说明写端点没有清空公开缓存");
    }

    @Test
    @DisplayName("删除类目：管理端可删，删后库中不再有该 code")
    void deleteRemovesCategory() throws Exception {
        String created = mockMvc.perform(post("/api/product-categories")
                        .with(user("admin@example.invalid").roles("ADMIN"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"" + WRITE_CODE + "\","
                                + "\"translations\":{\"zh\":{\"name\":\"IT 待删类目\"}}}"))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        long id = JSON.readTree(created).path("data").path("id").asLong();
        assertTrue(id > 0, "创建应返回 id，实际响应：" + created);

        mockMvc.perform(delete("/api/product-categories/" + id)
                        .with(user("admin@example.invalid").roles("ADMIN")))
                .andExpect(status().isOk());

        assertFalse(categoryRepository.findByCode(WRITE_CODE).isPresent(),
                "删除后库中不应再有 " + WRITE_CODE);
    }
}
