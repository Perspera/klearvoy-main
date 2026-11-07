package com.klearvoy.config;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.klearvoy.common.QueryGuard;
import com.klearvoy.common.ReviewStatus;
import com.klearvoy.entity.Product;
import com.klearvoy.entity.Material;
import com.klearvoy.entity.ProductMaterial;
import com.klearvoy.entity.ProductTranslation;
import com.klearvoy.entity.Series;
import com.klearvoy.repository.MaterialRepository;
import com.klearvoy.repository.ProductMaterialRepository;
import com.klearvoy.repository.ProductRepository;
import com.klearvoy.repository.ProductTranslationRepository;
import com.klearvoy.repository.SeriesRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * 分页稳定性的**端到端守卫**：{@code createdAt} 全并列时，按小页翻页必须"不重不漏"。
 *
 * <p><b>为什么必须打真实容器（不是 MockMvc）</b>：本批的分页回归是三层叠加的——
 * 控制器构造排序（编排）+ 仓储 JPQL（{@code findAll(pageable)}）+ 数据库对并列记录的排序。
 * MockMvc 只验控制器一层，验不到"排序键落到 SQL 后并列部分如何排"，也就抓不住页边界漂移。
 * 只有走完整 HTTP 链路才同时覆盖三层。
 *
 * <p><b>为什么数据要刻意"全并列"</b>：缺陷的触发条件是 {@code createdAt} 有并列且排序无兜底键——
 * 并列部分的相对顺序由执行计划决定，{@code size} 一变就漂。本类把 7 条产品的 {@code createdAt}
 * 设成**同一个固定值**，把"随机并列"变成"必然并列"，从而稳定复现。
 *
 * <p><b>数据隔离</b>：用专属材质码 {@code it-paging-steel}，靠 {@code ?category=} 把结果集
 * 限定成自己种下的行——共享 H2 库里还有别的测试类的数据。
 *
 * <p><b>属性逐字照抄 {@link ProductQueryCombinationIntegrationTest}</b>（含库名
 * {@code jdbc:h2:mem:klearvoy_cors}）：属性集逐字相同才会复用同一个 Spring 上下文，省一遍启动时间。
 * 幂等 helper 按 {@code companyCode} 认领，因为上下文会被复用、{@code @BeforeEach} 会跑第二次。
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
class ProductPaginationStabilityIntegrationTest {

    /** 专属材质码：让 {@code ?category=} 的结果集只含本类种下的产品。 */
    private static final String MATERIAL = "it-paging-steel";
    /** 专属系列 slug。 */
    private static final String SERIES_SLUG = "it-paging-series";
    /** 7 条产品共用同一个 createdAt——复现"并列"缺陷的关键。 */
    private static final LocalDateTime TIED_CREATED_AT = LocalDateTime.of(2026, 1, 1, 0, 0, 0);
    private static final int PRODUCT_COUNT = 7;
    private static final int PAGE_SIZE = 3;

    private static final ObjectMapper JSON = new ObjectMapper();

    @Autowired private TestRestTemplate rest;
    @Autowired private ProductRepository productRepository;
    @Autowired private ProductTranslationRepository translationRepository;
    @Autowired private SeriesRepository seriesRepository;
    // V22：材质筛选改走 product_materials，测试数据必须建关联行
    @Autowired private MaterialRepository materialRepository;
    @Autowired private ProductMaterialRepository productMaterialRepository;

    /** 本类种下的 7 条产品 id（每次 @BeforeEach 重新认领）。 */
    private final List<Long> seededIds = new ArrayList<>();

    /** 本类专属系列。系列页走 {@code ?seriesId=}，不能和材质筛选共用结果集。 */
    private long seriesId;

    @BeforeEach
    void seed() {
        seriesId = ensureSeries(SERIES_SLUG);
        seededIds.clear();
        for (int i = 1; i <= PRODUCT_COUNT; i++) {
            seededIds.add(ensureProduct(String.format("IT-PG-%02d", i), seriesId));
        }
    }

    /** 幂等地取到/建出系列（按 slug 认领）。 */
    private Long ensureSeries(String slug) {
        return seriesRepository.findBySlug(slug)
                .map(Series::getId)
                .orElseGet(() -> {
                    Series series = new Series();
                    series.setSlug(slug);
                    series.setVersion(0L);
                    return seriesRepository.save(series).getId();
                });
    }

