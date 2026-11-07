package com.klearvoy.config;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.klearvoy.common.ReviewStatus;
import com.klearvoy.entity.Material;
import com.klearvoy.entity.Product;
import com.klearvoy.entity.ProductMaterial;
import com.klearvoy.entity.ProductTranslation;
import com.klearvoy.entity.Series;
import com.klearvoy.entity.SeriesTranslation;
import com.klearvoy.repository.MaterialRepository;
import com.klearvoy.repository.ProductMaterialRepository;
import com.klearvoy.repository.ProductRepository;
import com.klearvoy.repository.ProductTranslationRepository;
import com.klearvoy.repository.SeriesRepository;
import com.klearvoy.repository.SeriesTranslationRepository;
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
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * R-02：**发布态可见性**——{@code status = '正常'} 的记录才对访客可见，其余取值
 * （{@code 测试中} / {@code 停产}）整条记录不可见。
 *
 * <p><b>为什么必须打真实容器</b>：可见性由三层拼起来才成立——控制器按 {@code scope} 把请求分到
 * 不同的服务分支、服务层在"公开 / 管理端"两套仓储查询之间二选一、仓储 JPQL 里带
 * {@code AND p.status = '正常'}。任一层漏掉，公开面就静默多出停用记录；只有走完整 HTTP 链路
 * 才能把三层同时验住（单元测试各验一半，中间断掉照样全绿）。
 *
 * <p><b>为什么每个入口都要单独断言</b>：公开列表有 **6 条**取数路径——全量、关键字搜索、
 * 组合搜索、材质单查、系列单查、多维筛选，外加一个遗留的 {@code /material/{material}} 端点。
 * 它们各自调用不同的仓储方法，只要有一条忘了带谓词，访客换个 URL 参数就能把停产产品翻出来。
 * 本类逐条点名，**任何一条漏改都会在对应的用例上红**，而不是靠"总条数对得上"蒙过去。
 *
 * <p><b>管理端必须仍然看得见</b>：运营要把停用/测试中的记录改回正常，就得先在后台列表里
 * 看得见它们。若在哪一层把 status 谓词写成了无条件，"公开面正确"与"后台再也改不回来"
 * 会同时成立——所以本类对管理端列表与后台搜索都做了**正向**断言。
 *
 * <p><b>详情直取与列表同一条记录级谓词</b>（R-02 对齐）：{@code GET /api/products/{id}} 与
 * {@code GET /api/products/code/{companyCode}} 对未发布态（{@code 测试中} / {@code 停产}）和已软删除
 * 一律 404，与「查无此记录」同形。只把 {@code status} 置 null 仍会把停用品整条交出去。
 * 译文管理与 {@code GET /api/products/admin/{id}} 不走这条公开查询，停产 / 测试中 / 已删仍可读。
 *
 * <p>属性与既有集成测试**逐字相同**（复用同一 Spring 上下文 / H2 库 {@code klearvoy_cors}）。
 * 数据用专属 code / slug / 材质码隔离，幂等 helper 按唯一键认领（上下文复用、{@code @BeforeEach} 会重跑）。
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
class ProductVisibilityIntegrationTest {

    /** 三个产品共用的关键词：只出现在本类的译文里，故公开搜索的结果集可控。 */
    private static final String TOKEN = "ZzVisibilityTokenQ7";

    private static final String SERIES_SLUG = "it-vis-series";
    /** 专属材质码：同时用作 {@code products.material}（单维度 category 参数）与 M2M 行（多维筛选）。 */
    private static final String MATERIAL = "it-vis-steel";

    private static final String VIS_ADMIN_EMAIL = "vis-admin@example.com";

    private static final ObjectMapper JSON = new ObjectMapper();

    @Autowired private TestRestTemplate rest;
    @Autowired private ProductRepository productRepository;
    @Autowired private ProductTranslationRepository translationRepository;
    @Autowired private SeriesRepository seriesRepository;
    @Autowired private SeriesTranslationRepository seriesTranslationRepository;
    @Autowired private MaterialRepository materialRepository;
    @Autowired private ProductMaterialRepository productMaterialRepository;
    @Autowired private UserRepository userRepository;

    private String adminToken;
    private Long seriesId;

    /** 发布态（{@code status = '正常'}）：访客可见。 */
    private Long published;
    /** 测试中：访客整条不可见，后台可见。 */
    private Long testing;
    /** 停产：访客整条不可见，后台可见。 */
    private Long stopped;

