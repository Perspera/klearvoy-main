package com.klearvoy.config;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.klearvoy.entity.CaseEntity;
import com.klearvoy.entity.NewsEntity;
import com.klearvoy.entity.Product;
import com.klearvoy.entity.Series;
import com.klearvoy.repository.CaseRepository;
import com.klearvoy.repository.NewsRepository;
import com.klearvoy.repository.ProductRepository;
import com.klearvoy.repository.SeriesRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 公开内容读取面的**端到端**接线（OP-21）。
 *
 * <p><b>为什么补这一组</b>：service 层（`ProductServiceTest` / `NewsServiceTest` / `CaseServiceTest`）
 * 早已覆盖各自的取数逻辑，但**HTTP 这一层没人走**——于是下面这些"两半各自正确、中间断掉"的
 * 问题一个都不会被现有测试发现：
 * <ul>
 *   <li>{@code SecurityConfig} 的 matcher **顺序**（先匹配先赢）。公开读规则一旦被排到
 *       {@code anyRequest().authenticated()} 之后，前台整站会静默变成 401；反过来
 *       管理端读规则排错，会把内部字段公开出去。</li>
 *   <li>{@code stripInternal} 是在**控制器**里调的（service 不脱敏），只测 service 等于没测它。</li>
 *   <li>草稿可见性：{@code /api/public/cases|news} 必须只返回 `PUBLISHED`，
 *       而"只返回已发布"这个条件写在 service 的派生查询里，控制器/安全层都不会再兜。</li>
 *   <li>不存在 id 的 404：这是前端"软 404"（HTTP 200 + not-found 页面）在**后端侧**的对照——
 *       后端本来就该 404，别把它当成前端的锅。</li>
 *   <li>公开**单条**端点（OP-09）的放行范围：`SecurityConfig` 的公开读规则写的是精确路径
 *       （`"/api/public/news"`），**不覆盖**子路径。详情端点漏登记就是匿名 401，而带 token
 *       自测一切正常——这条只有"不带凭证打真实容器"才测得出来。</li>
 * </ul>
 *
 * <p><b>为什么用真实容器</b>：过滤链顺序、安全匹配、参数绑定这些"接线"问题在 MockMvc 下
 * 装配顺序与真实容器不一致，容易测出假的绿（同 {@code CorsPreflightIntegrationTest} 的结论）。
 * 属性与 {@code RequestShapeIntegrationTest} 保持一致，以便复用同一个 Spring 上下文缓存。
 */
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
class PublicContentIntegrationTest {

    private static final String PRODUCT_CODE = "IT-PUBLIC-001";
    private static final String SERIES_SLUG = "it-test-series";
    private static final String NEWS_PUBLISHED = "IT 已发布新闻";
    private static final String NEWS_DRAFT = "IT 草稿新闻";
    private static final String CASE_PUBLISHED = "IT 已发布案例";
    private static final String CASE_DRAFT = "IT 草稿案例";

    private static final ObjectMapper JSON = new ObjectMapper();

    @Autowired private TestRestTemplate rest;
    @Autowired private ProductRepository productRepository;
    @Autowired private SeriesRepository seriesRepository;
    @Autowired private NewsRepository newsRepository;
    @Autowired private CaseRepository caseRepository;

    private Long productId;
    private Long newsPublishedId;
    private Long newsDraftId;
    private Long casePublishedId;
    private Long caseDraftId;

