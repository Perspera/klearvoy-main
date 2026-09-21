package com.klearvoy.translation;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.dto.response.TranslationGenerationResponse;
import com.klearvoy.entity.Product;
import com.klearvoy.entity.ProductTranslation;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.exception.TranslationInProgressException;
import com.klearvoy.exception.TranslationNotConfiguredException;
import com.klearvoy.repository.CaseRepository;
import com.klearvoy.repository.CaseTranslationRepository;
import com.klearvoy.repository.NewsRepository;
import com.klearvoy.repository.NewsTranslationRepository;
import com.klearvoy.repository.ProductRepository;
import com.klearvoy.repository.ProductTranslationRepository;
import com.klearvoy.repository.SeriesRepository;
import com.klearvoy.repository.SeriesTranslationRepository;
import com.klearvoy.service.OperationLogService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * {@link TranslationGenerationService} 的编排语义（Mockito 单测）。
 *
 * <p>重点覆盖设计文档 §4.3 / §7 里最容易埋 bug 的几条：
 * <ul>
 *   <li><b>只写 draft、绝不覆盖 reviewed</b>：目标语言排除 reviewed（provider 请求里就不含它），
 *       且落库处第二道防线跳过 reviewed 行；</li>
 *   <li><b>部分成功落库</b>：有效语言落库、失败语言进 failed；</li>
 *   <li><b>per-entity 在途锁</b>：同实体并发生成 → 409；</li>
 *   <li>未启用 → 503；未知实体 → 400；实体不存在 → 404；缺 zh/en 源 → 400。</li>
 * </ul>
 *
 * <p>用真实 {@link TranslationResponseValidator} + 真实 {@link TranslationProperties}，
 * provider 与仓储用 mock——这样校验逻辑不被桩掉，测的是真实编排。
 */
class TranslationGenerationServiceTest {

    private ProductRepository productRepository;
    private ProductTranslationRepository productTranslationRepository;
    private SeriesRepository seriesRepository;
    private SeriesTranslationRepository seriesTranslationRepository;
    private NewsRepository newsRepository;
    private NewsTranslationRepository newsTranslationRepository;
    private CaseRepository caseRepository;
    private CaseTranslationRepository caseTranslationRepository;
    private OperationLogService logService;

    private TranslationProperties properties;
    private TranslationProvider provider;

    private TranslationGenerationService service;

    @BeforeEach
    void setUp() {
        productRepository = mock(ProductRepository.class);
        productTranslationRepository = mock(ProductTranslationRepository.class);
        seriesRepository = mock(SeriesRepository.class);
        seriesTranslationRepository = mock(SeriesTranslationRepository.class);
        newsRepository = mock(NewsRepository.class);
        newsTranslationRepository = mock(NewsTranslationRepository.class);
        caseRepository = mock(CaseRepository.class);
        caseTranslationRepository = mock(CaseTranslationRepository.class);
        logService = mock(OperationLogService.class);

        properties = new TranslationProperties();
        properties.setEnabled(true);
        properties.setProvider("openai-compatible");

        provider = mock(TranslationProvider.class);
        when(provider.name()).thenReturn("openai-compatible");

        service = new TranslationGenerationService(provider, properties,
                new TranslationResponseValidator(),
                productRepository, productTranslationRepository,
                seriesRepository, seriesTranslationRepository,
                newsRepository, newsTranslationRepository,
                caseRepository, caseTranslationRepository,
                logService);
    }

    // ==================== 夹具 ====================

    private static Product product(Long id) {
        Product p = new Product();
        p.setId(id);
        p.setCompanyCode("P-" + id);
        return p;
    }

    private static ProductTranslation row(Long productId, String lang, String name, ReviewStatus status) {
        ProductTranslation t = new ProductTranslation();
        Product owner = new Product();
        owner.setId(productId);
        t.setProduct(owner);
        t.setLang(lang);
        t.setName(name);
        t.setReviewStatus(status);
        return t;
    }

    /** provider 返回给定语言的合法 name（description 空）。 */
    private static TranslationResult resultFor(String... langs) {
        Map<String, Map<String, Object>> translations = new LinkedHashMap<>();
        for (String lang : langs) {
            Map<String, Object> fields = new LinkedHashMap<>();
            fields.put("name", "translated-" + lang);
            translations.put(lang, fields);
        }
        return new TranslationResult(translations, new Usage(1, 2, 3, "deepseek-chat", "openai-compatible"));
    }