    @BeforeEach
    void seed() {
        AuthTestSupport.createUser(userRepository, VIS_ADMIN_EMAIL, "ADMIN", true);
        adminToken = AuthTestSupport.token(VIS_ADMIN_EMAIL, "ADMIN", 0L, Duration.ofHours(1));

        seriesId = ensureSeries(SERIES_SLUG, "IT Visibility Series");
        Long materialId = ensureMaterial(MATERIAL, "IT-VIS 钢");

        published = ensureProduct("IT-VIS-PUB", Product.STATUS_PUBLISHED, seriesId, "IT vis published " + TOKEN);
        testing = ensureProduct("IT-VIS-TEST", "测试中", seriesId, "IT vis testing " + TOKEN);
        stopped = ensureProduct("IT-VIS-STOP", "停产", seriesId, "IT vis stopped " + TOKEN);

        // 多维筛选走 M2M（product_materials），单维度 category 参数走 products.material 列：
        // 两个都要种，否则"公开多维筛选"这条路径根本命中不到本类的产品（用例会假绿）。
        ensureMaterialLink(published, materialId);
        ensureMaterialLink(testing, materialId);
        ensureMaterialLink(stopped, materialId);
    }

    // ==================== 公开面：每条取数路径都必须排除非发布态 ====================

    @Test
    @DisplayName("公开列表全量：只含发布态，测试中/停产不出现")
    void publicListExcludesUnpublished() {
        List<Long> ids = publicIds("/api/products?size=200");
        assertTrue(ids.contains(published), "发布态产品必须出现在公开列表里，实际 ids=" + ids);
        assertNotContains(ids, testing, "测试中");
        assertNotContains(ids, stopped, "停产");
    }

    @Test
    @DisplayName("公开发布关键字搜索：停用产品换个入口也搜不到（searchByKeyword）")
    void publicKeywordSearchExcludesUnpublished() {
        List<Long> ids = publicIds("/api/products?search=" + TOKEN + "&size=200");
        assertTrue(ids.contains(published), "发布态产品必须能被搜到，实际 ids=" + ids);
        assertNotContains(ids, testing, "测试中");
        assertNotContains(ids, stopped, "停产");
    }

    @Test
    @DisplayName("公开组合搜索（search + category）：OR 三支外层的括号与 status 同时生效（searchByFilters）")
    void publicCombinationSearchExcludesUnpublished() {
        // 这一条专门钉 searchByKeyword / searchByFilters 里最易写错的地方：status 谓词必须 AND 在
        // "companyCode OR EXISTS(译文)" **整组**之外（公开关键字不再含 shtModel）。少写一层括号时
        // status 只约束最后一支，另一支照旧命中停用品——单看"发布态能搜到"是发现不了的。
        List<Long> ids = publicIds("/api/products?search=" + TOKEN + "&category=" + MATERIAL + "&size=200");
        assertTrue(ids.contains(published), "发布态产品必须命中组合搜索，实际 ids=" + ids);
        assertNotContains(ids, testing, "测试中");
        assertNotContains(ids, stopped, "停产");
    }

    @Test
    @DisplayName("公开材质单查（?category=）：只含发布态（findPublishedByMaterial）")
    void publicMaterialFilterExcludesUnpublished() {
        List<Long> ids = publicIds("/api/products?category=" + MATERIAL + "&size=200");
        assertTrue(ids.contains(published), "发布态产品必须命中材质单查，实际 ids=" + ids);
        assertNotContains(ids, testing, "测试中");
        assertNotContains(ids, stopped, "停产");
    }

    @Test
    @DisplayName("公开系列单查（?seriesId=，详情页相关产品走这条）：只含发布态")
    void publicSeriesFilterExcludesUnpublished() {
        List<Long> ids = publicIds("/api/products?seriesId=" + seriesId + "&size=200");
        assertTrue(ids.contains(published), "发布态产品必须命中系列单查，实际 ids=" + ids);
        assertNotContains(ids, testing, "测试中");
        assertNotContains(ids, stopped, "停产");
    }

    @Test
    @DisplayName("公开多维筛选（materialCodes 走 M2M）：只含发布态（searchByMultiFilters）")
    void publicMultiFilterExcludesUnpublished() {
        List<Long> ids = publicIds("/api/products?materialCodes=" + MATERIAL + "&size=200");
        assertTrue(ids.contains(published), "发布态产品必须命中多维筛选，实际 ids=" + ids);
        assertNotContains(ids, testing, "测试中");
        assertNotContains(ids, stopped, "停产");
    }

