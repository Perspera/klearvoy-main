package com.klearvoy.config;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.klearvoy.common.ReviewStatus;
import com.klearvoy.entity.CaseEntity;
import com.klearvoy.entity.CaseTranslation;
import com.klearvoy.entity.Material;
import com.klearvoy.entity.NewsEntity;
import com.klearvoy.entity.NewsTranslation;
import com.klearvoy.entity.Product;
import com.klearvoy.entity.ProductCategory;
import com.klearvoy.entity.ProductFinish;
import com.klearvoy.entity.ProductMaterial;
import com.klearvoy.entity.ProductStyle;
import com.klearvoy.entity.ProductTranslation;
import com.klearvoy.entity.ProductVariant;
import com.klearvoy.entity.Series;
import com.klearvoy.entity.SeriesTranslation;
import com.klearvoy.entity.SurfaceFinish;
import com.klearvoy.repository.CaseRepository;
import com.klearvoy.repository.CaseTranslationRepository;
import com.klearvoy.repository.MaterialRepository;
import com.klearvoy.repository.NewsRepository;
import com.klearvoy.repository.NewsTranslationRepository;
import com.klearvoy.repository.ProductCategoryRepository;
import com.klearvoy.repository.ProductFinishRepository;
import com.klearvoy.repository.ProductMaterialRepository;
import com.klearvoy.repository.ProductRepository;
import com.klearvoy.repository.ProductStyleRepository;
import com.klearvoy.repository.ProductTranslationRepository;
import com.klearvoy.repository.ProductVariantRepository;
import com.klearvoy.repository.SeriesRepository;
import com.klearvoy.repository.SeriesTranslationRepository;
import com.klearvoy.repository.SurfaceFinishRepository;
import com.klearvoy.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

import static com.klearvoy.config.AuthTestSupport.ADMIN_EMAIL;
import static com.klearvoy.config.AuthTestSupport.bearer;
import static com.klearvoy.config.AuthTestSupport.createUser;
import static com.klearvoy.config.AuthTestSupport.token;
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
 * <p><b>多语言改造后的接线（V9/V10/V11）</b>：产品的系列名、新闻/案例的标题正文都迁到了
 * 翻译表。公开读在既有的 `status='PUBLISHED'` 之上**再加一层** `review_status='reviewed'`
 * 过滤（控制器里的 `stripUnreviewedTranslations`）——这两层维度不同（发布 vs 校对），
 * 且都发生在控制器，service 单测覆盖不到，所以下面既断言 reviewed 可见、也断言 draft 被滤。
 *
 * <p><b>为什么用真实容器</b>：过滤链顺序、安全匹配、参数绑定这些"接线"问题在 MockMvc 下
 * 装配顺序与真实容器不一致，容易测出假的绿（同 {@code CorsPreflightIntegrationTest} 的结论）。
 * 属性与 {@code RequestShapeIntegrationTest} 保持一致，以便复用同一个 Spring 上下文缓存。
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
class PublicContentIntegrationTest {

    private static final String PRODUCT_CODE = "IT-PUBLIC-001";
    /**
     * 供应商型号（内部对账字段）。只出现在 {@code sht_model}，不出现在编码或译文里，
     * 用来同时证明两件事：公开响应不带回这个值，公开搜索也不能靠它命中。
     */
    private static final String SHT_ONLY_TOKEN = "ZzShtOnlyToken";
    private static final String PUBLIC_VARIANT_SIZE = "120MM";
    /** 挂到公开产品上的类目/风格，用来证明嵌套 version 被抹掉，而不是节点本身缺失。 */
    private static final String PUBLIC_CATEGORY_CODE = "it-public-cat";
    private static final String PUBLIC_STYLE_CODE = "it-public-style";
    /** 挂到公开产品上的材质/表面处理，用来证明导入原词被抹掉，而不是条目本身缺失。 */
    private static final String PUBLIC_MATERIAL_CODE = "it-public-mat";
    private static final String PUBLIC_FINISH_CODE = "it-public-fin";
    private static final String PUBLIC_MATERIAL_TOKEN = "铝合金+钢";
    private static final String PUBLIC_FINISH_TOKEN = "青铜色/白色";
    private static final String SERIES_SLUG = "it-test-series";
    /** 系列译文种子：zh/en 标 reviewed（公开接口经 seriesTranslations 反规范化下发）。 */
    private static final String SERIES_NAME_CN = "IT 测试系列";
    private static final String SERIES_NAME_EN = "IT Test Series";
    /** 系列 ru 译文种成 draft（机翻待校对）：公开产品接口的 seriesTranslations 必须看不到它。 */
    private static final String SERIES_NAME_RU_DRAFT = "IT черновик серии";
    /** 翻译表种子：zh/en 标 reviewed（公开接口应原样返回其 name/description）。 */
    private static final String PRODUCT_NAME_CN = "IT 测试产品";
    private static final String PRODUCT_NAME_EN = "IT Test Product";
    private static final String PRODUCT_DESCRIPTION_CN = "IT 测试产品的对外中文描述";
    private static final String PRODUCT_DESCRIPTION_EN = "IT test product public English description";
    /** ru 种成 draft（机翻待校对）：公开接口必须看不到它。 */
    private static final String PRODUCT_NAME_RU_DRAFT = "IT тестовый продукт";
    private static final String PRODUCT_DESCRIPTION_RU_DRAFT = "IT черновик описания";
    /**
     * 新闻/案例的 zh 标题（迁到翻译表后，标题本身就是译文行的 title）：
     * PUBLISHED 的两条标 reviewed（对外可见），DRAFT 的两条整条不发布（status=DRAFT）。
     */
    private static final String NEWS_PUBLISHED = "IT 已发布新闻";
    private static final String NEWS_DRAFT = "IT 草稿新闻";
    private static final String CASE_PUBLISHED = "IT 已发布案例";
    private static final String CASE_DRAFT = "IT 草稿案例";
    /** 已发布新闻/案例各附一条 ru **草稿**译文：公开读的 reviewed 过滤必须把它滤掉。 */
    private static final String NEWS_PUBLISHED_RU_DRAFT = "IT черновик новости";
    private static final String CASE_PUBLISHED_RU_DRAFT = "IT черновик кейса";