    /** 幂等地取到/建出产品，并把 createdAt 固定成 {@link #TIED_CREATED_AT}。 */
    private Long ensureProduct(String code, Long seriesId) {
        Product product = productRepository.findByCompanyCode(code).orElseGet(() -> {
            Product p = new Product();
            p.setCompanyCode(code);
            p.setInstallationMethod("screw");
            p.setMaterial(MATERIAL);
            p.setSeries(seriesRepository.getReferenceById(seriesId));
            p.setSubtype("");
            p.setStatus("正常");
            p.setCreator("it-paging");
            p.setVersion(0L);
            p.setCreatedAt(TIED_CREATED_AT);
            p.setUpdatedAt(TIED_CREATED_AT);
            Product saved = productRepository.save(p);
            // V22：材质筛选走 product_materials，必须建关联行（只设 products.material 已不够）
            linkMaterial(saved);
            return saved;
        });

        // @PrePersist 的 onCreate() 会把 createdAt 覆盖成 now()——必须再写回固定值，
        // 让本类 7 条 createdAt **完全相同**（复现并列缺陷的关键）。二次 save 走 @PreUpdate，
        // 只动 updatedAt，不改 createdAt；已是固定值时跳过，保证 @BeforeEach 重跑幂等。
        if (!TIED_CREATED_AT.equals(product.getCreatedAt())) {
            product.setCreatedAt(TIED_CREATED_AT);
            product = productRepository.save(product);
        }

        ensureTranslation(product.getId(), "zh", code + " 中文名");
        ensureTranslation(product.getId(), "en", code + " en name");
        return product.getId();
    }

    /** 建材质关联行（V22 起材质筛选唯一事实源；只设 products.material 已不够）。 */
    private void linkMaterial(Product product) {
        if (!productMaterialRepository.findByProductIdOrderBySortOrderAsc(product.getId()).isEmpty()) {
            return; // 幂等
        }
        Material material = materialRepository.findByCode(MATERIAL)
                .orElseGet(() -> {
                    Material created = new Material();
                    created.setCode(MATERIAL);
                    created.setName(MATERIAL);
                    return materialRepository.save(created);
                });
        ProductMaterial row = new ProductMaterial();
        row.setProduct(product);
        row.setMaterial(material);
        row.setSortOrder(0);
        productMaterialRepository.save(row);
    }

    /** 幂等地补一条 reviewed 产品译文（存在则跳过）——上下文复用、@BeforeEach 会跑第二次。 */
    private void ensureTranslation(Long pid, String lang, String name) {
        boolean exists = translationRepository.findByProductId(pid).stream()
                .anyMatch(t -> lang.equals(t.getLang()));
        if (exists) {
            return;
        }
        ProductTranslation translation = new ProductTranslation();
        translation.setProduct(productRepository.getReferenceById(pid));
        translation.setLang(lang);
        translation.setName(name);
        translation.setDescription(name + " description");
        translation.setReviewStatus(ReviewStatus.REVIEWED);
        translationRepository.save(translation);
    }

    /** 公开列表按专属材质码翻页，返回 {@code data} 节点（含 content / totalElements）。 */
    private JsonNode queryPage(int page, int size) {
        return getData("/api/products?category=" + MATERIAL + "&page=" + page + "&size=" + size
                + "&sortBy=createdAt&sortDir=desc");
    }

    /** 系列页走的那条：{@code GET /api/products?seriesId=}。 */
    private JsonNode querySeriesPage(int page, int size) {
        return getData("/api/products?seriesId=" + seriesId + "&page=" + page + "&size=" + size
                + "&sortBy=createdAt&sortDir=desc");
    }

    private JsonNode getData(String url) {
        ResponseEntity<String> resp = rest.getForEntity(url, String.class);
        assertEquals(200, resp.getStatusCode().value(), "GET " + url + " 应返回 200，body=" + resp.getBody());
        try {
            return JSON.readTree(resp.getBody()).path("data");
        } catch (Exception e) {
            throw new AssertionError("响应不是合法 JSON：" + resp.getBody(), e);
        }
    }

    private static List<Long> idsOf(JsonNode data) {
        List<Long> ids = new ArrayList<>();
        for (JsonNode node : data.path("content")) {
            ids.add(node.path("id").asLong());
        }
        return ids;
    }

    @Test
    @DisplayName("createdAt 全并列 + size=3 翻 3 页：并集恰 7 条、无重复、顺序为 id 降序")
    void pagingIsStableWhenAllCreatedAtTie() {
        JsonNode page0 = queryPage(0, PAGE_SIZE);
        JsonNode page1 = queryPage(1, PAGE_SIZE);
        JsonNode page2 = queryPage(2, PAGE_SIZE);

        assertEquals(PRODUCT_COUNT, page0.path("totalElements").asLong(),
                "本类专属材质码下应恰有 " + PRODUCT_COUNT + " 条（其余数据已被材质码隔离）");

        List<Long> ids0 = idsOf(page0);
        List<Long> ids1 = idsOf(page1);
        List<Long> ids2 = idsOf(page2);

        assertEquals(PAGE_SIZE, ids0.size(), "第 1 页应满 " + PAGE_SIZE + " 条，实际 " + ids0);
        assertEquals(PAGE_SIZE, ids1.size(), "第 2 页应满 " + PAGE_SIZE + " 条，实际 " + ids1);
        assertEquals(PRODUCT_COUNT - 2 * PAGE_SIZE, ids2.size(),
                "末页应恰为 1 条，实际 " + ids2);

        // 用户可见症状的直接断言：翻页并集必须恰好覆盖全部 7 条且无重复。
        List<Long> union = new ArrayList<>();
        union.addAll(ids0);
        union.addAll(ids1);
        union.addAll(ids2);
        Set<Long> distinct = new HashSet<>(union);
        assertEquals(PRODUCT_COUNT, distinct.size(),
                "翻页并集应恰为 " + PRODUCT_COUNT + " 条且无重复——出现重复/缺行即页边界漂移，实际 " + union);
        assertEquals(union.size(), distinct.size(),
                "不得有重复 id（同一条被两页都返回即页边界漂移），实际 " + union);

        // 并列时兜底键 id 生效的直接证据：全并列 → 顺序只能是 id 降序。
        List<Long> expected = new ArrayList<>(seededIds);
        expected.sort(Comparator.reverseOrder());
        assertEquals(expected, union,
                "并列 createdAt 下顺序必须为 id 降序——这是兜底键 id 生效的直接证据，实际 " + union);
    }