    /**
     * 幂等种数据：同一个 Spring 上下文会被多个测试类复用，`@BeforeEach` 又会跑多次，
     * 所以每一步都先查再写，不用 `deleteAll`（那会误删别的测试类种下的数据）。
     */
    @BeforeEach
    void seed() {
        Series series = seriesRepository.findAll().stream()
                .filter(s -> SERIES_SLUG.equals(s.getSlug()))
                .findFirst()
                .orElseGet(() -> {
                    Series s = new Series();
                    s.setName("IT 测试系列");
                    s.setNameEn("IT Test Series");
                    s.setSlug(SERIES_SLUG);
                    s.setVersion(0L);
                    return seriesRepository.save(s);
                });

        productId = productRepository.findByCompanyCode(PRODUCT_CODE)
                .map(Product::getId)
                .orElseGet(() -> {
                    Product p = new Product();
                    p.setCompanyCode(PRODUCT_CODE);
                    p.setNameCn("IT 测试产品");
                    p.setNameEn("IT Test Product");
                    p.setInstallationMethod("screw");
                    p.setMaterial("steel");
                    p.setSeries(series);
                    p.setSubtype("");
                    p.setStatus("正常");
                    p.setCreator("it-test-creator");
                    p.setRemark("仅管理端可见的内部备注");
                    p.setVersion(0L);
                    p.setCreatedAt(LocalDateTime.now());
                    p.setUpdatedAt(LocalDateTime.now());
                    return productRepository.save(p).getId();
                });

        newsPublishedId = ensureNews(NEWS_PUBLISHED, "PUBLISHED");
        newsDraftId = ensureNews(NEWS_DRAFT, "DRAFT");
        casePublishedId = ensureCase(CASE_PUBLISHED, "PUBLISHED");
        caseDraftId = ensureCase(CASE_DRAFT, "DRAFT");
    }

    /**
     * 幂等地取到一条新闻的 id：存在就查出来，不存在才新建。
     *
     * <p>注意**不能**写成"先 noneMatch 判存在、再 save"，然后把 save 的返回值当 id——
     * 同一个 Spring 上下文被复用、`@BeforeEach` 会跑第二次，那时 noneMatch 为 false、
     * 整段跳过，id 字段就留在 null 上，后面所有 `/{id}` 请求都会变成 404 而**看起来像是
     * 接口坏了**。这里每次运行都重新解析 id，才与上下文缓存无关。
     */
    private Long ensureNews(String title, String status) {
        return newsRepository.findAll().stream()
                .filter(n -> title.equals(n.getTitle()))
                .findFirst()
                .map(NewsEntity::getId)
                .orElseGet(() -> newsRepository.save(news(title, status)).getId());
    }

    private Long ensureCase(String title, String status) {
        return caseRepository.findAll().stream()
                .filter(c -> title.equals(c.getTitle()))
                .findFirst()
                .map(CaseEntity::getId)
                .orElseGet(() -> caseRepository.save(caseItem(title, status)).getId());
    }

    private NewsEntity news(String title, String status) {
        NewsEntity n = new NewsEntity();
        n.setTitle(title);
        n.setContent("正文");
        n.setCategory("company");
        n.setStatus(status);
        n.setVersion(0L);
        n.setSortOrder(0);
        n.setCreatedAt(LocalDateTime.now());
        return n;
    }

    private CaseEntity caseItem(String title, String status) {
        CaseEntity c = new CaseEntity();
        c.setTitle(title);
        c.setDescription("描述");
        c.setSector("office");
        c.setStatus(status);
        c.setVersion(0L);
        c.setSortOrder(0);
        c.setCreatedAt(LocalDateTime.now());
        return c;
    }

    private JsonNode getJson(String path) {
        ResponseEntity<String> resp = rest.getForEntity(path, String.class);
        assertEquals(200, resp.getStatusCode().value(), "GET " + path + " 应返回 200");
        try {
            return JSON.readTree(resp.getBody());
        } catch (Exception e) {
            throw new AssertionError("响应不是合法 JSON：" + resp.getBody(), e);
        }
    }

    /** 只取状态码：给"应当失败"的用例用，避免复用 {@link #getJson} 里那条 200 断言。 */
    private int status(String path) {
        return rest.getForEntity(path, String.class).getStatusCode().value();
    }

    /** JSON 对象的键集合（已排序），用于比对两个响应**形状**是否一致。 */
    private static List<String> sortedKeys(JsonNode node) {
        List<String> keys = new ArrayList<>();
        node.fieldNames().forEachRemaining(keys::add);
        Collections.sort(keys);
        return keys;
    }