    /**
     * 搜索回归探针（B11）：一个产品，其 ru 译文是**唯一**含 {@link #SEARCH_PROBE_KEYWORD} 的
     * 译文行。用它证明"搜索的**结果集**不受 draft 影响"——关键词只存在于 draft 行时，公开搜索
     * 不得返回该产品；把**同一行**翻成 reviewed 后必须返回。
     *
     * <p>关键词刻意不出现在 companyCode / zh / en 里，确保命中只可能来自那条 ru 行，
     * 从而"翻转 review_status"是两次断言之间唯一的变量（否则用例可能靠别的差异假过）。
     */
    private static final String SEARCH_PROBE_CODE = "IT-SEARCH-DRAFT-001";
    private static final String SEARCH_PROBE_KEYWORD = "ZzDraftOnlySearchToken";
    private static final String SEARCH_PROBE_NAME_CN = "IT 搜索探针产品";
    private static final String SEARCH_PROBE_NAME_EN = "IT search probe product";

    private static final ObjectMapper JSON = new ObjectMapper();

    @Autowired private TestRestTemplate rest;
    @Autowired private ProductRepository productRepository;
    @Autowired private ProductCategoryRepository categoryRepository;
    @Autowired private ProductStyleRepository styleRepository;
    @Autowired private ProductTranslationRepository translationRepository;
    @Autowired private ProductVariantRepository productVariantRepository;
    @Autowired private MaterialRepository materialRepository;
    @Autowired private SurfaceFinishRepository surfaceFinishRepository;
    @Autowired private ProductMaterialRepository productMaterialRepository;
    @Autowired private ProductFinishRepository productFinishRepository;
    @Autowired private PlatformTransactionManager transactionManager;
    @Autowired private SeriesRepository seriesRepository;
    @Autowired private SeriesTranslationRepository seriesTranslationRepository;
    @Autowired private NewsRepository newsRepository;
    @Autowired private NewsTranslationRepository newsTranslationRepository;
    @Autowired private CaseRepository caseRepository;
    @Autowired private CaseTranslationRepository caseTranslationRepository;
    @Autowired private UserRepository userRepository;

