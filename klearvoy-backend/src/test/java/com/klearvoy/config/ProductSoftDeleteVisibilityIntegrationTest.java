package com.klearvoy.config;

import com.klearvoy.entity.Product;
import com.klearvoy.entity.Series;
import com.klearvoy.entity.SeriesTranslation;
import com.klearvoy.common.ReviewStatus;
import com.klearvoy.repository.ProductRepository;
import com.klearvoy.repository.SeriesRepository;
import com.klearvoy.repository.SeriesTranslationRepository;
import com.klearvoy.repository.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;

import java.time.Duration;
import java.time.LocalDateTime;

import static com.klearvoy.config.AuthTestSupport.ADMIN_EMAIL;
import static com.klearvoy.config.AuthTestSupport.bearer;
import static com.klearvoy.config.AuthTestSupport.createUser;
import static com.klearvoy.config.AuthTestSupport.token;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 守卫：**软删除的产品不得出现在任何公开入口**，但必须能在回收站里找到。
 *
 * <p><b>锁的是什么缺陷</b>：软删除只写 {@code deleted_at}，如果某个查询漏了
 * {@code deleted_at IS NULL}，已删产品就会从那个入口漏出去——而且是"某个入口"，
 * 不是全部，很容易漏测。列表接口过滤了、详情接口没过滤，是最典型的形态。
 *
 * <p><b>为什么要覆盖多个入口（防空转下限 ≥ 5）</b>：只测列表的话，
 * "详情、搜索、系列筛选漏过滤"三条都会绿。这里逐个入口钉住。
 *
 * <p><b>为什么必须有第 6 条反向断言</b>：如果实现成"所有查询都过滤 deletedAt"，
 * 回收站会永远为空，而前 5 条**照样全绿**。反向断言是唯一能发现"过度收紧"的线。
 *
 * <p>管理端主列表（无筛选）走 {@code findAdminActive}，已经排除软删除。关键字搜索、
 * 组合筛选、多维筛选和按关键字导出的 CSV 走另一组查询——漏掉 {@code deletedAt IS NULL}
 * 时，已删产品会从搜索框里回来，主列表却是干净的。所以这几条必须单独钉住，
 * 并且删除前先断言"搜得到"，否则查询写坏成永远为空时，"搜不到已删行"会假绿。
 */
@AutoConfigureTestRestTemplate
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_softdel;MODE=MySQL;DB_CLOSE_DELAY=-1",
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
class ProductSoftDeleteVisibilityIntegrationTest {

    /** 用 companyCode 作为"是否出现在响应里"的探针——它在 JSON 里是唯一的稳定字符串。 */
    private static final String CODE = "ITF-SOFTDEL-1";
    /** 未删除、但已停用。管理端搜索必须仍能命中它。 */
    private static final String OFF_CODE = "ITF-SOFTDEL-OFF";
    private static final String SERIES_NAME = "ITF 软删除守卫系列";

    @Autowired private TestRestTemplate rest;
    @Autowired private ProductRepository productRepository;
    @Autowired private SeriesRepository seriesRepository;
    @Autowired private SeriesTranslationRepository seriesTranslationRepository;
    @Autowired private UserRepository userRepository;

    @Test
    @DisplayName("软删除后：公开入口、管理端列表/搜索/导出都不可见，但回收站仍能查到")
    void softDeletedProductInvisibleEverywhereButRecycleBin() {
        Long seriesId = ensureSeries();
        Product product = ensureProduct(seriesId);
        ensureUnpublished(seriesId);
        Long pid = product.getId();

        // 前置：删除前公开列表**能**看到它 —— 否则后面那些"看不到"证明不了任何事
        assertTrue(publicListBody().contains(CODE), "前置：未删除时公开列表应包含该产品");
        assertTrue(adminSearchBody().contains(CODE), "前置：未删除时管理端关键字搜索应包含该产品");
        // 停用记录必须仍能被管理端搜到。若给 IncludingDrafts 误加 status = '正常'，
        // 上面这条「已删行消失」的断言照样全绿。
        assertTrue(adminGet("/api/products/admin/list?search=" + OFF_CODE + "&size=200").contains(OFF_CODE),
                "管理端关键字搜索必须仍包含未删除的停用产品");
        assertTrue(adminExportBody().contains(CODE), "前置：未删除时按关键字导出的 CSV 应包含该产品");
        assertTrue(adminKeywordHits(), "前置：searchByKeywordIncludingDrafts 应命中未删除产品");
        assertTrue(adminFilterHits(seriesId), "前置：searchByFiltersIncludingDrafts 应命中未删除产品");
        assertTrue(adminMultiFilterHits(seriesId), "前置：searchByMultiFiltersIncludingDrafts 应命中未删除产品");

        product.setDeletedAt(LocalDateTime.now());
        productRepository.save(product);

        // ① 公开列表
        assertFalse(publicListBody().contains(CODE), "软删除后公开列表仍能看到该产品");
        // ② 公开详情 → 404（而不是 200 + 字段遮蔽）
        ResponseEntity<String> detail = rest.getForEntity("/api/products/" + pid, String.class);
        assertEquals(HttpStatus.NOT_FOUND, detail.getStatusCode(), "软删除后详情应 404");
        // ③ 关键字搜索
        assertFalse(rest.getForObject("/api/products?search=" + CODE + "&size=200", String.class).contains(CODE),
                "软删除后仍能被搜到");
        // ④ 系列筛选（详情页"相关产品"走的就是这条）
        assertFalse(rest.getForObject("/api/products?seriesId=" + seriesId + "&size=200", String.class).contains(CODE),
                "软删除后仍出现在系列筛选/相关产品里");
        // ⑤ 管理端主列表（回收站是独立入口，主列表不该混显已删记录）
        assertFalse(adminGet("/api/products/admin/list?size=200").contains(CODE),
                "软删除后仍出现在管理端主列表");
        // ⑤b 管理端关键字搜索 / 组合筛选（主列表走 findAdminActive，这两条不走）
        assertFalse(adminSearchBody().contains(CODE),
                "软删除后仍出现在管理端关键字搜索");
        assertFalse(adminGet("/api/products/admin/list?search=" + CODE + "&seriesId=" + seriesId + "&size=200").contains(CODE),
                "软删除后仍出现在管理端组合筛选");
        // ⑤c 三条管理口径仓储查询本身（含多维筛选；HTTP 要带一个"新维度"才会走到它，
        // 而新维度又会把这条无类目/无变体的夹具滤掉，所以直接打仓储）
        assertFalse(adminKeywordHits(), "searchByKeywordIncludingDrafts 仍返回已软删除的产品");
        assertFalse(adminFilterHits(seriesId), "searchByFiltersIncludingDrafts 仍返回已软删除的产品");
        assertFalse(adminMultiFilterHits(seriesId), "searchByMultiFiltersIncludingDrafts 仍返回已软删除的产品");
        // ⑤d CSV 关键字导出与后台搜索同口径
        assertFalse(adminExportBody().contains(CODE),
                "软删除后仍出现在按关键字导出的 CSV");

        // ⑥ 反向断言：回收站**必须**能查到 —— 防止"所有查询都过滤"式的过度收紧
        assertTrue(adminGet("/api/products/admin/deleted?size=200").contains(CODE),
                "回收站查不到已软删除的产品 —— 删除变成不可恢复，或过滤条件写反了");
    }

