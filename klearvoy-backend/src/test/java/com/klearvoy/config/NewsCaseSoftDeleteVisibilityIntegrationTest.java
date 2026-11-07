package com.klearvoy.config;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.entity.CaseEntity;
import com.klearvoy.entity.CaseTranslation;
import com.klearvoy.entity.NewsEntity;
import com.klearvoy.entity.NewsTranslation;
import com.klearvoy.repository.CaseRepository;
import com.klearvoy.repository.CaseTranslationRepository;
import com.klearvoy.repository.NewsRepository;
import com.klearvoy.repository.NewsTranslationRepository;
import com.klearvoy.repository.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 守卫：软删除的新闻 / 案例不得出现在公开列表或管理端主列表，但管理端按 id 仍能读到。
 *
 * <p><b>锁的是什么缺陷</b>：仓储上已有 {@code findAllByDeletedAtIsNull}，公开查询也写了
 * {@code deletedAt IS NULL}。管理端列表若改回 {@code JpaRepository#findAll}，已删行就会只从
 * 后台列表漏出来——公开列表照样干净，单测如果只 stub 了被调用的方法名也发现不了查询本身写反。
 *
 * <p><b>为什么要有未删除对照行</b>：只断言「列表里没有探针」时，查询写坏成永远为空也会绿。
 * 删除前先看到探针，删除后对照行仍在、探针消失，才证明滤的是软删而不是整表。
 *
 * <p><b>为什么管理端详情必须仍能读到</b>：已删除列表负责找出删过的行，按 id 读取负责在恢复前打开它。
 * 若把 {@code findById} 也滤掉，前两条「列表里没有」照样全绿，恢复前就无法核对内容。
 */
@AutoConfigureTestRestTemplate
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_news_case_softdel;MODE=MySQL;DB_CLOSE_DELAY=-1",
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
class NewsCaseSoftDeleteVisibilityIntegrationTest {

    private static final String NEWS_LIVE = "IT 软删对照新闻";
    private static final String NEWS_GONE = "IT 软删探针新闻";
    private static final String NEWS_DRAFT = "IT 软删草稿新闻";
    private static final String CASE_LIVE = "IT 软删对照案例";
    private static final String CASE_GONE = "IT 软删探针案例";

    @Autowired private TestRestTemplate rest;
    @Autowired private NewsRepository newsRepository;
    @Autowired private NewsTranslationRepository newsTranslationRepository;
    @Autowired private CaseRepository caseRepository;
    @Autowired private CaseTranslationRepository caseTranslationRepository;
    @Autowired private UserRepository userRepository;

    @Test
    @DisplayName("软删除后：公开列表与管理端列表都不可见，管理端按 id 仍能读到")
    void softDeletedNewsAndCasesHiddenFromListsButAdminDetailStillSeesThem() {
        createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);
        Long newsLiveId = ensureNews(NEWS_LIVE, "company");
        Long newsGoneId = ensureNews(NEWS_GONE, "softdel-news");
        Long caseLiveId = ensureCase(CASE_LIVE, "office");
        Long caseGoneId = ensureCase(CASE_GONE, "softdel-sector");
        clearDeleted(newsLiveId, newsGoneId, caseLiveId, caseGoneId);

        assertTrue(publicNews().contains(NEWS_LIVE), "前置：未删除对照新闻应出现在公开列表");
        assertTrue(publicNews().contains(NEWS_GONE), "前置：未删除探针新闻应出现在公开列表");
        assertTrue(publicNewsCategory().contains(NEWS_GONE), "前置：分类筛选应命中未删除探针新闻");
        assertTrue(adminNews().contains(NEWS_GONE), "前置：未删除探针新闻应出现在管理端列表");
        assertTrue(publicCases().contains(CASE_GONE), "前置：未删除探针案例应出现在公开列表");
        assertTrue(publicCaseSector().contains(CASE_GONE), "前置：行业筛选应命中未删除探针案例");
        assertTrue(adminCases().contains(CASE_GONE), "前置：未删除探针案例应出现在管理端列表");

        markDeleted(newsGoneId, caseGoneId);

        assertFalse(publicNews().contains(NEWS_GONE), "软删除后公开新闻列表仍能看到探针");
        assertTrue(publicNews().contains(NEWS_LIVE), "软删除过滤把未删除新闻也滤掉了");
        assertFalse(publicNewsCategory().contains(NEWS_GONE), "软删除后分类筛选仍能看到探针");
        assertFalse(publicNewsCategories().contains("softdel-news"), "软删除后分类清单仍列出仅属于已删新闻的分类");
        assertFalse(adminNews().contains(NEWS_GONE), "软删除后管理端新闻列表仍能看到探针");
        assertTrue(adminNews().contains(NEWS_LIVE), "软删除过滤把未删除新闻也从管理端滤掉了");

        assertFalse(publicCases().contains(CASE_GONE), "软删除后公开案例列表仍能看到探针");
        assertTrue(publicCases().contains(CASE_LIVE), "软删除过滤把未删除案例也滤掉了");
        assertFalse(publicCaseSector().contains(CASE_GONE), "软删除后行业筛选仍能看到探针");
        assertFalse(publicCaseSectors().contains("softdel-sector"), "软删除后行业清单仍列出仅属于已删案例的行业");
        assertFalse(adminCases().contains(CASE_GONE), "软删除后管理端案例列表仍能看到探针");
        assertTrue(adminCases().contains(CASE_LIVE), "软删除过滤把未删除案例也从管理端滤掉了");

        assertEquals(HttpStatus.NOT_FOUND, rest.getForEntity("/api/public/news/" + newsGoneId, String.class).getStatusCode(),
                "软删除后公开新闻详情应 404");
        assertEquals(HttpStatus.NOT_FOUND, rest.getForEntity("/api/public/cases/" + caseGoneId, String.class).getStatusCode(),
                "软删除后公开案例详情应 404");

        assertTrue(adminGet("/api/admin/news/" + newsGoneId).contains(NEWS_GONE),
                "管理端按 id 读不到已软删除的新闻——没有回收站列表时这是仅剩的核对入口");
        assertTrue(adminGet("/api/admin/cases/" + caseGoneId).contains(CASE_GONE),
                "管理端按 id 读不到已软删除的案例——恢复前仍要能打开");
    }

    @Test
    @DisplayName("删除后主列表无、已删除视图有；已发布恢复后回到公开列表；重复恢复不改状态")
    void deleteThenRestorePublishedItems() {
        createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);
        Long newsId = ensureNews(NEWS_GONE, "softdel-news");
        Long draftId = ensureDraftNews(NEWS_DRAFT);
        Long caseId = ensureCase(CASE_GONE, "softdel-sector");
        undelete(newsId, draftId, caseId);

        assertTrue(publicNews().contains(NEWS_GONE), "前置：已发布新闻应在公开列表");
        assertFalse(publicNews().contains(NEWS_DRAFT), "前置：草稿本来就不该在公开列表");
        assertTrue(publicCases().contains(CASE_GONE), "前置：已发布案例应在公开列表");

        assertEquals(HttpStatus.OK, adminExchange(HttpMethod.DELETE, "/api/admin/news/" + newsId).getStatusCode());
        assertEquals(HttpStatus.OK, adminExchange(HttpMethod.DELETE, "/api/admin/news/" + draftId).getStatusCode());
        assertEquals(HttpStatus.OK, adminExchange(HttpMethod.DELETE, "/api/admin/cases/" + caseId).getStatusCode());

        assertFalse(adminNews().contains(NEWS_GONE), "删除后管理端主列表仍能看到新闻");
        assertFalse(adminNews().contains(NEWS_DRAFT), "删除后管理端主列表仍能看到草稿新闻");
        assertFalse(adminCases().contains(CASE_GONE), "删除后管理端主列表仍能看到案例");
        assertFalse(publicNews().contains(NEWS_GONE), "删除后公开新闻列表仍能看到已发布新闻");
        assertFalse(publicCases().contains(CASE_GONE), "删除后公开案例列表仍能看到已发布案例");
        assertTrue(adminNewsDeleted().contains(NEWS_GONE), "已删除视图里没有刚删的新闻");
        assertTrue(adminNewsDeleted().contains(NEWS_DRAFT), "已删除视图漏掉草稿新闻");
        assertTrue(adminCasesDeleted().contains(CASE_GONE), "已删除视图里没有刚删的案例");
        assertTrue(hasNewsTitle(newsId, NEWS_GONE), "软删除不应删掉译文行");
        assertTrue(hasCaseTitle(caseId, CASE_GONE), "软删除不应删掉译文行");
        assertTrue(adminGet("/api/admin/news/" + newsId).contains(NEWS_GONE), "恢复前管理端按 id 仍应能打开已删新闻");
        assertTrue(adminGet("/api/admin/cases/" + caseId).contains(CASE_GONE), "恢复前管理端按 id 仍应能打开已删案例");

        assertEquals(HttpStatus.OK, adminExchange(HttpMethod.DELETE, "/api/admin/news/" + newsId).getStatusCode());
        assertEquals(HttpStatus.OK, adminExchange(HttpMethod.DELETE, "/api/admin/cases/" + caseId).getStatusCode());
        assertTrue(adminNewsDeleted().contains(NEWS_GONE), "重复删除不应把记录从已删除视图拿掉");

        assertEquals(HttpStatus.OK, adminExchange(HttpMethod.POST, "/api/admin/news/" + newsId + "/restore").getStatusCode());
        assertEquals(HttpStatus.OK, adminExchange(HttpMethod.POST, "/api/admin/news/" + draftId + "/restore").getStatusCode());
        assertEquals(HttpStatus.OK, adminExchange(HttpMethod.POST, "/api/admin/cases/" + caseId + "/restore").getStatusCode());

        assertNull(newsRepository.findById(newsId).orElseThrow().getDeletedAt(), "恢复后新闻 deletedAt 应为空");
        assertNull(caseRepository.findById(caseId).orElseThrow().getDeletedAt(), "恢复后案例 deletedAt 应为空");
        assertTrue(publicNews().contains(NEWS_GONE), "已发布新闻恢复后应重新出现在公开列表");
        assertFalse(publicNews().contains(NEWS_DRAFT), "草稿恢复后仍不应出现在公开列表");
        assertTrue(publicCases().contains(CASE_GONE), "已发布案例恢复后应重新出现在公开列表");
        assertTrue(adminNews().contains(NEWS_GONE), "恢复后管理端主列表应看到新闻");
        assertTrue(adminNews().contains(NEWS_DRAFT), "恢复后管理端主列表应看到草稿");
        assertTrue(adminCases().contains(CASE_GONE), "恢复后管理端主列表应看到案例");
        assertFalse(adminNewsDeleted().contains(NEWS_GONE), "恢复后的新闻还留在已删除视图");
        assertFalse(adminCasesDeleted().contains(CASE_GONE), "恢复后的案例还留在已删除视图");

        assertEquals(HttpStatus.OK, adminExchange(HttpMethod.POST, "/api/admin/news/" + newsId + "/restore").getStatusCode());
        assertEquals(HttpStatus.OK, adminExchange(HttpMethod.POST, "/api/admin/cases/" + caseId + "/restore").getStatusCode());
        assertNull(newsRepository.findById(newsId).orElseThrow().getDeletedAt(), "重复恢复不应再写 deletedAt");
        assertTrue(publicNews().contains(NEWS_GONE), "重复恢复不应把已发布新闻再次从公开列表拿掉");
        assertEquals("PUBLISHED", newsRepository.findById(newsId).orElseThrow().getStatus(), "恢复不得改发布状态");
        assertEquals("DRAFT", newsRepository.findById(draftId).orElseThrow().getStatus(), "恢复草稿不得改成已发布");
    }

    private void clearDeleted(Long newsLiveId, Long newsGoneId, Long caseLiveId, Long caseGoneId) {
        NewsEntity liveNews = newsRepository.findById(newsLiveId).orElseThrow();
        NewsEntity goneNews = newsRepository.findById(newsGoneId).orElseThrow();
        liveNews.setDeletedAt(null);
        goneNews.setDeletedAt(null);
        newsRepository.save(liveNews);
        newsRepository.save(goneNews);
        CaseEntity liveCase = caseRepository.findById(caseLiveId).orElseThrow();
        CaseEntity goneCase = caseRepository.findById(caseGoneId).orElseThrow();
        liveCase.setDeletedAt(null);
        goneCase.setDeletedAt(null);
        caseRepository.save(liveCase);
        caseRepository.save(goneCase);
    }

    private void undelete(Long newsId, Long draftNewsId, Long caseId) {
        for (Long id : new Long[] {newsId, draftNewsId}) {
            NewsEntity news = newsRepository.findById(id).orElseThrow();
            news.setDeletedAt(null);
            newsRepository.save(news);
        }
        CaseEntity item = caseRepository.findById(caseId).orElseThrow();
        item.setDeletedAt(null);
        caseRepository.save(item);
    }

    private Long ensureDraftNews(String zhTitle) {
        return newsRepository.findAll().stream()
                .filter(n -> hasNewsTitle(n.getId(), zhTitle))
                .findFirst()
                .map(NewsEntity::getId)
                .orElseGet(() -> {
                    NewsEntity entity = new NewsEntity();
                    entity.setCategory("company");
                    entity.setStatus("DRAFT");
                    entity.setFeatured(false);
                    entity.setSortOrder(0);
                    entity.setVersion(0L);
                    entity.setCreatedAt(LocalDateTime.now());
                    NewsEntity saved = newsRepository.save(entity);
                    NewsTranslation translation = new NewsTranslation();
                    translation.setNews(saved);
                    translation.setLang("zh");
                    translation.setTitle(zhTitle);
                    translation.setContent("正文");
                    translation.setReviewStatus(ReviewStatus.REVIEWED);
                    newsTranslationRepository.save(translation);
                    return saved.getId();
                });
    }

    private void markDeleted(Long newsId, Long caseId) {
        NewsEntity news = newsRepository.findById(newsId).orElseThrow();
        news.setDeletedAt(LocalDateTime.now());
        newsRepository.save(news);
        CaseEntity item = caseRepository.findById(caseId).orElseThrow();
        item.setDeletedAt(LocalDateTime.now());
        caseRepository.save(item);
    }

    private Long ensureNews(String zhTitle, String category) {
        return newsRepository.findAll().stream()
                .filter(n -> hasNewsTitle(n.getId(), zhTitle))
                .findFirst()
                .map(NewsEntity::getId)
                .orElseGet(() -> {
                    NewsEntity entity = new NewsEntity();
                    entity.setCategory(category);
                    entity.setStatus("PUBLISHED");
                    entity.setFeatured(false);
                    entity.setSortOrder(0);
                    entity.setVersion(0L);
                    entity.setPublishedAt(LocalDateTime.now());
                    entity.setCreatedAt(LocalDateTime.now());
                    NewsEntity saved = newsRepository.save(entity);
                    NewsTranslation translation = new NewsTranslation();
                    translation.setNews(saved);
                    translation.setLang("zh");
                    translation.setTitle(zhTitle);
                    translation.setContent("正文");
                    translation.setReviewStatus(ReviewStatus.REVIEWED);
                    newsTranslationRepository.save(translation);
                    return saved.getId();
                });
    }

    private Long ensureCase(String zhTitle, String sector) {
        return caseRepository.findAll().stream()
                .filter(c -> hasCaseTitle(c.getId(), zhTitle))
                .findFirst()
                .map(CaseEntity::getId)
                .orElseGet(() -> {
                    CaseEntity entity = new CaseEntity();
                    entity.setSector(sector);
                    entity.setStatus("PUBLISHED");
                    entity.setSortOrder(0);
                    entity.setVersion(0L);
                    entity.setCreatedAt(LocalDateTime.now());
                    CaseEntity saved = caseRepository.save(entity);
                    CaseTranslation translation = new CaseTranslation();
                    translation.setCaseEntity(saved);
                    translation.setLang("zh");
                    translation.setTitle(zhTitle);
                    translation.setDescription("描述");
                    translation.setReviewStatus(ReviewStatus.REVIEWED);
                    caseTranslationRepository.save(translation);
                    return saved.getId();
                });
    }

    private boolean hasNewsTitle(Long newsId, String title) {
        return newsTranslationRepository.findByNewsId(newsId).stream()
                .anyMatch(t -> "zh".equals(t.getLang()) && title.equals(t.getTitle()));
    }

    private boolean hasCaseTitle(Long caseId, String title) {
        return caseTranslationRepository.findByCaseId(caseId).stream()
                .anyMatch(t -> "zh".equals(t.getLang()) && title.equals(t.getTitle()));
    }

    private String publicNews() {
        return rest.getForObject("/api/public/news?size=200", String.class);
    }

    private String publicNewsCategory() {
        return rest.getForObject("/api/public/news?category=softdel-news&size=200", String.class);
    }

    private String publicNewsCategories() {
        return rest.getForObject("/api/public/news/categories", String.class);
    }

    private String publicCases() {
        return rest.getForObject("/api/public/cases?size=200", String.class);
    }

    private String publicCaseSector() {
        return rest.getForObject("/api/public/cases?sector=softdel-sector&size=200", String.class);
    }

    private String publicCaseSectors() {
        return rest.getForObject("/api/public/cases/sectors", String.class);
    }

    private String adminNews() {
        return adminGet("/api/admin/news?size=200");
    }

    private String adminCases() {
        return adminGet("/api/admin/cases?size=200");
    }

    private String adminNewsDeleted() {
        return adminGet("/api/admin/news/deleted?size=200");
    }

    private String adminCasesDeleted() {
        return adminGet("/api/admin/cases/deleted?size=200");
    }

    private ResponseEntity<String> adminExchange(HttpMethod method, String url) {
        HttpHeaders headers = bearer(token(ADMIN_EMAIL, "ADMIN", 0, Duration.ofHours(1)));
        return rest.exchange(url, method, new HttpEntity<>(headers), String.class);
    }

    private String adminGet(String url) {
        HttpHeaders headers = bearer(token(ADMIN_EMAIL, "ADMIN", 0, Duration.ofHours(1)));
        ResponseEntity<String> resp = rest.exchange(url, HttpMethod.GET, new HttpEntity<>(headers), String.class);
        assertEquals(HttpStatus.OK, resp.getStatusCode(), "管理端请求失败：" + url + " body=" + resp.getBody());
        return resp.getBody();
    }
}