    // ==================== 未启用 / 未知实体 / 不存在 ====================

    @Test
    @DisplayName("enabled=false → TranslationNotConfiguredException（→ 503），不碰 provider")
    void disabledThrows503() {
        properties.setEnabled(false);

        assertThrows(TranslationNotConfiguredException.class,
                () -> service.generate("product", 1L, false));
        verify(provider, never()).translate(any());
    }

    @Test
    @DisplayName("未知 entityType → BusinessException（→ 400）")
    void unknownEntityTypeThrows400() {
        assertThrows(BusinessException.class, () -> service.generate("unknown", 1L, false));
    }

    @Test
    @DisplayName("实体不存在 → ResourceNotFoundException（→ 404）")
    void entityNotFoundThrows404() {
        when(productRepository.findById(99L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> service.generate("product", 99L, false));
    }

    @Test
    @DisplayName("缺 zh/en 源文本 → BusinessException（→ 400），不调 provider")
    void missingSourceThrows400() {
        when(productRepository.findById(1L)).thenReturn(Optional.of(product(1L)));
        // 只有 ru 行（且非 zh/en）→ 没有可用源
        when(productTranslationRepository.findByProductId(1L))
                .thenReturn(new ArrayList<>(List.of(row(1L, "ru", "ручка", ReviewStatus.DRAFT))));

        assertThrows(BusinessException.class, () -> service.generate("product", 1L, false));
        verify(provider, never()).translate(any());
    }

    // ==================== 只写 draft ====================

    @Test
    @DisplayName("机翻结果一律落成 draft（新行）")
    void generatedRowsAreDraft() {
        when(productRepository.findById(1L)).thenReturn(Optional.of(product(1L)));
        when(productTranslationRepository.findByProductId(1L)).thenReturn(new ArrayList<>(List.of(
                row(1L, "zh", "1条形拉手", ReviewStatus.REVIEWED),
                row(1L, "en", "1-Bar Handle", ReviewStatus.REVIEWED))));
        when(productRepository.getReferenceById(1L)).thenReturn(product(1L));
        when(provider.translate(any())).thenReturn(resultFor("ru", "es"));

        TranslationGenerationResponse resp = service.generate("product", 1L, false);

        assertEquals(2, resp.getGenerated().size());
        assertTrue(resp.getGenerated().containsKey("ru"));

        ArgumentCaptor<ProductTranslation> captor = ArgumentCaptor.forClass(ProductTranslation.class);
        verify(productTranslationRepository, atLeastOnce()).save(captor.capture());
        for (ProductTranslation saved : captor.getAllValues()) {
            assertEquals(ReviewStatus.DRAFT, saved.getReviewStatus(),
                    "机翻落库的行必须是 draft（待校对）");
        }
    }

    // ==================== 绝不覆盖 reviewed ====================

    @Test
    @DisplayName("目标语言排除 reviewed：provider 请求里不含已校对语言，且 reviewed 语言进 skippedReviewed")
    void providerRequestExcludesReviewedLanguages() {
        when(productRepository.findById(1L)).thenReturn(Optional.of(product(1L)));
        when(productTranslationRepository.findByProductId(1L)).thenReturn(new ArrayList<>(List.of(
                row(1L, "zh", "1条形拉手", ReviewStatus.REVIEWED),
                row(1L, "en", "1-Bar Handle", ReviewStatus.REVIEWED),   // 非源语言，已校对 → 应跳过
                row(1L, "ru", "Ручка", ReviewStatus.REVIEWED))));         // 已校对 → 应跳过
        when(productRepository.getReferenceById(1L)).thenReturn(product(1L));
        when(provider.translate(any())).thenReturn(resultFor("es", "pt"));

        TranslationGenerationResponse resp = service.generate("product", 1L, false);

        ArgumentCaptor<TranslationRequest> reqCaptor = ArgumentCaptor.forClass(TranslationRequest.class);
        verify(provider).translate(reqCaptor.capture());
        List<String> targets = reqCaptor.getValue().targetLangs();
        assertFalse(targets.contains("en"), "已校对语言不得进入目标（否则白烧 token 且有覆盖风险）");
        assertFalse(targets.contains("ru"), "已校对语言不得进入目标");
        assertEquals("zh", reqCaptor.getValue().sourceLang());

        assertTrue(resp.getSkippedReviewed().contains("en"));
        assertTrue(resp.getSkippedReviewed().contains("ru"));
        assertFalse(resp.getGenerated().containsKey("ru"));
    }

    @Test
    @DisplayName("第二道防线：即便 valid 里混入 reviewed 行，落库也**跳过不覆盖**（变异测试接缝）")
    void persistNeverOverwritesReviewedRow() {
        when(productTranslationRepository.findByProductId(1L)).thenReturn(new ArrayList<>(List.of(
                row(1L, "ru", "人工已校对的内容", ReviewStatus.REVIEWED))));
        when(productRepository.getReferenceById(1L)).thenReturn(product(1L));

        Map<String, Map<String, String>> valid = new LinkedHashMap<>();
        valid.put("ru", Map.of("name", "机翻想覆盖的内容"));

        service.persistAll(TranslationEntityType.PRODUCT, 1L, valid);

        // 关键断言：reviewed 行**一次都没被 save**（否则就是机翻冲掉了人工校对内容）。
        verify(productTranslationRepository, never()).save(any());
    }

    @Test
    @DisplayName("第二道防线不误伤：draft 行仍会被机翻覆盖（正常重译）")
    void persistStillOverwritesDraftRow() {
        ProductTranslation draft = row(1L, "ru", "旧草稿", ReviewStatus.DRAFT);
        when(productTranslationRepository.findByProductId(1L)).thenReturn(new ArrayList<>(List.of(draft)));
        when(productRepository.getReferenceById(1L)).thenReturn(product(1L));

        Map<String, Map<String, String>> valid = new LinkedHashMap<>();
        valid.put("ru", Map.of("name", "新草稿"));

        service.persistAll(TranslationEntityType.PRODUCT, 1L, valid);

        ArgumentCaptor<ProductTranslation> captor = ArgumentCaptor.forClass(ProductTranslation.class);
        verify(productTranslationRepository).save(captor.capture());
        assertEquals("新草稿", captor.getValue().getName());
        assertEquals(ReviewStatus.DRAFT, captor.getValue().getReviewStatus());
    }

    // ==================== 部分成功 ====================

    @Test
    @DisplayName("部分成功落库：有效语言写库、缺失语言进 failed，不整批失败")
    void partialSuccessPersistsValidOnly() {
        when(productRepository.findById(1L)).thenReturn(Optional.of(product(1L)));
        when(productTranslationRepository.findByProductId(1L)).thenReturn(new ArrayList<>(List.of(
                row(1L, "zh", "1条形拉手", ReviewStatus.REVIEWED))));
        when(productRepository.getReferenceById(1L)).thenReturn(product(1L));
        // 目标 8 种，但模型只回了 ru 一种 → ru 成功、其余 7 种 failed
        when(provider.translate(any())).thenReturn(resultFor("ru"));

        TranslationGenerationResponse resp = service.generate("product", 1L, false);

        assertEquals(1, resp.getGenerated().size());
        assertTrue(resp.getGenerated().containsKey("ru"));
        assertEquals(8, resp.getFailed().size(), "未返回的语言应逐条记 failed（9 个目标语言里只回了 ru）");
        assertEquals("模型未返回该语言", resp.getFailed().get("es"));

        ArgumentCaptor<ProductTranslation> captor = ArgumentCaptor.forClass(ProductTranslation.class);
        verify(productTranslationRepository, atLeastOnce()).save(captor.capture());
        assertEquals(1, captor.getAllValues().size(), "只应落库 ru 这一行");
        assertEquals("ru", captor.getAllValues().get(0).getLang());
    }

    // ==================== 全部已校对 → 空结果 ====================

    @Test
    @DisplayName("所有非源语言都已校对 → 空 generated、provider 不被调用")
    void allReviewedReturnsEmptyWithoutCallingProvider() {
        List<ProductTranslation> rows = new ArrayList<>();
        rows.add(row(1L, "zh", "中文", ReviewStatus.REVIEWED));
        for (String lang : com.klearvoy.common.SupportedLangs.ORDERED) {
            if (!"zh".equals(lang)) {
                rows.add(row(1L, lang, "n-" + lang, ReviewStatus.REVIEWED));
            }
        }
        when(productRepository.findById(1L)).thenReturn(Optional.of(product(1L)));
        when(productTranslationRepository.findByProductId(1L)).thenReturn(rows);

        TranslationGenerationResponse resp = service.generate("product", 1L, false);

        assertTrue(resp.getGenerated().isEmpty());
        assertEquals(9, resp.getSkippedReviewed().size());
        assertTrue(resp.getFailed().isEmpty());
        verify(provider, never()).translate(any());
    }

    // ==================== 并发（per-entity 在途锁）====================

    @Test
    @DisplayName("同实体并发生成 → 第二个请求 409（TranslationInProgressException）")
    void concurrentGenerateOnSameEntityThrows409() throws Exception {
        BlockingProvider blocking = new BlockingProvider();
        TranslationGenerationService concurrentService = new TranslationGenerationService(blocking, properties,
                new TranslationResponseValidator(),
                productRepository, productTranslationRepository,
                seriesRepository, seriesTranslationRepository,
                newsRepository, newsTranslationRepository,
                caseRepository, caseTranslationRepository,
                logService);

        when(productRepository.findById(1L)).thenReturn(Optional.of(product(1L)));
        when(productTranslationRepository.findByProductId(1L)).thenReturn(new ArrayList<>(List.of(
                row(1L, "zh", "中文", ReviewStatus.REVIEWED))));
        when(productRepository.getReferenceById(1L)).thenReturn(product(1L));

        Thread first = new Thread(() -> concurrentService.generate("product", 1L, false));
        first.start();
        assertTrue(blocking.entered.await(5, TimeUnit.SECONDS), "第一次调用应已进入 provider");

        // 此时锁被持有 → 第二次调用立即 409
        assertThrows(TranslationInProgressException.class,
                () -> concurrentService.generate("product", 1L, false));

        blocking.release.countDown();
        first.join(5000);
        assertFalse(first.isAlive(), "第一次调用应在释放后结束");

        // 锁已释放：再次调用不再 409
        blocking.release.countDown();
        assertNotNull(concurrentService.generate("product", 1L, false));
    }

    // ==================== 校对 ====================

    @Test
    @DisplayName("校对：approved=true → reviewed；approved=false → draft")
    void reviewFlipsStatusBothWays() {
        ProductTranslation ru = row(1L, "ru", "Ручка", ReviewStatus.DRAFT);
        when(productRepository.findById(1L)).thenReturn(Optional.of(product(1L)));
        when(productTranslationRepository.findByProductId(1L)).thenReturn(new ArrayList<>(List.of(ru)));

        service.review("product", 1L, "ru", true);
        assertEquals(ReviewStatus.REVIEWED, ru.getReviewStatus());

        service.review("product", 1L, "ru", false);
        assertEquals(ReviewStatus.DRAFT, ru.getReviewStatus());
    }

    @Test
    @DisplayName("校对：不支持的语言码 → 400")
    void reviewRejectsUnsupportedLang() {
        assertThrows(BusinessException.class, () -> service.review("product", 1L, "xx", true));
    }

    @Test
    @DisplayName("校对：该语言行不存在 → 404")
    void reviewMissingRowThrows404() {
        when(productRepository.findById(1L)).thenReturn(Optional.of(product(1L)));
        when(productTranslationRepository.findByProductId(1L)).thenReturn(new ArrayList<>(List.of(
                row(1L, "zh", "中文", ReviewStatus.REVIEWED))));

        assertThrows(ResourceNotFoundException.class, () -> service.review("product", 1L, "ru", true));
    }

    /** 阻塞型 provider：用于制造"同一实体并发生成"的场景。 */
    private static final class BlockingProvider implements TranslationProvider {
        final CountDownLatch entered = new CountDownLatch(1);
        final CountDownLatch release = new CountDownLatch(1);

        @Override
        public String name() {
            return "blocking";
        }

        @Override
        public TranslationResult translate(TranslationRequest request) {
            entered.countDown();
            try {
                release.await(5, TimeUnit.SECONDS);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            Map<String, Map<String, Object>> translations = new LinkedHashMap<>();
            for (String lang : request.targetLangs()) {
                Map<String, Object> fields = new LinkedHashMap<>();
                fields.put("name", "t-" + lang);
                translations.put(lang, fields);
            }
            return new TranslationResult(translations, Usage.empty("blocking"));
        }
    }
}