    private String adminToken;
    private Long productId;
    private Long searchProbeId;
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
        // 管理端搜索用例需要 ADMIN **真凭证**（/api/products/admin/** 需 ADMIN）：幂等造用户 +
        // 签一个 ver=0 的 ADMIN token（口径与 AuthTestSupport / TranslationEndpointIntegrationTest 一致）。
        createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);
        adminToken = token(ADMIN_EMAIL, "ADMIN", 0L, Duration.ofHours(1));

        Series series = seriesRepository.findAll().stream()
                .filter(s -> SERIES_SLUG.equals(s.getSlug()))
                .findFirst()
                .orElseGet(() -> {
                    Series s = new Series();
                    s.setSlug(SERIES_SLUG);
                    s.setVersion(0L);
                    return seriesRepository.save(s);
                });
        // V9 起系列名称在翻译表里：zh/en 标 reviewed（公开读经 seriesTranslations 反规范化可见），
        // 另加一条 ru 草稿——公开产品接口的 seriesTranslations 必须把它滤掉（与产品译文同口径）。
        ensureSeriesTranslation(series.getId(), "zh", SERIES_NAME_CN, ReviewStatus.REVIEWED);
        ensureSeriesTranslation(series.getId(), "en", SERIES_NAME_EN, ReviewStatus.REVIEWED);
        ensureSeriesTranslation(series.getId(), "ru", SERIES_NAME_RU_DRAFT, ReviewStatus.DRAFT);

        Product seeded = productRepository.findByCompanyCode(PRODUCT_CODE)
                .orElseGet(() -> {
                    Product p = new Product();
                    p.setCompanyCode(PRODUCT_CODE);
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
                    return productRepository.save(p);
                });
        // 上下文会被复用：已存在的行也要补上供应商型号，否则“公开响应不含该值”会在 null 上假绿。
        if (!SHT_ONLY_TOKEN.equals(seeded.getShtModel())) {
            seeded.setShtModel(SHT_ONLY_TOKEN);
            seeded = productRepository.save(seeded);
        }
        productId = seeded.getId();
        ensurePublicVariant(productId);
        ensurePublicTaxonomy(productId);
        ensurePublicRelations(productId);
        // 名称/描述迁到翻译表：zh/en 标 reviewed（对外可见），另加一条 ru 草稿（机翻待校对，对外不可见）。
        ensureTranslation(productId, "zh", PRODUCT_NAME_CN, PRODUCT_DESCRIPTION_CN, ReviewStatus.REVIEWED);
        ensureTranslation(productId, "en", PRODUCT_NAME_EN, PRODUCT_DESCRIPTION_EN, ReviewStatus.REVIEWED);
        ensureTranslation(productId, "ru", PRODUCT_NAME_RU_DRAFT, PRODUCT_DESCRIPTION_RU_DRAFT, ReviewStatus.DRAFT);

        // V10/V11 起新闻/案例的标题正文在翻译表里：zh 标题标 reviewed（公开读可见）。
        newsPublishedId = ensureNews(NEWS_PUBLISHED, "PUBLISHED");
        newsDraftId = ensureNews(NEWS_DRAFT, "DRAFT");
        casePublishedId = ensureCase(CASE_PUBLISHED, "PUBLISHED");
        caseDraftId = ensureCase(CASE_DRAFT, "DRAFT");

        // 已发布的两条各附一条 ru **草稿**译文：公开读的 reviewed 过滤必须把它滤掉，
        // 否则未校对的机翻内容会从公开接口漏给访客（与产品 ru 草稿同一口径）。
        ensureNewsTranslation(newsPublishedId, "ru", NEWS_PUBLISHED_RU_DRAFT, ReviewStatus.DRAFT);
        ensureCaseTranslation(casePublishedId, "ru", CASE_PUBLISHED_RU_DRAFT, ReviewStatus.DRAFT);

        // B11 搜索回归探针：唯一命中词在一条 ru 译文里（默认 draft）。各用例自己再翻转状态。
        searchProbeId = ensureSearchProbe();
    }

    /**
     * 幂等地取到一条新闻的 id：存在就查出来，不存在才新建（连同它的 zh reviewed 译文）。
     *
     * <p>注意**不能**写成"先 noneMatch 判存在、再 save"，然后把 save 的返回值当 id——
     * 同一个 Spring 上下文被复用、`@BeforeEach` 会跑第二次，那时 noneMatch 为 false、
     * 整段跳过，id 字段就留在 null 上，后面所有 `/{id}` 请求都会变成 404 而**看起来像是
     * 接口坏了**。这里每次运行都重新解析 id，才与上下文缓存无关。
     *
     * <p>V10 起标题不再是实体字段，改用"该新闻是否已有 zh 译文标题"来认领同一条记录
     * （与系列用 slug 认领同理）。
     */
    private Long ensureNews(String zhTitle, String status) {
        return newsRepository.findAll().stream()
                .filter(n -> hasNewsTranslation(n.getId(), "zh", zhTitle))
                .findFirst()
                .map(NewsEntity::getId)
                .orElseGet(() -> {
                    NewsEntity saved = newsRepository.save(news(status));
                    ensureNewsTranslation(saved.getId(), "zh", zhTitle, ReviewStatus.REVIEWED);
                    return saved.getId();
                });
    }

    private Long ensureCase(String zhTitle, String status) {
        return caseRepository.findAll().stream()
                .filter(c -> hasCaseTranslation(c.getId(), "zh", zhTitle))
                .findFirst()
                .map(CaseEntity::getId)
                .orElseGet(() -> {
                    CaseEntity saved = caseRepository.save(caseItem(status));
                    ensureCaseTranslation(saved.getId(), "zh", zhTitle, ReviewStatus.REVIEWED);
                    return saved.getId();
                });
    }

    private boolean hasNewsTranslation(Long newsId, String lang, String title) {
        return newsTranslationRepository.findByNewsId(newsId).stream()
                .anyMatch(t -> lang.equals(t.getLang()) && title.equals(t.getTitle()));
    }

    private boolean hasCaseTranslation(Long caseId, String lang, String title) {
        return caseTranslationRepository.findByCaseId(caseId).stream()
                .anyMatch(t -> lang.equals(t.getLang()) && title.equals(t.getTitle()));
    }

    /**
     * 幂等地为产品补一条语言行（存在则跳过）。同一个 Spring 上下文会被复用、{@code @BeforeEach}
     * 会跑第二次，重复插入会撞 {@code uk_product_translations_product_lang} 唯一键。
     */
    private void ensureTranslation(Long pid, String lang, String name, String description, ReviewStatus status) {
        boolean exists = translationRepository.findByProductId(pid).stream()
                .anyMatch(t -> lang.equals(t.getLang()));
        if (exists) {
            return;
        }
        ProductTranslation t = new ProductTranslation();
        t.setProduct(productRepository.getReferenceById(pid));
        t.setLang(lang);
        t.setName(name);
        t.setDescription(description);
        t.setReviewStatus(status);
        translationRepository.save(t);
    }

    /**
     * 幂等地为系列补一条语言行（存在则跳过）。理由同 {@link #ensureTranslation}：
     * 同一个 Spring 上下文被复用、{@code @BeforeEach} 会跑第二次，重复插入会撞
     * {@code uk_series_translations_series_lang} 唯一键。
     */
    private void ensureSeriesTranslation(Long sid, String lang, String name, ReviewStatus status) {
        boolean exists = seriesTranslationRepository.findBySeriesId(sid).stream()
                .anyMatch(t -> lang.equals(t.getLang()));
        if (exists) {
            return;
        }
        SeriesTranslation t = new SeriesTranslation();
        t.setSeries(seriesRepository.getReferenceById(sid));
        t.setLang(lang);
        t.setName(name);
        t.setReviewStatus(status);
        seriesTranslationRepository.save(t);
    }

    /**
     * 幂等地为新闻补一条语言行（存在则跳过）。理由同 {@link #ensureTranslation}：
     * 同一个 Spring 上下文被复用、{@code @BeforeEach} 会跑第二次，重复插入会撞
     * {@code uk_news_translations_news_lang} 唯一键。
     */
    private void ensureNewsTranslation(Long newsId, String lang, String title, ReviewStatus status) {
        boolean exists = newsTranslationRepository.findByNewsId(newsId).stream()
                .anyMatch(t -> lang.equals(t.getLang()));
        if (exists) {
            return;
        }
        NewsTranslation t = new NewsTranslation();
        t.setNews(newsRepository.getReferenceById(newsId));
        t.setLang(lang);
        t.setTitle(title);
        t.setContent("正文");
        t.setReviewStatus(status);
        newsTranslationRepository.save(t);
    }

    /** 幂等地为案例补一条语言行（存在则跳过）。理由同 {@link #ensureNewsTranslation}。 */
    private void ensureCaseTranslation(Long caseId, String lang, String title, ReviewStatus status) {
        boolean exists = caseTranslationRepository.findByCaseId(caseId).stream()
                .anyMatch(t -> lang.equals(t.getLang()));
        if (exists) {
            return;
        }
        CaseTranslation t = new CaseTranslation();
        t.setCaseEntity(caseRepository.getReferenceById(caseId));
        t.setLang(lang);
        t.setTitle(title);
        t.setDescription("描述");
        t.setReviewStatus(status);
        caseTranslationRepository.save(t);
    }

    /**
     * 幂等地建出搜索回归探针产品（id 每次重新解析，理由见 {@link #ensureNews}）。
     *
     * <p>zh/en 名称**不含**关键词（避免非目标命中）；关键词只存在于 ru 行，初始为 draft。
     * 注意这里刻意不给它单独的 series，复用主测试系列即可——搜索不涉及系列名。
     */
    private Long ensureSearchProbe() {
        Long pid = productRepository.findByCompanyCode(SEARCH_PROBE_CODE)
                .map(Product::getId)
                .orElseGet(() -> {
                    Series series = seriesRepository.findAll().stream()
                            .filter(s -> SERIES_SLUG.equals(s.getSlug()))
                            .findFirst()
                            .orElse(null);
                    Product p = new Product();
                    p.setCompanyCode(SEARCH_PROBE_CODE);
                    p.setInstallationMethod("screw");
                    p.setMaterial("steel");
                    p.setSeries(series);
                    p.setSubtype("");
                    p.setStatus("正常");
                    p.setCreator("it-search-probe");
                    p.setVersion(0L);
                    p.setCreatedAt(LocalDateTime.now());
                    p.setUpdatedAt(LocalDateTime.now());
                    return productRepository.save(p).getId();
                });
        ensureTranslation(pid, "zh", SEARCH_PROBE_NAME_CN, "探针中文描述", ReviewStatus.REVIEWED);
        ensureTranslation(pid, "en", SEARCH_PROBE_NAME_EN, "probe en description", ReviewStatus.REVIEWED);
        ensureTranslation(pid, "ru", SEARCH_PROBE_KEYWORD, "探针俄文描述", ReviewStatus.DRAFT);
        return pid;
    }

    /**
     * 把搜索探针那条 ru 译文（唯一含关键词的行）的校对状态设为指定值。
     *
     * <p>每个用例自己设一次，使断言与"上下文复用 / 用例执行顺序"无关——不依赖 {@code @BeforeEach}
     * 里那次初始状态。
     */
    private void setProbeKeywordStatus(ReviewStatus status) {
        ProductTranslation row = translationRepository.findByProductId(searchProbeId).stream()
                .filter(t -> "ru".equals(t.getLang()))
                .findFirst()
                .orElseThrow(() -> new AssertionError("搜索探针的 ru 译文行应存在"));
        row.setReviewStatus(status);
        translationRepository.save(row);
    }

    /**
     * 公开搜索，返回结果集里所有产品的 id。
     *
     * <p>判定用的是结果**集**（哪些产品被返回），不是响应体里的译文——回归的本质是"未校对内容
     * 影响了公开结果集"，响应体早已被 {@code stripUnreviewedTranslations} 剥干净，看正文看不出来。
     */
    private List<Long> searchIds(String keyword) {
        JsonNode content = getJson("/api/products/search?keyword=" + keyword)
                .path("data").path("content");
        List<Long> ids = new ArrayList<>();
        for (JsonNode node : content) {
            ids.add(node.path("id").asLong());
        }
        return ids;
    }

    /**
     * 公开**列表**端点（{@code GET /api/products?search=}）的结果集 id。
     *
     * <p>与 {@link #searchIds} 是**两个不同的公开搜索面**：前者走 {@code /api/products/search}
     * （专用搜索端点），本条走 {@code /api/products} 的 {@code search} 参数（列表端点复用同一编排）。
     * 二者都必须只命中 reviewed——只测其中一个，另一个把 scope 写错（传 ADMIN）就测不出来。
     */
    private List<Long> publicListSearchIds(String keyword) {
        JsonNode content = getJson("/api/products?search=" + keyword + "&size=200")
                .path("data").path("content");
        List<Long> ids = new ArrayList<>();
        for (JsonNode node : content) {
            ids.add(node.path("id").asLong());
        }
        return ids;
    }

    /**
     * 公开多维筛选（带 {@code sizeMin} 才会走 {@code searchByMultiFilters}，而不是关键字专用查询）。
     * 尺寸下限低于种子变体的 120mm，故尺寸条件本身放行，命中与否只取决于关键字支路。
     */
    private List<Long> publicMultiSearchIds(String keyword) {
        JsonNode content = getJson("/api/products?search=" + keyword + "&sizeMin=100&size=200")
                .path("data").path("content");
        List<Long> ids = new ArrayList<>();
        for (JsonNode node : content) {
            ids.add(node.path("id").asLong());
        }
        return ids;
    }

    private List<Long> adminMultiSearchIds(String keyword) {
        JsonNode content = adminJson("/api/products/admin/list?search=" + keyword + "&sizeMin=100&size=200")
                .path("data").path("content");
        List<Long> ids = new ArrayList<>();
        for (JsonNode node : content) {
            ids.add(node.path("id").asLong());
        }
        return ids;
    }

    /**
     * 管理端列表端点（{@code GET /api/products/admin/list?search=}）的结果集 id（需 ADMIN 真凭证）。
     *
     * <p>判定同样看结果**集**（哪些产品被返回），不是响应体译文——管理端本就返回完整字段。
     */
    private List<Long> adminSearchIds(String keyword) {
        HttpEntity<?> entity = new HttpEntity<>(bearer(adminToken));
        ResponseEntity<String> resp = rest.exchange(
                "/api/products/admin/list?search=" + keyword + "&size=200",
                HttpMethod.GET, entity, String.class);
        assertEquals(200, resp.getStatusCode().value(), "管理端搜索应返回 200（凭证/权限正确时）");
        try {
            JsonNode content = JSON.readTree(resp.getBody()).path("data").path("content");
            List<Long> ids = new ArrayList<>();
            for (JsonNode node : content) {
                ids.add(node.path("id").asLong());
            }
            return ids;
        } catch (Exception e) {
            throw new AssertionError("响应不是合法 JSON：" + resp.getBody(), e);
        }
    }

    /** V10 起标题正文在翻译表，实体上只保留非可译字段（category/image/status/...）。 */
    private NewsEntity news(String status) {
        NewsEntity n = new NewsEntity();
        n.setCategory("company");
        n.setStatus(status);
        n.setVersion(0L);
        n.setSortOrder(0);
        n.setCreatedAt(LocalDateTime.now());
        return n;
    }

    /** V11 起标题描述在翻译表，实体上只保留非可译字段（sector/image/status/...）。 */
    private CaseEntity caseItem(String status) {
        CaseEntity c = new CaseEntity();
        c.setSector("office");
        c.setStatus(status);
        c.setVersion(0L);
        c.setSortOrder(0);
        c.setCreatedAt(LocalDateTime.now());
        return c;
    }

    /**
     * 公开变体不得带复核标记和乐观锁版本；规格原文仍在，避免“变体被整段抹掉”假绿。
     */
    private static void assertPublicVariantShape(JsonNode product, String path) {
        JsonNode variants = product.path("variants");
        assertTrue(variants.isArray() && variants.size() > 0,
                path + " 应带回变体，否则复核字段的断言会在空数组上假绿：" + product);
        JsonNode variant = variants.get(0);
        assertFalse(variant.has("needsReview"),
                path + " 的变体不该带 needsReview：" + variant);
        assertFalse(variant.has("version"),
                path + " 的变体不该带 version：" + variant);
        assertEquals(PUBLIC_VARIANT_SIZE, variant.path("sizeText").asText(),
                path + " 的对外规格必须保留：" + variant);
    }

    /**
     * 公开产品里的类目/风格仍在，但乐观锁 version 必须消失。
     * 先确认节点和 code 在，避免 category/style 为 null 时 {@code has("version")} 假绿。
     */
    private static void assertPublicTaxonomyVersionsHidden(JsonNode product, String path) {
        JsonNode category = product.path("category");
        JsonNode style = product.path("style");
        assertTrue(category.isObject() && PUBLIC_CATEGORY_CODE.equals(category.path("code").asText()),
                path + " 应带回类目 " + PUBLIC_CATEGORY_CODE + "，否则 version 断言会假绿：" + product);
        assertTrue(style.isObject() && PUBLIC_STYLE_CODE.equals(style.path("code").asText()),
                path + " 应带回风格 " + PUBLIC_STYLE_CODE + "，否则 version 断言会假绿：" + product);
        assertFalse(category.has("version"),
                path + " 的类目不该带 version：" + category);
        assertFalse(style.has("version"),
                path + " 的风格不该带 version：" + style);
    }

    /**
     * 公开产品里的材质/表面处理仍在，但导入原词 sourceToken 必须消失。
     * 先确认 code 在，避免空数组上 {@code has("sourceToken")} 假绿。
     */
    private static void assertPublicSourceTokensHidden(JsonNode product, String path) {
        JsonNode material = findByCode(product.path("materials"), PUBLIC_MATERIAL_CODE);
        JsonNode finish = findByCode(product.path("finishes"), PUBLIC_FINISH_CODE);
        assertNotNull(material,
                path + " 应带回材质 " + PUBLIC_MATERIAL_CODE + "，否则 sourceToken 断言会假绿：" + product);
        assertNotNull(finish,
                path + " 应带回表面处理 " + PUBLIC_FINISH_CODE + "，否则 sourceToken 断言会假绿：" + product);
        assertFalse(material.has("sourceToken"),
                path + " 的材质不该带 sourceToken：" + material);
        assertFalse(finish.has("sourceToken"),
                path + " 的表面处理不该带 sourceToken：" + finish);
    }

    private static JsonNode findByCode(JsonNode array, String code) {
        if (array == null || !array.isArray()) {
            return null;
        }
        for (JsonNode node : array) {
            if (code.equals(node.path("code").asText())) {
                return node;
            }
        }
        return null;
    }

    private JsonNode findSeeded(JsonNode body) {
        JsonNode data = body.path("data");
        if (data.has("content")) {
            for (JsonNode node : data.path("content")) {
                if (PRODUCT_CODE.equals(node.path("companyCode").asText())) {
                    return node;
                }
            }
            throw new AssertionError("结果里应能看到 " + PRODUCT_CODE + "，实际：" + data);
        }
        return data;
    }

    private JsonNode adminJson(String path) {
        HttpEntity<?> entity = new HttpEntity<>(bearer(adminToken));
        ResponseEntity<String> resp = rest.exchange(path, HttpMethod.GET, entity, String.class);
        assertEquals(200, resp.getStatusCode().value(), "GET " + path + " 应返回 200");
        try {
            return JSON.readTree(resp.getBody());
        } catch (Exception e) {
            throw new AssertionError("响应不是合法 JSON：" + resp.getBody(), e);
        }
    }

    private void ensurePublicVariant(Long pid) {
        ProductVariant variant = productVariantRepository.findByProductIdOrderBySortOrderAsc(pid).stream()
                .filter(v -> PUBLIC_VARIANT_SIZE.equals(v.getSizeText()))
                .findFirst()
                .orElseGet(() -> {
                    ProductVariant created = new ProductVariant();
                    created.setProduct(productRepository.getReferenceById(pid));
                    created.setSizeText(PUBLIC_VARIANT_SIZE);
                    created.setSortOrder(0);
                    created.setVersion(0L);
                    created.setCreatedAt(LocalDateTime.now());
                    return created;
                });
        variant.setLengthMm(new BigDecimal("120"));
        variant.setIsDefault(true);
        variant.setNeedsReview(true);
        productVariantRepository.save(variant);
    }

    /**
     * 给种子产品挂上类目和风格。读关联必须包在事务里，否则懒加载会在会话关闭后失败。
     * 上下文复用时产品已存在，所以不能只在首次插入时赋值。
     */
    private void ensurePublicTaxonomy(Long pid) {
        Long categoryId = categoryRepository.findByCode(PUBLIC_CATEGORY_CODE)
                .map(ProductCategory::getId)
                .orElseGet(() -> {
                    ProductCategory category = new ProductCategory();
                    category.setCode(PUBLIC_CATEGORY_CODE);
                    category.setSortOrder(0);
                    category.setVersion(0L);
                    return categoryRepository.save(category).getId();
                });
        Long styleId = styleRepository.findByCode(PUBLIC_STYLE_CODE)
                .map(ProductStyle::getId)
                .orElseGet(() -> {
                    ProductStyle style = new ProductStyle();
                    style.setCode(PUBLIC_STYLE_CODE);
                    style.setSortOrder(0);
                    style.setVersion(0L);
                    return styleRepository.save(style).getId();
                });
        new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            Product product = productRepository.findById(pid).orElseThrow();
            if (product.getCategory() == null || !categoryId.equals(product.getCategory().getId())) {
                product.setCategory(categoryRepository.getReferenceById(categoryId));
            }
            if (product.getStyle() == null || !styleId.equals(product.getStyle().getId())) {
                product.setStyle(styleRepository.getReferenceById(styleId));
            }
        });
    }

    /**
     * 给种子产品挂上带导入原词的材质和表面处理。上下文复用时关联已存在，
     * 所以每次都把 sourceToken 写回去，避免 null 上假绿。
     */
    private void ensurePublicRelations(Long pid) {
        Long materialId = materialRepository.findByCode(PUBLIC_MATERIAL_CODE)
                .map(Material::getId)
                .orElseGet(() -> {
                    Material material = new Material();
                    material.setCode(PUBLIC_MATERIAL_CODE);
                    material.setName("IT 公开材质");
                    material.setVersion(0L);
                    return materialRepository.save(material).getId();
                });
        Long finishId = surfaceFinishRepository.findByCode(PUBLIC_FINISH_CODE)
                .map(SurfaceFinish::getId)
                .orElseGet(() -> {
                    SurfaceFinish finish = new SurfaceFinish();
                    finish.setCode(PUBLIC_FINISH_CODE);
                    finish.setSortOrder(0);
                    finish.setVersion(0L);
                    return surfaceFinishRepository.save(finish).getId();
                });
        ProductMaterial materialLink = productMaterialRepository.findByProductIdOrderBySortOrderAsc(pid).stream()
                .filter(row -> row.getMaterial() != null && materialId.equals(row.getMaterial().getId()))
                .findFirst()
                .orElseGet(() -> {
                    ProductMaterial created = new ProductMaterial();
                    created.setProduct(productRepository.getReferenceById(pid));
                    created.setMaterial(materialRepository.getReferenceById(materialId));
                    created.setSortOrder(0);
                    return created;
                });
        materialLink.setSourceToken(PUBLIC_MATERIAL_TOKEN);
        productMaterialRepository.save(materialLink);

        ProductFinish finishLink = productFinishRepository.findByProductIdOrderBySortOrderAsc(pid).stream()
                .filter(row -> row.getFinish() != null && finishId.equals(row.getFinish().getId()))
                .findFirst()
                .orElseGet(() -> {
                    ProductFinish created = new ProductFinish();
                    created.setProduct(productRepository.getReferenceById(pid));
                    created.setFinish(surfaceFinishRepository.getReferenceById(finishId));
                    created.setSortOrder(0);
                    return created;
                });
        finishLink.setSourceToken(PUBLIC_FINISH_TOKEN);
        productFinishRepository.save(finishLink);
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
        for (String internal : new String[]{"status", "creator", "remark", "version", "shtModel"}) {
            assertFalse(seeded.has(internal),
                    "公开产品响应不该带内部字段 `" + internal + "`，实际响应：" + seeded);
        }
        assertPublicVariantShape(seeded, "/api/products");
        assertPublicTaxonomyVersionsHidden(seeded, "/api/products");
        assertPublicSourceTokensHidden(seeded, "/api/products");
        // 反证：对外字段确实在（否则"什么都不返回"也能通过上面那条）。
        assertTrue(seeded.has("companyCode") && seeded.has("seriesSlug"),
                "对外字段（companyCode / seriesSlug）必须保留：" + seeded);
    }

    @Test
    @DisplayName("公开产品详情：存在 → 200 且脱敏；不存在 → 404（不是 200 软 404）")
    void publicProductDetailStatusCodes() {
        JsonNode ok = getJson("/api/products/" + productId);
        assertFalse(ok.path("data").has("status"), "详情接口同样必须脱敏：" + ok.path("data"));
        assertFalse(ok.path("data").has("shtModel"), "详情接口不得带回供应商型号：" + ok.path("data"));
        assertPublicVariantShape(ok.path("data"), "/api/products/{id}");
        assertPublicTaxonomyVersionsHidden(ok.path("data"), "/api/products/{id}");
        assertPublicSourceTokensHidden(ok.path("data"), "/api/products/{id}");

        ResponseEntity<String> missing = rest.getForEntity("/api/products/99999999", String.class);
        assertEquals(404, missing.getStatusCode().value(),
                "不存在的产品必须 404。返回 200 会让前端拿到空壳页面，"
                        + "而且爬虫会把软 404 当成可索引页面。");
    }

    @Test
    @DisplayName("公开按编码 / 搜索命中：不含供应商型号与变体复核字段；管理端详情仍返回")
    void publicCodeAndSearchOmitSupplierModelWhileAdminKeepsIt() {
        for (String path : new String[]{
                "/api/products/code/" + PRODUCT_CODE,
                "/api/products/search?keyword=" + PRODUCT_CODE}) {
            JsonNode product = findSeeded(getJson(path));
            assertFalse(product.has("shtModel"), path + " 不得带回供应商型号：" + product);
            assertPublicVariantShape(product, path);
            assertPublicTaxonomyVersionsHidden(product, path);
            assertPublicSourceTokensHidden(product, path);
        }

        JsonNode admin = adminJson("/api/products/admin/" + productId).path("data");
        assertEquals(SHT_ONLY_TOKEN, admin.path("shtModel").asText(),
                "管理端详情必须仍能看到供应商型号：" + admin);
        JsonNode variant = admin.path("variants").get(0);
        assertNotNull(variant, "管理端详情应带变体：" + admin);
        assertTrue(variant.path("needsReview").asBoolean(),
                "管理端变体必须仍返回 needsReview：" + variant);
        assertTrue(variant.has("version"), "管理端变体必须仍返回 version：" + variant);
        assertTrue(admin.path("category").path("version").isNumber(),
                "管理端详情的类目必须仍返回 version：" + admin.path("category"));
        assertTrue(admin.path("style").path("version").isNumber(),
                "管理端详情的风格必须仍返回 version：" + admin.path("style"));
        JsonNode adminMaterial = findByCode(admin.path("materials"), PUBLIC_MATERIAL_CODE);
        JsonNode adminFinish = findByCode(admin.path("finishes"), PUBLIC_FINISH_CODE);
        assertNotNull(adminMaterial, "管理端详情应带回材质：" + admin.path("materials"));
        assertNotNull(adminFinish, "管理端详情应带回表面处理：" + admin.path("finishes"));
        assertEquals(PUBLIC_MATERIAL_TOKEN, adminMaterial.path("sourceToken").asText(),
                "管理端详情的材质必须仍返回 sourceToken：" + adminMaterial);
        assertEquals(PUBLIC_FINISH_TOKEN, adminFinish.path("sourceToken").asText(),
                "管理端详情的表面处理必须仍返回 sourceToken：" + adminFinish);
    }

    @Test
    @DisplayName("公开关键字搜索不按供应商型号命中；管理端关键字与多维筛选仍可按它搜到")
    void publicSearchDoesNotMatchSupplierModel() {
        assertFalse(searchIds(SHT_ONLY_TOKEN).contains(productId),
                "GET /api/products/search 不得按 shtModel 命中");
        assertFalse(publicListSearchIds(SHT_ONLY_TOKEN).contains(productId),
                "GET /api/products?search= 不得按 shtModel 命中");
        assertFalse(publicMultiSearchIds(SHT_ONLY_TOKEN).contains(productId),
                "公开多维筛选不得按 shtModel 命中");

        assertTrue(adminSearchIds(SHT_ONLY_TOKEN).contains(productId),
                "管理端列表搜索必须仍能按供应商型号命中");
        assertTrue(adminMultiSearchIds(SHT_ONLY_TOKEN).contains(productId),
                "管理端多维筛选必须仍能按供应商型号命中");

        // 反证：同一产品按公司编码 + 尺寸仍能被公开多维筛选命中，否则上面的“搜不到”可能是筛选整个坏了。
        assertTrue(publicMultiSearchIds(PRODUCT_CODE).contains(productId),
                "公开多维筛选按公司编码仍应命中该产品");
    }

    @Test
    @DisplayName("公开产品详情：translations 里只返回 reviewed 的翻译，name/description 原样可见")
    void publicProductDetailExposesReviewedTranslations() {
        JsonNode data = getJson("/api/products/" + productId).path("data");

        JsonNode translations = data.path("translations");
        assertTrue(translations.isObject(), "公开响应应含 translations 对象：" + data);
        assertTrue(translations.has("en"), "公开响应应含 translations.en：" + data);

        JsonNode en = translations.path("en");
        assertEquals(PRODUCT_NAME_EN, en.path("name").asText());
        assertEquals(PRODUCT_DESCRIPTION_EN, en.path("description").asText());
        assertEquals("reviewed", en.path("reviewStatus").asText());

        // zh 同样可见（回退链的最后一跳）。
        assertEquals(PRODUCT_NAME_CN, translations.path("zh").path("name").asText());
        assertEquals("reviewed", translations.path("zh").path("reviewStatus").asText());
    }

    @Test
    @DisplayName("公开产品详情：draft（机翻待校对）翻译对前台不可见——stripUnreviewedTranslations 生效")
    void publicProductDetailHidesDraftTranslations() {
        JsonNode translations = getJson("/api/products/" + productId).path("data").path("translations");

        // 种下的 ru 是 draft：公开读必须把它滤掉，前端据此走回退链，而不是展示未校对内容。
        assertFalse(translations.has("ru"),
                "draft 翻译不得出现在公开接口，实际：" + translations);
        // 反证：同一响应里 reviewed 的 en 仍在（否则"什么都不返回"也能通过上面那条）。
        assertTrue(translations.has("en"), "reviewed 的 en 必须仍在：" + translations);
    }

    @Test
    @DisplayName("公开产品详情：系列译文 seriesTranslations 反规范化下发，且 slug 作为语言无关键可见")
    void publicProductDetailExposesSeriesTranslations() {
        JsonNode data = getJson("/api/products/" + productId).path("data");

        // V9 起系列名不再是 products 响应的扁平字段，而是 seriesTranslations[lang] 值对象——
        // 详情页据此渲染系列名，无需再发一次 GET /api/series。
        JsonNode seriesTranslations = data.path("seriesTranslations");
        assertTrue(seriesTranslations.isObject(), "公开响应应含 seriesTranslations 对象：" + data);
        assertEquals(SERIES_NAME_CN, seriesTranslations.path("zh").path("name").asText());
        assertEquals(SERIES_NAME_EN, seriesTranslations.path("en").path("name").asText());
        assertEquals("reviewed", seriesTranslations.path("en").path("reviewStatus").asText());

        // draft 的系列 ru 译文对公开读不可见（stripUnreviewedSeriesTranslations 生效）——
        // 否则"未校对的机翻系列名"会从反规范化这条侧路泄漏到前台。
        assertFalse(seriesTranslations.has("ru"),
                "draft 系列译文不得出现在公开产品接口的 seriesTranslations，实际：" + seriesTranslations);

        // seriesSlug 仍随产品下发：前台按 slug（而非本地化名称）过滤系列，使 10 种语言共用一个 URL。
        assertEquals(SERIES_SLUG, data.path("seriesSlug").asText());
    }

    // ==================== 公开搜索 × draft（B11 回归）====================

    @Test
    @DisplayName("公开搜索：唯一命中词只在 draft 译文里 → 结果集**不得**包含该产品（B11 回归）")
    void searchIgnoresDraftOnlyTranslation() {
        setProbeKeywordStatus(ReviewStatus.DRAFT);

        List<Long> ids = searchIds(SEARCH_PROBE_KEYWORD);

        assertFalse(ids.contains(searchProbeId),
                "关键词只存在于 draft 译文时，公开搜索不得把该产品带进结果集——否则访客能用"
                        + "只存在于草稿里的词搜出商品，把 draft 当成'存在性探针'。实际返回 ids=" + ids);
    }

    @Test
    @DisplayName("公开搜索：同一关键词翻成 reviewed 后 → 结果集**必须**包含该产品（对照，证明条件真生效）")
    void searchHitsReviewedTranslation() {
        setProbeKeywordStatus(ReviewStatus.REVIEWED);

        List<Long> ids = searchIds(SEARCH_PROBE_KEYWORD);

        assertTrue(ids.contains(searchProbeId),
                "同一关键词翻成 reviewed 后，公开搜索必须能搜到该产品——否则条件把正常命中一起干掉了。"
                        + "实际返回 ids=" + ids);
    }

    @Test
    @DisplayName("公开**列表**（GET /api/products?search=）：唯一命中词只在 draft 译文里 → 结果集**不得**包含该产品")
    void publicListSearchIgnoresDraftOnlyTranslation() {
        // 第二个公开搜索面：/api/products 的 search 参数（与 /api/products/search 共用同一编排）。
        // 它同样必须传 ProductSearchScope.PUBLIC，否则 draft 从这里漏成公开结果集的存在性探针。
        setProbeKeywordStatus(ReviewStatus.DRAFT);

        List<Long> ids = publicListSearchIds(SEARCH_PROBE_KEYWORD);

        assertFalse(ids.contains(searchProbeId),
                "公开列表 ?search= 命中了 draft 译文 → draft 变成公开结果集的存在性探针（B11 回归）。"
                        + " 公开端点 getAllProducts 必须传 ProductSearchScope.PUBLIC。实际返回 ids=" + ids);
    }

    @Test
    @DisplayName("管理端搜索：唯一命中词只在 draft 译文里 → 结果集**必须**包含该产品（运营复核流程：机翻 draft → 后台搜到 → 校对）")
    void adminSearchHitsDraftOnlyTranslation() {
        // 关键词只存在于探针的 ru 行，且该行为 draft：公开搜索搜不到（见上面两条公开用例），
        // 但管理端**必须**搜得到，否则运营用 draft 译名找不到刚生成的产品，复核流程被自己堵死。
        setProbeKeywordStatus(ReviewStatus.DRAFT);

        assertTrue(adminSearchIds(SEARCH_PROBE_KEYWORD).contains(searchProbeId),
                "管理端搜索未命中 draft 译文 → /admin/list 仍走了公开查询（searchByKeyword），"
                        + " 运营搜不到刚机翻出来的草稿。");

        // 防空转：换一个绝不存在的关键词，管理端结果集里不得出现探针产品——否则上面的"命中"
        // 可能只是 search 参数被忽略、返回了全量列表（用例假绿）。
        assertFalse(adminSearchIds("ZzNoSuchKeywordTokenXyz").contains(searchProbeId),
                "不存在的关键词仍命中探针产品 → 管理端搜索根本没按关键词过滤（用例假绿）。");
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

    @Test
    @DisplayName("公开新闻详情：draft（机翻待校对）译文对前台不可见——stripUnreviewedTranslations 生效")
    void publicNewsDetailHidesDraftTranslations() {
        JsonNode translations = getJson("/api/public/news/" + newsPublishedId).path("data").path("translations");

        assertTrue(translations.isObject(), "公开新闻响应应含 translations 对象：" + translations);
        assertEquals(NEWS_PUBLISHED, translations.path("zh").path("title").asText());
        assertEquals("reviewed", translations.path("zh").path("reviewStatus").asText());

        // 种下的 ru 是 draft：公开读必须把它滤掉，否则未校对的机翻新闻会直接展示给访客。
        assertFalse(translations.has("ru"),
                "draft 译文不得出现在公开新闻接口，实际：" + translations);
        // 反证：同一响应里 reviewed 的 zh 仍在。
        assertTrue(translations.has("zh"), "reviewed 的 zh 必须仍在：" + translations);
    }

    @Test
    @DisplayName("公开案例详情：draft（机翻待校对）译文对前台不可见——stripUnreviewedTranslations 生效")
    void publicCaseDetailHidesDraftTranslations() {
        JsonNode translations = getJson("/api/public/cases/" + casePublishedId).path("data").path("translations");

        assertTrue(translations.isObject(), "公开案例响应应含 translations 对象：" + translations);
        assertEquals(CASE_PUBLISHED, translations.path("zh").path("title").asText());
        assertEquals("reviewed", translations.path("zh").path("reviewStatus").asText());

        assertFalse(translations.has("ru"),
                "draft 译文不得出现在公开案例接口，实际：" + translations);
        assertTrue(translations.has("zh"), "reviewed 的 zh 必须仍在：" + translations);
    }

    // ==================== OP-09：公开单条接口 ====================

    @Test
    @DisplayName("公开新闻/案例：详情与列表不含 status、version；管理端详情仍返回")
    void publicNewsAndCasesOmitStatusAndVersionWhileAdminKeepsThem() {
        assertOmitsStatusAndVersion(getJson("/api/public/news/" + newsPublishedId).path("data"), "公开新闻详情");
        assertOmitsStatusAndVersion(getJson("/api/public/cases/" + casePublishedId).path("data"), "公开案例详情");

        JsonNode newsFromList = null;
        for (JsonNode node : getJson("/api/public/news").path("data").path("content")) {
            if (node.path("id").asLong() == newsPublishedId) newsFromList = node;
        }
        assertNotNull(newsFromList, "公开新闻列表里应能按 id 找到种下的那条");
        assertOmitsStatusAndVersion(newsFromList, "公开新闻列表");

        JsonNode caseFromList = null;
        for (JsonNode node : getJson("/api/public/cases").path("data").path("content")) {
            if (node.path("id").asLong() == casePublishedId) caseFromList = node;
        }
        assertNotNull(caseFromList, "公开案例列表里应能按 id 找到种下的那条");
        assertOmitsStatusAndVersion(caseFromList, "公开案例列表");

        // 反证：对外字段仍在，否则"整段被抹掉"也能通过上面的断言。
        JsonNode newsDetail = getJson("/api/public/news/" + newsPublishedId).path("data");
        assertTrue(newsDetail.has("category") && newsDetail.has("translations"),
                "公开新闻详情必须保留对外字段：" + newsDetail);
        JsonNode caseDetail = getJson("/api/public/cases/" + casePublishedId).path("data");
        assertTrue(caseDetail.has("sector") && caseDetail.has("translations"),
                "公开案例详情必须保留对外字段：" + caseDetail);

        JsonNode adminNews = adminJson("/api/admin/news/" + newsPublishedId).path("data");
        assertEquals("PUBLISHED", adminNews.path("status").asText(),
                "管理端新闻详情必须仍返回 status：" + adminNews);
        assertTrue(adminNews.has("version") && adminNews.path("version").isNumber(),
                "管理端新闻详情必须仍返回 version：" + adminNews);

        JsonNode adminCase = adminJson("/api/admin/cases/" + casePublishedId).path("data");
        assertEquals("PUBLISHED", adminCase.path("status").asText(),
                "管理端案例详情必须仍返回 status：" + adminCase);
        assertTrue(adminCase.has("version") && adminCase.path("version").isNumber(),
                "管理端案例详情必须仍返回 version：" + adminCase);
    }

    /** 公开读必须隐藏发布状态和乐观锁版本：置 null + NON_NULL → 键直接不出现。 */
    private static void assertOmitsStatusAndVersion(JsonNode node, String where) {
        for (String internal : new String[]{"status", "version"}) {
            assertFalse(node.has(internal),
                    where + " 不该带 `" + internal + "`，实际响应：" + node);
        }
    }

    @Test
    @DisplayName("公开新闻单条：已发布 → 200，且字段集合与列表里的同一条**完全一致**")
    void publicNewsDetailMatchesListShape() {
        JsonNode detail = getJson("/api/public/news/" + newsPublishedId).path("data");
        // V10 起标题在 translations.zh.title 里（不再是扁平字段）。
        assertEquals(NEWS_PUBLISHED, detail.path("translations").path("zh").path("title").asText());
        assertEquals(newsPublishedId.longValue(), detail.path("id").asLong());

        // 从列表里捞出同一条做对照。防空转：捞不到就说明种数据/接口有问题，必须红。
        // ⚠️ B13 起公开列表返回的是 Spring `Page`，条目在 `data.content` 里（不再是裸数组）——
        // 这行在形态变更时**当场变红**，正是本仓要的"loud"。
        JsonNode fromList = null;
        for (JsonNode node : getJson("/api/public/news").path("data").path("content")) {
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

        // V11 起标题在 translations.zh.title 里（不再是扁平字段）。
        assertEquals(CASE_PUBLISHED, data.path("translations").path("zh").path("title").asText());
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