    private String adminSearchBody() {
        return adminGet("/api/products/admin/list?search=" + CODE + "&size=200");
    }

    private String adminExportBody() {
        return adminGet("/api/products/export?search=" + CODE);
    }

    private boolean adminKeywordHits() {
        return productRepository.searchByKeywordIncludingDrafts(CODE, PageRequest.of(0, 50))
                .getContent().stream().anyMatch(p -> CODE.equals(p.getCompanyCode()));
    }

    private boolean adminFilterHits(Long seriesId) {
        return productRepository.searchByFiltersIncludingDrafts(CODE, null, seriesId, PageRequest.of(0, 50))
                .getContent().stream().anyMatch(p -> CODE.equals(p.getCompanyCode()));
    }

    private boolean adminMultiFilterHits(Long seriesId) {
        return productRepository.searchByMultiFiltersIncludingDrafts(
                        CODE, null, null, seriesId, null, null, null, null, null, null, PageRequest.of(0, 50))
                .getContent().stream().anyMatch(p -> CODE.equals(p.getCompanyCode()));
    }

    private String publicListBody() {
        return rest.getForObject("/api/products?size=200", String.class);
    }

    private String adminGet(String url) {
        HttpHeaders headers = bearer(token(ADMIN_EMAIL, "ADMIN", 0, Duration.ofHours(1)));
        ResponseEntity<String> resp = rest.exchange(url, HttpMethod.GET, new HttpEntity<>(headers), String.class);
        assertEquals(HttpStatus.OK, resp.getStatusCode(), "管理端请求失败：" + url);
        return resp.getBody();
    }

    private Long ensureSeries() {
        return seriesRepository.findAll().stream()
                .filter(s -> SERIES_NAME.equals(s.getSlug()))
                .findFirst()
                .map(Series::getId)
                .orElseGet(() -> {
                    Series s = new Series();
                    s.setSlug(SERIES_NAME);
                    s.setVersion(0L);
                    Series saved = seriesRepository.save(s);
                    SeriesTranslation t = new SeriesTranslation();
                    t.setSeries(saved);
                    t.setLang("zh");
                    t.setName(SERIES_NAME);
                    t.setReviewStatus(ReviewStatus.REVIEWED);
                    seriesTranslationRepository.save(t);
                    return saved.getId();
                });
    }

    private Product ensureProduct(Long seriesId) {
        createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);
        return productRepository.findByCompanyCode(CODE).orElseGet(() -> {
            Product p = new Product();
            p.setCompanyCode(CODE);
            p.setInstallationMethod("screw");
            p.setMaterial("");
            p.setSeries(seriesRepository.getReferenceById(seriesId));
            p.setSubtype("");
            p.setStatus(Product.STATUS_PUBLISHED);
            p.setCreator("guard-softdel");
            p.setVersion(0L);
            p.setCreatedAt(LocalDateTime.now());
            p.setUpdatedAt(LocalDateTime.now());
            return productRepository.save(p);
        });
    }

    private void ensureUnpublished(Long seriesId) {
        productRepository.findByCompanyCode(OFF_CODE).orElseGet(() -> {
            Product p = new Product();
            p.setCompanyCode(OFF_CODE);
            p.setInstallationMethod("screw");
            p.setMaterial("");
            p.setSeries(seriesRepository.getReferenceById(seriesId));
            p.setSubtype("");
            p.setStatus("停用");
            p.setCreator("guard-softdel");
            p.setVersion(0L);
            p.setCreatedAt(LocalDateTime.now());
            p.setUpdatedAt(LocalDateTime.now());
            return productRepository.save(p);
        });
    }
}