    @Test
    @DisplayName("系列页 ?seriesId=：size=3 翻 3 页，总数是 7，并集不重不漏")
    void seriesPagingReportsTotalAndDoesNotDropRows() {
        JsonNode page0 = querySeriesPage(0, PAGE_SIZE);
        JsonNode page1 = querySeriesPage(1, PAGE_SIZE);
        JsonNode page2 = querySeriesPage(2, PAGE_SIZE);

        assertEquals(PRODUCT_COUNT, page0.path("totalElements").asLong());
        assertEquals(3, page0.path("totalPages").asInt(), "7 条、每页 3 条，应是 3 页");
        assertEquals(0, page0.path("number").asInt());
        assertEquals(PAGE_SIZE, page0.path("size").asInt());
        assertEquals(PAGE_SIZE, idsOf(page0).size());
        assertEquals(PAGE_SIZE, idsOf(page1).size());
        assertEquals(1, idsOf(page2).size());

        List<Long> union = new ArrayList<>();
        union.addAll(idsOf(page0));
        union.addAll(idsOf(page1));
        union.addAll(idsOf(page2));
        assertEquals(PRODUCT_COUNT, new HashSet<>(union).size(),
                "系列分页并集应恰为 " + PRODUCT_COUNT + " 条且无重复，实际 " + union);
        List<Long> expected = new ArrayList<>(seededIds);
        expected.sort(Comparator.reverseOrder());
        assertEquals(expected, union, "系列单查的并列排序也必须是 id 降序，实际 " + union);
    }

    @Test
    @DisplayName("系列页 ?seriesId=：越界页 200 + 空 content，页号回显，总数仍是 7")
    void seriesOutOfRangePageIsEmptyAndKeepsTotal() {
        JsonNode data = querySeriesPage(99, PAGE_SIZE);

        assertEquals(0, data.path("content").size());
        assertEquals(99, data.path("number").asInt());
        assertEquals(PRODUCT_COUNT, data.path("totalElements").asLong());
        assertEquals(3, data.path("totalPages").asInt());
    }

    @Test
    @DisplayName("公开列表：page=Integer.MAX_VALUE 夹到 MAX_PAGE，查询不因 offset 溢出变成 500")
    void hugePageIsClampedInsteadOfOverflowingOffset() {
        JsonNode data = queryPage(Integer.MAX_VALUE, Integer.MAX_VALUE);

        assertEquals(QueryGuard.MAX_PAGE, data.path("number").asInt(),
                "极大页号必须落到 QueryGuard.MAX_PAGE，不能原样透传");
        assertEquals(QueryGuard.MAX_SIZE, data.path("size").asInt());
        assertEquals(0, data.path("content").size(), "夹紧后的页仍远在这 7 条之后，应是空页");
        assertEquals(PRODUCT_COUNT, data.path("totalElements").asLong());
    }

    @Test
    @DisplayName("公开列表：页号刚好等于 MAX_PAGE 时保持，不再往下收")
    void pageAtCapIsKept() {
        JsonNode data = queryPage(QueryGuard.MAX_PAGE, PAGE_SIZE);

        assertEquals(QueryGuard.MAX_PAGE, data.path("number").asInt());
        assertEquals(PAGE_SIZE, data.path("size").asInt());
        assertEquals(0, data.path("content").size());
        assertEquals(PRODUCT_COUNT, data.path("totalElements").asLong());
    }

    @Test
    @DisplayName("系列页 ?seriesId=：size=1000000 落到 500，page=-1 落到 0，仍返回全部 7 条")
    void seriesOversizedSizeAndNegativePageAreClamped() {
        JsonNode data = querySeriesPage(-1, 1_000_000);

        assertEquals(0, data.path("number").asInt(), "page=-1 必须落到 0");
        assertEquals(500, data.path("size").asInt(), "size=1000000 必须落到 QueryGuard.MAX_SIZE");
        assertEquals(PRODUCT_COUNT, data.path("totalElements").asLong());
        assertEquals(PRODUCT_COUNT, data.path("content").size(),
                "夹紧后的页能装下这 7 条，不该再被截成默认的 10 条");
    }
}