    @Test
    @DisplayName("遗留端点 /material/{material}：与公开列表同口径，不得成为绕过发布态的旁路")
    void legacyMaterialEndpointExcludesUnpublished() {
        List<Long> ids = publicIds("/api/products/material/" + MATERIAL + "?size=200");
        assertTrue(ids.contains(published), "发布态产品必须命中遗留材质端点，实际 ids=" + ids);
        assertNotContains(ids, testing, "测试中");
        assertNotContains(ids, stopped, "停产");
    }

    // ==================== 管理端：非发布态必须仍然看得见 ====================

    @Test
    @DisplayName("管理端列表：测试中/停产**仍在**（否则运营无法把它们改回正常）")
    void adminListIncludesUnpublished() {
        List<Long> ids = adminIds("/api/products/admin/list?size=200");
        assertTrue(ids.containsAll(List.of(published, testing, stopped)),
                "管理端列表必须三种状态都可见，实际 ids=" + ids + "，期望含 "
                        + List.of(published, testing, stopped));
    }

    @Test
    @DisplayName("管理端搜索：停用产品按名字搜得到（含 draft 口径，与公开搜索的差异仅两处）")
    void adminSearchIncludesUnpublished() {
        List<Long> ids = adminIds("/api/products/admin/list?search=" + TOKEN + "&size=200");
        assertTrue(ids.containsAll(List.of(published, testing, stopped)),
                "管理端搜索必须三种状态都能搜到，实际 ids=" + ids + "，期望含 "
                        + List.of(published, testing, stopped));
    }

    // ==================== 公开详情直取（与公开列表同一条记录级谓词） ====================

    @Test
    @DisplayName("公开详情（/{id} 与 /code/{companyCode}）：发布态 200，测试中/停产 404")
    void publicDetailMatchesPublishedList() {
        assertPublicDetailVisible(published, "IT-VIS-PUB");
        assertPublicDetailMissing(testing, "IT-VIS-TEST", "测试中");
        assertPublicDetailMissing(stopped, "IT-VIS-STOP", "停产");
    }

    @Test
    @DisplayName("公开详情：已软删除的发布态产品按 id 与编码都是 404")
    void publicDetailHidesSoftDeleted() {
        Product product = productRepository.findById(published).orElseThrow();
        product.setDeletedAt(LocalDateTime.now());
        productRepository.saveAndFlush(product);

        assertPublicDetailMissing(published, "IT-VIS-PUB", "已软删除");
    }

    @Test
    @DisplayName("管理端详情：测试中/停产/已软删除仍可按 id 取到")
    void adminDetailStillReturnsUnpublished() {
        assertAdminDetail(testing, "测试中");
        assertAdminDetail(stopped, "停产");

        Product product = productRepository.findById(stopped).orElseThrow();
        product.setDeletedAt(LocalDateTime.now());
        productRepository.saveAndFlush(product);
        assertAdminDetail(stopped, "停产");
    }

    // ==================== 已下线端点 ====================

    @Autowired
    private RequestMappingHandlerMapping requestMappingHandlerMapping;

    @Test
    @DisplayName("GET /api/products/status/{status} 已下线：路由表无此映射，匿名只能被 401/403 拦截")
    void statusEndpointIsGone() {
        // 收口 anyRequest().denyAll() 后，未映射路径对匿名/已登录者都只返回 401/403，
        // 无法再用「404」证明端点已下线；因此改为直接校验路由表：该前缀不得存在任何映射。
        // 这样即使有人把端点重新加回来（并且被安全配置挡住），本测试也会红。
        String mapped = requestMappingHandlerMapping.getHandlerMethods().keySet().stream()
                .flatMap(info -> info.getPatternValues().stream())
                .filter(pattern -> pattern.startsWith("/api/products/status"))
                .findFirst()
                .orElse(null);
        assertNull(mapped, "该端点已随 R-02 下线，路由表仍存在映射：" + mapped);

        // 公开面也不得能按 status 枚举：匿名必须被安全过滤器挡住。
        ResponseEntity<String> resp = rest.getForEntity(
                "/api/products/status/" + Product.STATUS_PUBLISHED + "?size=10", String.class);
        int status = resp.getStatusCode().value();
        assertTrue(status == 401 || status == 403,
                "该端点已随 R-02 下线，匿名不得访问，实际 " + status
                        + "，body=" + resp.getBody());
    }

    // ==================== helpers ====================

    private void assertNotContains(List<Long> ids, Long forbidden, String label) {
        assertFalse(ids.contains(forbidden),
                label + "（id=" + forbidden + "）不得出现在公开面，实际 ids=" + ids);
    }