    @Test
    @DisplayName("公开产品列表：200 + 真实数据 + **不含**内部字段（stripInternal 生效）")
    void publicProductListHidesInternalFields() {
        JsonNode body = getJson("/api/products?size=100");

        assertTrue(body.path("success").asBoolean(), "响应信封应为 success=true");
        JsonNode content = body.path("data").path("content");
        assertTrue(content.isArray(), "data.content 应是数组");

        // 防空转：必须真的读到我们种下的那条，否则下面"没有内部字段"的断言在空集合上恒真。
        JsonNode seeded = null;
        for (JsonNode node : content) {
            if (PRODUCT_CODE.equals(node.path("companyCode").asText())) seeded = node;
        }
        assertNotNull(seeded, "公开列表里应能看到种下的产品 " + PRODUCT_CODE + "（实际：" + content + "）");

        // 公开读必须隐藏内部字段：置 null + @JsonInclude(NON_NULL) → 键直接不出现。
        // 用 JSON 树判"键存在与否"，而不是字符串包含——`"status"` 这种子串在别的字段值里
        // 也可能出现，字符串判据会给出假绿/假红。
        for (String internal : new String[]{"status", "creator", "remark", "version"}) {
            assertFalse(seeded.has(internal),
                    "公开产品响应不该带内部字段 `" + internal + "`，实际响应：" + seeded);
        }
        // 反证：对外字段确实在（否则"什么都不返回"也能通过上面那条）。
        assertTrue(seeded.has("companyCode") && seeded.has("seriesSlug"),
                "对外字段（companyCode / seriesSlug）必须保留：" + seeded);
    }

    @Test
    @DisplayName("公开产品详情：存在 → 200 且脱敏；不存在 → 404（不是 200 软 404）")
    void publicProductDetailStatusCodes() {
        JsonNode ok = getJson("/api/products/" + productId);
        assertFalse(ok.path("data").has("status"), "详情接口同样必须脱敏：" + ok.path("data"));

        ResponseEntity<String> missing = rest.getForEntity("/api/products/99999999", String.class);
        assertEquals(404, missing.getStatusCode().value(),
                "不存在的产品必须 404。返回 200 会让前端拿到空壳页面，"
                        + "而且爬虫会把软 404 当成可索引页面。");
    }

    @Test
    @DisplayName("公开案例 / 新闻：只返回已发布，草稿不可见")
    void publicListsHideDrafts() {
        String cases = rest.getForEntity("/api/public/cases", String.class).getBody();
        assertNotNull(cases);
        assertTrue(cases.contains(CASE_PUBLISHED), "已发布案例应可见：" + cases);
        assertFalse(cases.contains(CASE_DRAFT), "草稿案例不得出现在公开接口：" + cases);

        String news = rest.getForEntity("/api/public/news", String.class).getBody();
        assertNotNull(news);
        assertTrue(news.contains(NEWS_PUBLISHED), "已发布新闻应可见：" + news);
        assertFalse(news.contains(NEWS_DRAFT), "草稿新闻不得出现在公开接口：" + news);
    }

    // ==================== OP-09：公开单条接口 ====================

    @Test
    @DisplayName("公开新闻单条：已发布 → 200，且字段集合与列表里的同一条**完全一致**")
    void publicNewsDetailMatchesListShape() {
        JsonNode detail = getJson("/api/public/news/" + newsPublishedId).path("data");
        assertEquals(NEWS_PUBLISHED, detail.path("title").asText());
        assertEquals(newsPublishedId.longValue(), detail.path("id").asLong());

        // 从列表里捞出同一条做对照。防空转：捞不到就说明种数据/接口有问题，必须红。
        JsonNode fromList = null;
        for (JsonNode node : getJson("/api/public/news").path("data")) {
            if (node.path("id").asLong() == newsPublishedId) fromList = node;
        }
        assertNotNull(fromList, "公开列表里应能按 id 找到同一条新闻（实际：" + newsPublishedId + "）");

        // 逐键比对，而不是抽查 title/content 几个字段：详情一旦换了 DTO（少字段/多字段），
        // 前端详情页会静默渲染出 undefined，而只查 title 的断言完全看不出来。
        assertEquals(sortedKeys(fromList), sortedKeys(detail),
                "单条接口的字段集合必须与列表一致，否则列表卡片与详情页会走两套形状");
    }

