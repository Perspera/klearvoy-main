package com.klearvoy.config;

import com.klearvoy.entity.Product;
import com.klearvoy.entity.Series;
import com.klearvoy.entity.SeriesTranslation;
import com.klearvoy.common.ReviewStatus;
import com.klearvoy.repository.ProductRepository;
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
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Map;

import static com.klearvoy.config.AuthTestSupport.ADMIN_EMAIL;
import static com.klearvoy.config.AuthTestSupport.USER_EMAIL;
import static com.klearvoy.config.AuthTestSupport.bearer;
import static com.klearvoy.config.AuthTestSupport.createUser;
import static com.klearvoy.config.AuthTestSupport.token;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

/**
 * 编码存在性探针 {@code GET /api/products/check-code/{companyCode}} 的授权与查重口径。
 *
 * <p><b>锁的是什么缺陷</b>：该端点只给后台创建/编辑表单做失焦查重，但
 * {@code SecurityConfig} 的 {@code GET /api/products/**} 是 {@code permitAll}。
 * 查询又只滤 {@code deletedAt IS NULL}、不滤 {@code status = '正常'}。于是任何人用
 * true/false 就能探出停产 / 测试中的编码是否占用——详情按 id/code 的泄漏关掉之后，
 * 这条仍是旁路。
 *
 * <p><b>为什么必须真实容器</b>：{@code authorizeHttpRequests} 先匹配先赢。
 * {@code GET /api/products/**} 的 {@code permitAll} 若排在本路径的 ADMIN 规则前面，
 * 那条规则就是死的；方法上的 {@code @PreAuthorize} 是第二道，两条都要在。
 * 本测试打真实端点：匿名 401、普通用户 403、管理员仍能查到未发布编码占用。
 * 本仓不少 MockMvc 用例 {@code addFilters = false}，会把过滤器这道测丢。
 *
 * <p><b>查重口径不能收成「仅发布态」</b>：后台要拦住的是<b>任一未删除</b>编码
 * （停产 / 测试中也占码）。若把谓词改成 {@code status = '正常'}，管理员对停产编码会得到
 * false，创建请求却能插进重复行。本类对管理员做正向断言，对匿名 / 普通用户做拒绝断言，
 * 两边同时绿才算口径没漂。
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
class ProductCompanyCodeExistsAuthorizationIntegrationTest {

    private static final String SERIES_SLUG = "it-chk-code-series";
    private static final String PUBLISHED = "IT-CHK-PUB";
    private static final String TESTING = "IT-CHK-TEST";
    private static final String STOPPED = "IT-CHK-STOP";
    private static final String DELETED = "IT-CHK-DEL";
    private static final String MISSING = "IT-CHK-NONE";

    @Autowired private TestRestTemplate rest;
    @Autowired private ProductRepository productRepository;
    @Autowired private SeriesRepository seriesRepository;
    @Autowired private SeriesTranslationRepository seriesTranslationRepository;
    @Autowired private UserRepository userRepository;

    private String adminToken;
    private String userToken;
    private Long seriesId;

    @BeforeEach
    void seed() {
        createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);
        createUser(userRepository, USER_EMAIL, "USER", true);
        adminToken = token(ADMIN_EMAIL, "ADMIN", 0L, Duration.ofHours(1));
        userToken = token(USER_EMAIL, "USER", 0L, Duration.ofHours(1));

        seriesId = ensureSeries();
        ensureProduct(PUBLISHED, Product.STATUS_PUBLISHED, null);
        ensureProduct(TESTING, "测试中", null);
        ensureProduct(STOPPED, "停产", null);
        ensureProduct(DELETED, "停产", LocalDateTime.now());
    }

    @Test
    @DisplayName("匿名探测停产/测试中编码：一律 401，与不存在的编码同一状态，响应里没有 exists=true")
    void anonymousCannotLearnUnpublishedCodes() {
        ResponseEntity<Map<String, Object>> stopped = get(check(STOPPED), null);
        ResponseEntity<Map<String, Object>> testing = get(check(TESTING), null);
        ResponseEntity<Map<String, Object>> published = get(check(PUBLISHED), null);
        ResponseEntity<Map<String, Object>> missing = get(check(MISSING), null);

        assertNoExistenceSignal(stopped, HttpStatus.UNAUTHORIZED);
        assertNoExistenceSignal(testing, HttpStatus.UNAUTHORIZED);
        assertNoExistenceSignal(published, HttpStatus.UNAUTHORIZED);
        assertEquals(missing.getStatusCode(), stopped.getStatusCode(),
                "不存在的编码与停产编码必须同一状态码，否则状态码本身就是存在性探针");
    }

    @Test
    @DisplayName("已登录普通用户同样不能探测：403，且停产与不存在的编码同一状态")
    void ordinaryUserCannotLearnUnpublishedCodes() {
        ResponseEntity<Map<String, Object>> stopped = get(check(STOPPED), userToken);
        ResponseEntity<Map<String, Object>> missing = get(check(MISSING), userToken);

        assertNoExistenceSignal(stopped, HttpStatus.FORBIDDEN);
        assertEquals(missing.getStatusCode(), stopped.getStatusCode(),
                "普通用户用状态码就能区分「停产编码存在」与「编码不存在」");
    }

    @Test
    @DisplayName("管理员查重：未删除的停产/测试中/正常都算占用；软删除与不存在的编码不算")
    void adminUniquenessCountsEveryNonDeletedCode() {
        assertEquals(Boolean.TRUE, existsForAdmin(PUBLISHED));
        assertEquals(Boolean.TRUE, existsForAdmin(TESTING));
        assertEquals(Boolean.TRUE, existsForAdmin(STOPPED));
        assertEquals(Boolean.FALSE, existsForAdmin(DELETED));
        assertEquals(Boolean.FALSE, existsForAdmin(MISSING));
    }

    @Test
    @DisplayName("创建产品：与未删除的停产编码重复时仍被拒绝（服务端查重，不依赖前端失焦）")
    void createRejectsDuplicateOfUnpublishedCode() {
        HttpHeaders headers = bearer(adminToken);
        headers.setContentType(MediaType.APPLICATION_JSON);
        String body = """
                {"companyCode":"%s","installationMethod":"screw","material":"steel","seriesId":%d,"creator":"it-chk"}
                """.formatted(STOPPED, seriesId);

        ResponseEntity<Map<String, Object>> resp = rest.exchange(
                "/api/products",
                HttpMethod.POST,
                new HttpEntity<>(body, headers),
                new ParameterizedTypeReference<>() {});

        assertEquals(HttpStatus.BAD_REQUEST, resp.getStatusCode());
        assertNotNull(resp.getBody());
        assertEquals("产品编码已存在", resp.getBody().get("message"));
    }

    @Test
    @DisplayName("收紧 check-code 不能把公开产品列表一起挡掉")
    void publicProductListStaysOpen() {
        assertEquals(HttpStatus.OK, rest.getForEntity("/api/products?size=1", String.class).getStatusCode());
    }

    private static String check(String companyCode) {
        return "/api/products/check-code/" + companyCode;
    }

    private ResponseEntity<Map<String, Object>> get(String url, String bearerToken) {
        HttpEntity<?> entity = bearerToken == null ? HttpEntity.EMPTY : new HttpEntity<>(bearer(bearerToken));
        return rest.exchange(url, HttpMethod.GET, entity, new ParameterizedTypeReference<>() {});
    }

    private Boolean existsForAdmin(String companyCode) {
        ResponseEntity<Map<String, Object>> resp = get(check(companyCode), adminToken);
        assertEquals(HttpStatus.OK, resp.getStatusCode(), "管理员查重必须仍是 200：" + companyCode);
        assertNotNull(resp.getBody());
        assertEquals(Boolean.TRUE, resp.getBody().get("success"));
        Object data = resp.getBody().get("data");
        assertEquals(Boolean.class, data.getClass(), "data 应为布尔，实际 " + data);
        return (Boolean) data;
    }

    private static void assertNoExistenceSignal(ResponseEntity<Map<String, Object>> resp, HttpStatus expected) {
        assertEquals(expected, resp.getStatusCode());
        assertNotNull(resp.getBody());
        assertNotEquals(Boolean.TRUE, resp.getBody().get("success"),
                "拒绝响应不应是 success=true 的存在性结果");
        assertNotEquals(Boolean.TRUE, resp.getBody().get("data"),
                "拒绝响应不应带 data=true，否则调用方仍能得知编码已占用");
    }

    private Long ensureSeries() {
        return seriesRepository.findAll().stream()
                .filter(s -> SERIES_SLUG.equals(s.getSlug()))
                .findFirst()
                .map(Series::getId)
                .orElseGet(() -> {
                    Series series = new Series();
                    series.setSlug(SERIES_SLUG);
                    series.setVersion(0L);
                    Series saved = seriesRepository.save(series);
                    SeriesTranslation translation = new SeriesTranslation();
                    translation.setSeries(saved);
                    translation.setLang("zh");
                    translation.setName("IT check-code series");
                    translation.setReviewStatus(ReviewStatus.REVIEWED);
                    seriesTranslationRepository.save(translation);
                    return saved.getId();
                });
    }

    private void ensureProduct(String code, String status, LocalDateTime deletedAt) {
        Product product = productRepository.findAll().stream()
                .filter(p -> code.equals(p.getCompanyCode()))
                .findFirst()
                .orElseGet(() -> {
                    Product created = new Product();
                    created.setCompanyCode(code);
                    created.setInstallationMethod("screw");
                    created.setMaterial("");
                    created.setSeries(seriesRepository.getReferenceById(seriesId));
                    created.setSubtype("");
                    created.setCreator("it-chk");
                    created.setVersion(0L);
                    created.setCreatedAt(LocalDateTime.now());
                    created.setUpdatedAt(LocalDateTime.now());
                    return created;
                });
        product.setStatus(status);
        product.setDeletedAt(deletedAt);
        productRepository.save(product);
    }
}