    /** 发布态详情：两条公开入口都 200，且带回这条记录（编码在响应里）。 */
    private void assertPublicDetailVisible(Long id, String companyCode) {
        JsonNode byId = publicDetail("/api/products/" + id, 200);
        assertEquals(companyCode, byId.path("companyCode").asText(),
                "发布态产品必须能按 id 取到，实际 data=" + byId);
        JsonNode byCode = publicDetail("/api/products/code/" + companyCode, 200);
        assertEquals(id.longValue(), byCode.path("id").asLong(),
                "发布态产品必须能按公司编码取到，实际 data=" + byCode);
    }

    /**
     * 非公开可列的记录：两条公开入口都是 404，响应里不得出现这条产品的名称
     * （404 文案会回显调用方已经知道的 id / 编码，那不是泄露）。
     */
    private void assertPublicDetailMissing(Long id, String companyCode, String label) {
        ResponseEntity<String> byId = rest.getForEntity("/api/products/" + id, String.class);
        assertEquals(404, byId.getStatusCode().value(),
                label + " 按 id 直取必须 404，实际 " + byId.getStatusCode().value()
                        + "，body=" + byId.getBody());
        assertFalse(byId.getBody() != null && byId.getBody().contains("IT vis"),
                label + " 的详情 404 不应带回产品名称，body=" + byId.getBody());

        ResponseEntity<String> byCode = rest.getForEntity("/api/products/code/" + companyCode, String.class);
        assertEquals(404, byCode.getStatusCode().value(),
                label + " 按编码直取必须 404，实际 " + byCode.getStatusCode().value()
                        + "，body=" + byCode.getBody());
        assertFalse(byCode.getBody() != null && byCode.getBody().contains("IT vis"),
                label + " 的按编码 404 不应带回产品名称，body=" + byCode.getBody());
    }

    private JsonNode publicDetail(String url, int expectedStatus) {
        ResponseEntity<String> resp = rest.getForEntity(url, String.class);
        assertEquals(expectedStatus, resp.getStatusCode().value(),
                "GET " + url + " 期望 " + expectedStatus + "，body=" + resp.getBody());
        try {
            return JSON.readTree(resp.getBody()).path("data");
        } catch (Exception e) {
            throw new AssertionError("GET " + url + " 的响应不是合法 JSON：" + resp.getBody(), e);
        }
    }

    /** 管理端单条详情必须仍含发布态字段，否则运营无法分辨停产 / 测试中。 */
    private void assertAdminDetail(Long id, String expectedStatus) {
        HttpEntity<?> entity = new HttpEntity<>(AuthTestSupport.bearer(adminToken));
        ResponseEntity<String> resp = rest.exchange(
                "/api/products/admin/" + id, HttpMethod.GET, entity, String.class);
        assertEquals(200, resp.getStatusCode().value(),
                "管理端详情应 200，实际 " + resp.getStatusCode().value() + "，body=" + resp.getBody());
        JsonNode data;
        try {
            data = JSON.readTree(resp.getBody()).path("data");
        } catch (Exception e) {
            throw new AssertionError("管理端详情不是合法 JSON：" + resp.getBody(), e);
        }
        assertEquals(id.longValue(), data.path("id").asLong(), "管理端详情 id 不符：" + resp.getBody());
        assertEquals(expectedStatus, data.path("status").asText(),
                "管理端详情必须带回 status=" + expectedStatus + "，实际 data=" + data);
    }

    /** 公开端点的结果集 id（{@code data.content[].id}）。 */
    private List<Long> publicIds(String url) {
        ResponseEntity<String> resp = rest.getForEntity(url, String.class);
        assertEquals(200, resp.getStatusCode().value(), "GET " + url + " 应返回 200");
        return contentIds(resp.getBody(), url);
    }

    /** 管理端端点的结果集 id——**需 ADMIN 真凭证**。 */
    private List<Long> adminIds(String url) {
        HttpEntity<?> entity = new HttpEntity<>(AuthTestSupport.bearer(adminToken));
        ResponseEntity<String> resp = rest.exchange(url, HttpMethod.GET, entity, String.class);
        assertEquals(200, resp.getStatusCode().value(), "GET " + url + " 应返回 200（凭证/权限正确时）");
        return contentIds(resp.getBody(), url);
    }

    private List<Long> contentIds(String body, String url) {
        try {
            JsonNode content = JSON.readTree(body).path("data").path("content");
            List<Long> ids = new ArrayList<>();
            for (JsonNode node : content) {
                ids.add(node.path("id").asLong());
            }
            return ids;
        } catch (Exception e) {
            throw new AssertionError("GET " + url + " 的响应不是合法 JSON：" + body, e);
        }
    }