    @Test
    @DisplayName("公开案例单条：已发布 → 200，且**未认证**即可访问（permitAll 覆盖了子路径）")
    void publicCaseDetailIsAnonymousAccessible() {
        // TestRestTemplate 不带任何凭证，这条 200 本身就是 permitAll 的证明。
        // 这正是 OP-09 最容易踩的坑：SecurityConfig 的列表规则是**精确路径**，
        // 漏加 "/api/public/cases/*" 的话这里会是 401，而本地带 token 自测完全正常。
        JsonNode data = getJson("/api/public/cases/" + casePublishedId).path("data");

        assertEquals(CASE_PUBLISHED, data.path("title").asText());
        assertEquals(casePublishedId.longValue(), data.path("id").asLong());
    }

    @Test
    @DisplayName("公开单条：草稿 id → 404（草稿正文不得从单条接口漏出去）")
    void publicDetailHidesDrafts() {
        assertEquals(404, status("/api/public/news/" + newsDraftId),
                "草稿新闻经单条接口可读，等于绕过列表接口的过滤把未发布内容公开");
        assertEquals(404, status("/api/public/cases/" + caseDraftId),
                "草稿案例经单条接口可读，等于绕过列表接口的过滤把未发布内容公开");
    }

    @Test
    @DisplayName("公开单条：不存在的 id → 404；非数字 id → 400（不是 500）")
    void publicDetailRejectsBadIds() {
        assertEquals(404, status("/api/public/news/99999999"));
        assertEquals(404, status("/api/public/cases/99999999"));

        // 类型转换失败由 GlobalExceptionHandler 的 MethodArgumentTypeMismatch 分支接管成 400。
        // 守的是"请求形状不对必须 4xx"：一旦被兜底的 Exception 分支抢走成 500，
        // 用户输错链接会被前端当成服务故障（还会污染错误率指标）。
        assertEquals(400, status("/api/public/news/abc"));
        assertEquals(400, status("/api/public/cases/abc"));
    }

    @Test
    @DisplayName("公开单条：草稿与不存在的 id 响应**同形**（无法据此枚举未发布清单）")
    void draftAndMissingAreIndistinguishable() {
        ResponseEntity<String> draft = rest.getForEntity("/api/public/news/" + newsDraftId, String.class);
        ResponseEntity<String> missing = rest.getForEntity("/api/public/news/99999999", String.class);

        assertEquals(404, draft.getStatusCode().value());
        assertEquals(missing.getStatusCode().value(), draft.getStatusCode().value(),
                "草稿与不存在的 id 若返回不同状态码（例如草稿回 403），就能被用来枚举未发布内容");
    }

    // ==================== 其余公开面 ====================

    @Test
    @DisplayName("管理端产品读取未带凭证 → 401（公开读规则没有越界放行）")
    void adminProductReadRequiresAuth() {
        ResponseEntity<String> resp = rest.getForEntity("/api/products/admin/list", String.class);

        // 这条与 publicProductListHidesInternalFields 是一对：`GET /api/products/**` 是 permitAll，
        // 而 `/api/products/admin/**` 必须排在它**之前**（先匹配先赢）。顺序写反的话，
        // 管理端读取会落进 permitAll 分支，把内部字段（status/creator/remark）暴露给全网。
        assertEquals(401, resp.getStatusCode().value(),
                "管理端读取未带凭证应 401，实际 " + resp.getStatusCode().value()
                        + "。若返回 200，说明 /api/products/** 的 permitAll 越界覆盖了 /admin/**。");
    }

    @Test
    @DisplayName("探活与公开设置端点：200（Nginx 探针的上游）")
    void healthAndPublicSettingsAreReachable() {
        assertEquals(200, rest.getForEntity("/api/public/health", String.class).getStatusCode().value());
        assertEquals(200, rest.getForEntity("/api/public/health/readiness", String.class).getStatusCode().value());
        assertEquals(200, rest.getForEntity("/api/public/settings", String.class).getStatusCode().value());
    }
}