    /** 幂等地取到/建出系列（按 slug 认领）；补 zh/en reviewed 译文，否则详情装配会缺名。 */
    private Long ensureSeries(String slug, String enName) {
        Series series = seriesRepository.findAll().stream()
                .filter(s -> slug.equals(s.getSlug()))
                .findFirst()
                .orElseGet(() -> {
                    Series s = new Series();
                    s.setSlug(slug);
                    s.setVersion(0L);
                    return seriesRepository.save(s);
                });
        ensureSeriesTranslation(series.getId(), "zh", enName + " 中文");
        ensureSeriesTranslation(series.getId(), "en", enName);
        return series.getId();
    }

    private void ensureSeriesTranslation(Long sid, String lang, String name) {
        boolean exists = seriesTranslationRepository.findBySeriesId(sid).stream()
                .anyMatch(t -> lang.equals(t.getLang()));
        if (exists) {
            return;
        }
        SeriesTranslation t = new SeriesTranslation();
        t.setSeries(seriesRepository.getReferenceById(sid));
        t.setLang(lang);
        t.setName(name);
        t.setReviewStatus(ReviewStatus.REVIEWED);
        seriesTranslationRepository.save(t);
    }

    private Long ensureMaterial(String code, String name) {
        return materialRepository.findByCode(code).map(Material::getId).orElseGet(() -> {
            Material m = new Material();
            m.setCode(code);
            m.setName(name);
            m.setVersion(0L);
            return materialRepository.save(m).getId();
        });
    }

    /**
     * 幂等地造一个指定状态的产品 + zh/en reviewed 译文。
     *
     * <p>⚠️ 已存在的记录**会**被改回目标状态：同一 Spring 上下文里本类的 {@code @BeforeEach}
     * 会重跑，若某次运行中途把状态改过（例如人工手测），下次进来必须仍落在预期状态上，
     * 否则用例会以"上一次的残留"为前提跑出莫名其妙的失败。
     */
    private Long ensureProduct(String code, String status, Long seriesId, String zhName) {
        // findByCompanyCode 不含已软删除行。本类有用例会把记录标成已删，下一次 @BeforeEach
        // 必须仍认领同一行并清掉 deletedAt，否则会按编码再插一条，撞上 company_code 唯一键。
        Product product = productRepository.findAll().stream()
                .filter(p -> code.equals(p.getCompanyCode()))
                .findFirst()
                .orElseGet(Product::new);
        product.setDeletedAt(null);
        product.setCompanyCode(code);
        product.setInstallationMethod("screw");
        product.setMaterial(MATERIAL);
        product.setSeries(seriesRepository.getReferenceById(seriesId));
        product.setSubtype("");
        product.setStatus(status);
        product.setCreator("it-vis");
        if (product.getVersion() == null) {
            product.setVersion(0L);
        }
        if (product.getCreatedAt() == null) {
            product.setCreatedAt(LocalDateTime.now());
        }
        product.setUpdatedAt(LocalDateTime.now());
        Long pid = productRepository.save(product).getId();
        ensureTranslation(pid, "zh", zhName, ReviewStatus.REVIEWED);
        ensureTranslation(pid, "en", zhName + " en", ReviewStatus.REVIEWED);
        return pid;
    }

    private void ensureTranslation(Long pid, String lang, String name, ReviewStatus status) {
        ProductTranslation existing = translationRepository.findByProductId(pid).stream()
                .filter(t -> lang.equals(t.getLang()))
                .findFirst()
                .orElse(null);
        ProductTranslation t = existing != null ? existing : new ProductTranslation();
        if (existing == null) {
            t.setProduct(productRepository.getReferenceById(pid));
            t.setLang(lang);
        }
        t.setName(name);
        t.setDescription(name);
        t.setReviewStatus(status);
        translationRepository.save(t);
    }

    private void ensureMaterialLink(Long pid, Long materialId) {
        boolean exists = productMaterialRepository.findByProductIdOrderBySortOrderAsc(pid).stream()
                .anyMatch(pm -> pm.getMaterial() != null && materialId.equals(pm.getMaterial().getId()));
        if (exists) {
            return;
        }
        ProductMaterial pm = new ProductMaterial();
        pm.setProduct(productRepository.getReferenceById(pid));
        pm.setMaterial(materialRepository.getReferenceById(materialId));
        pm.setSortOrder(0);
        productMaterialRepository.save(pm);
    }
}
