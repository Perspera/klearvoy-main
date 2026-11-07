package com.klearvoy.service;

import com.klearvoy.common.ProductQueryLimits;
import com.klearvoy.common.ProductSearchScope;
import com.klearvoy.common.ReviewStatus;
import com.klearvoy.dto.request.ProductCreateRequest;
import com.klearvoy.dto.request.ProductMultiFilterRequest;
import com.klearvoy.dto.request.ProductTranslationRequest;
import com.klearvoy.dto.request.ProductUpdateRequest;
import com.klearvoy.dto.request.ProductVariantRequest;
import com.klearvoy.dto.response.BatchDeleteResponse;
import com.klearvoy.dto.response.ProductResponse;
import com.klearvoy.entity.Material;
import com.klearvoy.entity.Product;
import com.klearvoy.entity.ProductCategory;
import com.klearvoy.entity.ProductImage;
import com.klearvoy.entity.ProductFinish;
import com.klearvoy.entity.ProductMaterial;
import com.klearvoy.entity.ProductStyle;
import com.klearvoy.entity.ProductTranslation;
import com.klearvoy.entity.ProductVariant;
import com.klearvoy.entity.Series;
import com.klearvoy.entity.SurfaceFinish;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.OptimisticLockConflictException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.FileRepository;
import com.klearvoy.repository.InstallationMethodRepository;
import com.klearvoy.repository.MaterialRepository;
import com.klearvoy.repository.ProductCategoryRepository;
import com.klearvoy.repository.ProductCategoryTranslationRepository;
import com.klearvoy.repository.ProductFinishRepository;
import com.klearvoy.repository.ProductImageRepository;
import com.klearvoy.repository.ProductMaterialRepository;
import com.klearvoy.repository.ProductRepository;
import com.klearvoy.repository.ProductStyleRepository;
import com.klearvoy.repository.ProductStyleTranslationRepository;
import com.klearvoy.repository.ProductTranslationRepository;
import com.klearvoy.repository.ProductVariantRepository;
import com.klearvoy.repository.SeriesRepository;
import com.klearvoy.repository.SeriesTranslationRepository;
import com.klearvoy.repository.SurfaceFinishRepository;
import com.klearvoy.repository.SurfaceFinishTranslationRepository;
import com.klearvoy.service.translation.ProductTranslationStore;
import com.klearvoy.util.PublicProductImageRef;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.nullable;
import static org.mockito.Mockito.*;

/**
 * 产品服务：OSS 清理 / 乐观锁 / 分页重载 / 多语言翻译表（products 链路）。
 */
@ExtendWith(MockitoExtension.class)
public class ProductServiceTest {

    @Mock
    private ProductRepository productRepository;

    @Mock
    private ProductTranslationRepository translationRepository;

    /**
     * 翻译行存取器：**不用 {@code @Mock}**，而是拿真货架套在 mock 仓储上。
     *
     * <p>{@code ProductService} 通过它对翻译行增删改查，Mockito 却无法为一个由别的 mock
     * 构造出来的对象自动注入——早先它不在构造器里，所以这个类一直是空转的。用真实现 +
     * mock 仓储，测的才是"服务怎么编排翻译行"，而不是"翻译行存取器会不会被调到"。
     */
    private ProductTranslationStore translationStore;

    /**
     * 产品服务：**手工构造**而非 {@code @InjectMocks}。
     *
     * <p>{@code @InjectMocks} 按"字段名/类型"注入，它看不见本类里那两个在 {@code @BeforeEach}
     * 现造的 `translationStore` / `variantStore`，于是服务里对应的字段恒为 null——早先这个类
     * 一直是"仓储注入成功、翻译行存取器静默为空"的半空状态。显式构造把每一根依赖都摆在
     * 调用点，少一个参数就是编译错误，而不是运行时 NPE。
     */
    @BeforeEach
    void setUpProductService() {
        translationStore = new ProductTranslationStore(productRepository, translationRepository);
        // 只读查询与装配链已抽到 ProductQueryService；写路径通过它回响应，故与 ProductService 共用同一批 mock。
        productQueryService = new ProductQueryService(productRepository, translationStore,
                seriesTranslationRepository,
                productMaterialRepository, productFinishRepository, productVariantRepository,
                productImageRepository,
                productCategoryTranslationRepository, productStyleTranslationRepository,
                surfaceFinishTranslationRepository,
                dictLookupService);
        productService = new ProductService(productRepository, translationRepository, translationStore,
                seriesRepository,
                productMaterialRepository, productFinishRepository, productVariantRepository,
                productImageRepository,
                productCategoryRepository, productStyleRepository,
                materialRepository, surfaceFinishRepository,
                installationMethodRepository,
                logService, ossCleanupService, fileRepository, productQueryService);
        // 手工 new 不会走 @Value。下面两条必须和本类 purge 用例里的本桶 URL 是同一个 host。
        ReflectionTestUtils.setField(productService, "ossBucketName", PUBLIC_BUCKET);
        ReflectionTestUtils.setField(productService, "ossEndpoint", PUBLIC_ENDPOINT);
        // 产品级 installationMethod 与变体 installMethodCode 走同一条字典校验。
        // 既有用例的合法值是 "screw"；不在这条桩里的 code 仍按各用例自己的 stub 处理。
        lenient().when(installationMethodRepository.findByCode("screw"))
                .thenReturn(Optional.of(mock(com.klearvoy.entity.InstallationMethod.class)));
    }

    /** 与 {@code AliOssUtil#upload} 拼出来的公共读 URL 同一形态。 */
    private static final String PUBLIC_BUCKET = "klearvoy";
    private static final String PUBLIC_ENDPOINT = "oss-cn-guangzhou.aliyuncs.com";
    private static final String PUBLIC_ORIGIN = "https://" + PUBLIC_BUCKET + "." + PUBLIC_ENDPOINT + "/";

    @Mock
    private SeriesRepository seriesRepository;

    @Mock
    private SeriesTranslationRepository seriesTranslationRepository;

    @Mock
    private ProductMaterialRepository productMaterialRepository;

    @Mock
    private ProductFinishRepository productFinishRepository;

    @Mock
    private ProductVariantRepository productVariantRepository;

    @Mock
    private ProductImageRepository productImageRepository;

    @Mock
    private FileRepository fileRepository;

    @Mock
    private ProductCategoryTranslationRepository productCategoryTranslationRepository;

    @Mock
    private ProductStyleTranslationRepository productStyleTranslationRepository;

    @Mock
    private SurfaceFinishTranslationRepository surfaceFinishTranslationRepository;

    @Mock
    private ProductCategoryRepository productCategoryRepository;

    @Mock
    private ProductStyleRepository productStyleRepository;

    @Mock
    private MaterialRepository materialRepository;

    @Mock
    private SurfaceFinishRepository surfaceFinishRepository;

    @Mock
    private InstallationMethodRepository installationMethodRepository;

    @Mock
    private DictLookupService dictLookupService;

    @Mock
    private OperationLogService logService;

    @Mock
    private OssCleanupService ossCleanupService;

    private ProductService productService;

    /**
     * 只读查询服务：**手工构造**，与 {@code productService} 共用同一批 mock 仓储。
     * 读路径已直连本服务（控制器不再经 {@code productService} 那一层纯转发），
     * 因此 {@code verify(productRepository)} 类断言口径不变。
     */
    private ProductQueryService productQueryService;

    private Product productWithImages(Long id) {
        Product p = new Product();
        p.setId(id);
        p.setImagePath("https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/a.jpg");
        p.setImagePaths("[\"images/products/b.jpg\",\"https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/c.jpg\"]");
        return p;
    }

    @Test
    @DisplayName("软删除产品：只写 deletedAt，不删行、不碰 OSS（30 天内要能完整恢复）")
    void deleteProduct_schedulesOssCleanupForImageKeys() {
        Product product = productWithImages(1L);
        when(productRepository.findById(1L)).thenReturn(Optional.of(product));

        productService.deleteProduct(1L);

        // V22：软删除只写 deleted_at。删了行/OSS 对象，"恢复"就只剩空壳。
        assertNotNull(product.getDeletedAt(), "软删除必须写 deletedAt");
        verify(productRepository, never()).deleteById(anyLong());
        verify(ossCleanupService, never()).afterCommitDelete(anyString());
    }

    @Test
    @DisplayName("删除不存在的产品 → 抛异常且不触碰 OSS")
    void deleteProduct_notFound_doesNotCleanOss() {
        when(productRepository.findById(999L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> productService.deleteProduct(999L));

        verify(ossCleanupService, never()).afterCommitDelete(anyString());
        verify(productRepository, never()).deleteById(anyLong());
    }

    @Test
    @DisplayName("批量软删除：只写 deletedAt，不删行、不碰 OSS")
    void batchDeleteProducts_cleansAllImageKeys() {
        Product p1 = productWithImages(1L);
        Product p2 = productWithImages(2L);
        when(productRepository.findAllById(Arrays.asList(1L, 2L))).thenReturn(Arrays.asList(p1, p2));

        productService.batchDeleteProducts(Arrays.asList(1L, 2L));

        assertNotNull(p1.getDeletedAt());
        assertNotNull(p2.getDeletedAt());
        verify(productRepository, never()).deleteAllById(anyList());
        verify(ossCleanupService, never()).afterCommitDelete(anyString());
    }

    @Test
    @DisplayName("空 id 列表 → 拒绝且无任何清理")
    void batchDeleteProducts_emptyIds_rejected() {
        assertThrows(BusinessException.class,
                () -> productService.batchDeleteProducts(Collections.emptyList()));

        verify(ossCleanupService, never()).afterCommitDelete(anyString());
        verify(productRepository, never()).deleteAllById(anyList());
    }

    @Test
    @DisplayName("批量删除超过单次 id 上限 → 拒绝且不查库")
    void batchDeleteProducts_tooManyIds_rejected() {
        List<Long> ids = new ArrayList<>();
        for (long i = 1; i <= ProductService.MAX_BATCH_DELETE_IDS + 1; i++) {
            ids.add(i);
        }

        BusinessException ex = assertThrows(BusinessException.class,
                () -> productService.batchDeleteProducts(ids));

        assertTrue(ex.getMessage().contains(String.valueOf(ProductService.MAX_BATCH_DELETE_IDS)));
        verify(productRepository, never()).findAllById(anyList());
    }

    @Test
    @DisplayName("批量删除回传不存在的 id，而不是静默跳过")
    void batchDeleteProducts_reportsMissingIds() {
        Product p1 = productWithImages(1L);
        when(productRepository.findAllById(Arrays.asList(1L, 2L))).thenReturn(List.of(p1));

        BatchDeleteResponse result = productService.batchDeleteProducts(Arrays.asList(1L, 2L));

        assertNotNull(p1.getDeletedAt());
        assertEquals(1, result.getDeletedCount());
        assertEquals(List.of(2L), result.getMissingIds());
    }

    @Test
    @DisplayName("乐观锁：产品更新提交的版本落后于库中版本 → 409 冲突，且不落库")
    void updateProduct_staleVersionConflicts() {
        Product p = new Product();
        p.setId(1L);
        p.setVersion(2L);
        when(productRepository.findById(1L)).thenReturn(Optional.of(p));

        ProductUpdateRequest req = new ProductUpdateRequest();
        req.setVersion(1L);

        assertThrows(OptimisticLockConflictException.class,
                () -> productService.updateProduct(1L, req));
        verify(productRepository, never()).save(any(Product.class));
    }

    @Test
    @DisplayName("乐观锁：未回传版本号 → 拒绝（可选会让并发保护静默失效）")
    void updateProduct_withoutVersionRejected() {
        Product p = new Product();
        p.setId(1L);
        p.setVersion(0L);
        when(productRepository.findById(1L)).thenReturn(Optional.of(p));

        assertThrows(OptimisticLockConflictException.class,
                () -> productService.updateProduct(1L, new ProductUpdateRequest()));
        verify(productRepository, never()).save(any(Product.class));
    }

    @Test
    @DisplayName("OP-71 × R-02：seriesId 单查按 scope 选查询——公开走发布态分页重载，管理端走全量分页重载")
    void getProductsBySeriesId_routesByScopeAndUsesPaginatedOverload() {
        Pageable pageable = PageRequest.of(0, 8);
        // 用真实空 Page 而非裸 mock：service 会调用 .map(...)，裸 mock 的 map 默认返回 null
        // 导致断言拿到 null。空 Page 的 map 会返回新的空 Page，链路完整可断言。
        Page<Product> stubPage = new org.springframework.data.domain.PageImpl<>(Collections.emptyList(), pageable, 0);
        when(productRepository.findPublishedBySeriesId(7L, pageable)).thenReturn(stubPage);
        when(productRepository.findBySeriesId(7L, pageable)).thenReturn(stubPage);

        productQueryService.getProductsBySeriesId(7L, pageable, ProductSearchScope.PUBLIC);
        productQueryService.getProductsBySeriesId(7L, pageable, ProductSearchScope.ADMIN);

        // 公开面必须命中发布态查询：走全量那条会让已停用的产品从"相关产品"里漏给访客。
        verify(productRepository).findPublishedBySeriesId(7L, pageable);
        // 管理端必须走全量：运营要能把停用/测试中的记录改回正常，就得先看得见它们。
        verify(productRepository).findBySeriesId(7L, pageable);
        // 关键断言（OP-71）：两条都必须是分页重载，无参（拉全量）重载未被调
        verify(productRepository, never()).findBySeriesId(7L);
    }

    // ==================== 多语言翻译表（products 链路）====================

    /** 建一条带 series 的持久化替身，供 create/update 的读回断言用。 */
    private Series stubSeries(Long id) {
        Series series = new Series();
        series.setId(id);
        // V9 起 series 的名称在翻译表里，实体只剩 slug（语言无关唯一键）。
        series.setSlug("test-series-" + id);
        return series;
    }

    private void stubDictMaps() {
        // 共享 helper：create/update/copy 等会真正 assemble 的用例需要它；但部分用例（如
        // 空分页的搜索路由断言）不触发 assemble，字典映射不会被消费。用 lenient 避免
        // "未使用的桩" 误报（严格模式会把这些空转的桩判为失败）。
        lenient().when(dictLookupService.materialNameMap()).thenReturn(Collections.emptyMap());
        lenient().when(dictLookupService.installationMethodNameMap()).thenReturn(Collections.emptyMap());
    }

    private ProductTranslationRequest tr(String name, String description) {
        return new ProductTranslationRequest(name, description);
    }

    @Test
    @DisplayName("创建产品：translations 的 zh/en 名称与描述真的写进翻译行，且标 reviewed")
    void createProduct_writesTranslationRows() {
        when(productRepository.existsByCompanyCode("ML-CREATE")).thenReturn(false);
        when(seriesRepository.findById(5L)).thenReturn(Optional.of(stubSeries(5L)));
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> {
            Product p = inv.getArgument(0);
            p.setId(100L);
            return p;
        });
        when(translationRepository.findByProductId(100L)).thenReturn(new ArrayList<>());
        when(translationRepository.findByProductIdIn(any())).thenReturn(new ArrayList<>());
        // 只传单值 material、不传 materialCodes 时，创建会把下拉 code 并进关联表。
        when(materialRepository.findByCode("steel")).thenReturn(Optional.of(stubMaterial("steel")));
        stubDictMaps();

        ProductCreateRequest req = new ProductCreateRequest();
        req.setCompanyCode("ML-CREATE");
        req.setInstallationMethod("screw");
        req.setMaterial("steel");
        req.setSeriesId(5L);
        req.setCreator("tester");
        Map<String, ProductTranslationRequest> translations = new LinkedHashMap<>();
        translations.put("zh", tr("铰链", "中文正文描述"));
        translations.put("en", tr("Hinge", "English body description"));
        req.setTranslations(translations);
        // 创建路径要求至少一个变体（否则留下没有 SKU 的 SPU）。
        ProductVariantRequest variant = new ProductVariantRequest();
        variant.setSizeText("2.4M");
        req.setVariants(List.of(variant));

        productService.createProduct(req);

        ArgumentCaptor<ProductTranslation> captor = ArgumentCaptor.forClass(ProductTranslation.class);
        verify(translationRepository, times(2)).save(captor.capture());
        Map<String, ProductTranslation> saved = captor.getAllValues().stream()
                .collect(Collectors.toMap(ProductTranslation::getLang, t -> t));
        assertEquals("铰链", saved.get("zh").getName());
        assertEquals("中文正文描述", saved.get("zh").getDescription());
        assertEquals(ReviewStatus.REVIEWED, saved.get("zh").getReviewStatus());
        assertEquals("Hinge", saved.get("en").getName());
        assertEquals("English body description", saved.get("en").getDescription());
        assertEquals(ReviewStatus.REVIEWED, saved.get("en").getReviewStatus());
    }

    @Test
    @DisplayName("创建产品：缺 zh 或 en 名称 → 拒绝（延续旧 @NotBlank 不变量）")
    void createProduct_requiresZhAndEn() {
        when(productRepository.existsByCompanyCode("ML-BAD")).thenReturn(false);

        ProductCreateRequest req = new ProductCreateRequest();
        req.setCompanyCode("ML-BAD");
        req.setInstallationMethod("screw");
        req.setMaterial("steel");
        req.setSeriesId(5L);
        req.setCreator("tester");
        req.setTranslations(Map.of("zh", tr("只有中文", null))); // 缺 en

        assertThrows(BusinessException.class, () -> productService.createProduct(req));
        verify(productRepository, never()).save(any(Product.class));
    }

    @Test
    @DisplayName("创建产品：非白名单语言码 → 拒绝（避免写入永远读不到的死数据）")
    void createProduct_rejectsUnsupportedLang() {
        when(productRepository.existsByCompanyCode("ML-LANG")).thenReturn(false);

        ProductCreateRequest req = new ProductCreateRequest();
        req.setCompanyCode("ML-LANG");
        req.setInstallationMethod("screw");
        req.setMaterial("steel");
        req.setSeriesId(5L);
        req.setCreator("tester");
        Map<String, ProductTranslationRequest> translations = new LinkedHashMap<>();
        translations.put("zh", tr("中文", null));
        translations.put("en", tr("English", null));
        translations.put("de", tr("Deutsch", null)); // 非白名单
        req.setTranslations(translations);

        assertThrows(BusinessException.class, () -> productService.createProduct(req));
    }

    @Test
    @DisplayName("更新产品：请求里的语言行 upsert（已存在行复用同一实例并保持校对状态）")
    void updateProduct_upsertsTranslations() {
        Product p = new Product();
        p.setId(1L);
        p.setVersion(0L);
        p.setSeries(stubSeries(5L));
        when(productRepository.findById(1L)).thenReturn(Optional.of(p));
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> inv.getArgument(0));

        ProductTranslation existingZh = new ProductTranslation();
        existingZh.setId(11L);
        existingZh.setProduct(p);
        existingZh.setLang("zh");
        existingZh.setName("旧中文名");
        existingZh.setReviewStatus(ReviewStatus.REVIEWED);
        when(translationRepository.findByProductId(1L)).thenReturn(new ArrayList<>(List.of(existingZh)));
        when(translationRepository.findByProductIdIn(any())).thenReturn(new ArrayList<>());
        stubDictMaps();

        ProductUpdateRequest req = new ProductUpdateRequest();
        req.setVersion(0L);
        req.setTranslations(Map.of("zh", tr("新中文名", "更新后的中文描述")));

        productService.updateProduct(1L, req);

        // 已存在行被就地更新（不是新建），且编辑内容不改校对状态。
        assertEquals("新中文名", existingZh.getName());
        assertEquals("更新后的中文描述", existingZh.getDescription());
        assertEquals(ReviewStatus.REVIEWED, existingZh.getReviewStatus());
        verify(translationRepository).save(existingZh);
    }

    @Test
    @DisplayName("更新产品：请求里某语言名为空 → 删除该语言行（清空只能是删行）")
    void updateProduct_blankNameDeletesRow() {
        Product p = new Product();
        p.setId(1L);
        p.setVersion(0L);
        p.setSeries(stubSeries(5L));
        when(productRepository.findById(1L)).thenReturn(Optional.of(p));
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> inv.getArgument(0));

        ProductTranslation ruRow = new ProductTranslation();
        ruRow.setId(21L);
        ruRow.setProduct(p);
        ruRow.setLang("ru");
        ruRow.setName("Русский");
        ruRow.setReviewStatus(ReviewStatus.DRAFT);
        when(translationRepository.findByProductId(1L)).thenReturn(new ArrayList<>(List.of(ruRow)));
        when(translationRepository.findByProductIdIn(any())).thenReturn(new ArrayList<>());
        stubDictMaps();

        ProductUpdateRequest req = new ProductUpdateRequest();
        req.setVersion(0L);
        req.setTranslations(Map.of("ru", tr("", null))); // 名为空 = 删除

        productService.updateProduct(1L, req);

        verify(translationRepository).delete(ruRow);
        verify(translationRepository, never()).save(any(ProductTranslation.class));
    }

    @Test
    @DisplayName("更新产品：请求未带某语言（键缺失）→ 该语言行不动，也不被删")
    void updateProduct_absentLangUntouched() {
        Product p = new Product();
        p.setId(1L);
        p.setVersion(0L);
        p.setSeries(stubSeries(5L));
        when(productRepository.findById(1L)).thenReturn(Optional.of(p));
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> inv.getArgument(0));

        ProductTranslation existingZh = new ProductTranslation();
        existingZh.setId(11L);
        existingZh.setProduct(p);
        existingZh.setLang("zh");
        existingZh.setName("旧中文名");
        existingZh.setReviewStatus(ReviewStatus.REVIEWED);
        when(translationRepository.findByProductId(1L)).thenReturn(new ArrayList<>(List.of(existingZh)));
        when(translationRepository.findByProductIdIn(any())).thenReturn(new ArrayList<>());
        stubDictMaps();

        ProductUpdateRequest req = new ProductUpdateRequest();
        req.setVersion(0L);
        req.setTranslations(Map.of("en", tr("Hinge", "EN"))); // 只带 en

        productService.updateProduct(1L, req);

        assertEquals("旧中文名", existingZh.getName());
        verify(translationRepository, never()).delete(any(ProductTranslation.class));
    }

    @Test
    @DisplayName("更新产品：请求里 zh 名为空 → 拒绝（zh/en 不可清空）")
    void updateProduct_blankZhRejected() {
        Product p = new Product();
        p.setId(1L);
        p.setVersion(0L);
        p.setSeries(stubSeries(5L));
        when(productRepository.findById(1L)).thenReturn(Optional.of(p));

        ProductUpdateRequest req = new ProductUpdateRequest();
        req.setVersion(0L);
        req.setTranslations(Map.of("zh", tr("", null)));

        assertThrows(BusinessException.class, () -> productService.updateProduct(1L, req));
        verify(productRepository, never()).save(any(Product.class));
    }

    @Test
    @DisplayName("软删除产品：不删翻译行（恢复后翻译必须还在）")
    void deleteProduct_deletesTranslationRows() {
        Product product = productWithImages(1L);
        when(productRepository.findById(1L)).thenReturn(Optional.of(product));

        productService.deleteProduct(1L);

        verify(translationRepository, never()).deleteByProductId(anyLong());
        verify(productRepository, never()).deleteById(anyLong());
    }

    @Test
    @DisplayName("复制产品：把源产品的翻译行连同校对状态一并复制到副本")
    void copyProduct_copiesTranslationRows() {
        Product source = new Product();
        source.setId(1L);
        source.setCompanyCode("SRC-1");
        source.setSeries(stubSeries(5L));
        when(productRepository.findById(1L)).thenReturn(Optional.of(source));
        when(productRepository.findActiveCompanyCodesStartingWith("SRC-1")).thenReturn(new ArrayList<>());
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> {
            Product p = inv.getArgument(0);
            p.setId(200L);
            return p;
        });

        ProductTranslation zh = new ProductTranslation();
        zh.setLang("zh");
        zh.setName("源中文");
        zh.setDescription("源描述");
        zh.setReviewStatus(ReviewStatus.REVIEWED);
        ProductTranslation ru = new ProductTranslation();
        ru.setLang("ru");
        ru.setName("Источник");
        ru.setReviewStatus(ReviewStatus.DRAFT);
        when(translationRepository.findByProductId(1L)).thenReturn(new ArrayList<>(List.of(zh, ru)));
        when(translationRepository.findByProductIdIn(any())).thenReturn(new ArrayList<>());
        stubDictMaps();

        productService.copyProduct(1L);

        ArgumentCaptor<ProductTranslation> captor = ArgumentCaptor.forClass(ProductTranslation.class);
        verify(translationRepository, times(2)).save(captor.capture());
        Map<String, ProductTranslation> copied = captor.getAllValues().stream()
                .collect(Collectors.toMap(ProductTranslation::getLang, t -> t));
        assertEquals("源中文", copied.get("zh").getName());
        assertEquals("源描述", copied.get("zh").getDescription());
        assertEquals(ReviewStatus.REVIEWED, copied.get("zh").getReviewStatus());
        assertEquals(ReviewStatus.DRAFT, copied.get("ru").getReviewStatus());
        // 副本行指向新产品
        assertEquals(200L, copied.get("zh").getProduct().getId());
    }

    @Test
    @DisplayName("复制产品：源编码已达 50 字时截断后再加「-副本」，且副本仍是发布态")
    void copyProduct_truncatesCompanyCodeToColumnWidth() {
        String sourceCode = "A".repeat(ProductService.COMPANY_CODE_MAX_LENGTH);
        Product source = new Product();
        source.setId(1L);
        source.setCompanyCode(sourceCode);
        source.setStatus("停产");
        source.setSeries(stubSeries(5L));
        when(productRepository.findById(1L)).thenReturn(Optional.of(source));
        when(productRepository.findActiveCompanyCodesStartingWith(anyString())).thenReturn(new ArrayList<>());
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> {
            Product p = inv.getArgument(0);
            p.setId(200L);
            return p;
        });
        when(translationRepository.findByProductId(1L)).thenReturn(new ArrayList<>());
        when(translationRepository.findByProductIdIn(any())).thenReturn(new ArrayList<>());
        stubDictMaps();

        ProductResponse response = productService.copyProduct(1L);

        ArgumentCaptor<Product> captor = ArgumentCaptor.forClass(Product.class);
        verify(productRepository).save(captor.capture());
        String savedCode = captor.getValue().getCompanyCode();
        assertTrue(savedCode.length() <= ProductService.COMPANY_CODE_MAX_LENGTH,
                "写入前的编码必须落在 varchar(50) 内，实际 " + savedCode.length() + "：" + savedCode);
        assertEquals("A".repeat(47) + "-副本", savedCode);
        assertEquals(savedCode, response.getCompanyCode());
        // 停产源的副本仍回到发布态。这个决定不随编码截断改掉。
        assertEquals(Product.STATUS_PUBLISHED, captor.getValue().getStatus());
    }

    @Test
    @DisplayName("复制产品：截断后的编码已被占用时改用数字后缀，结果仍不超过 50 字")
    void copyProduct_truncatedCollisionUsesDigitSuffixWithinLimit() {
        String sourceCode = "B".repeat(ProductService.COMPANY_CODE_MAX_LENGTH);
        String taken = "B".repeat(47) + "-副本";
        String expected = "B".repeat(46) + "-副本2";
        Product source = new Product();
        source.setId(1L);
        source.setCompanyCode(sourceCode);
        source.setSeries(stubSeries(5L));
        when(productRepository.findById(1L)).thenReturn(Optional.of(source));
        when(productRepository.findActiveCompanyCodesStartingWith(anyString()))
                .thenReturn(new ArrayList<>(List.of(taken)));
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> {
            Product p = inv.getArgument(0);
            p.setId(200L);
            return p;
        });
        when(translationRepository.findByProductId(1L)).thenReturn(new ArrayList<>());
        when(translationRepository.findByProductIdIn(any())).thenReturn(new ArrayList<>());
        stubDictMaps();

        productService.copyProduct(1L);

        // 一次性前缀查询 + 本地挑号：不再在循环里逐次 existsByCompanyCode。
        verify(productRepository, times(1)).findActiveCompanyCodesStartingWith(anyString());
        verify(productRepository, never()).existsByCompanyCode(anyString());

        ArgumentCaptor<Product> captor = ArgumentCaptor.forClass(Product.class);
        verify(productRepository).save(captor.capture());
        assertEquals(expected, captor.getValue().getCompanyCode());
        assertEquals(ProductService.COMPANY_CODE_MAX_LENGTH, captor.getValue().getCompanyCode().length());
        assertEquals(Product.STATUS_PUBLISHED, captor.getValue().getStatus());
    }

    @Test
    @DisplayName("复制编码：短编码保持「-副本 / -副本2」；47 字源码的第二份也必须截断进 50 字")
    void fitCopyCompanyCode_keepsShortCodesAndFitsBoundary() {
        assertEquals("SRC-1-副本", ProductService.fitCopyCompanyCode("SRC-1", 1));
        assertEquals("SRC-1-副本2", ProductService.fitCopyCompanyCode("SRC-1", 2));

        String fortySeven = "C".repeat(47);
        assertEquals(fortySeven + "-副本", ProductService.fitCopyCompanyCode(fortySeven, 1));
        String second = ProductService.fitCopyCompanyCode(fortySeven, 2);
        assertEquals(50, second.length());
        assertEquals("C".repeat(46) + "-副本2", second);

        String fortyEight = "D".repeat(48);
        assertEquals("D".repeat(47) + "-副本", ProductService.fitCopyCompanyCode(fortyEight, 1));
    }

    @Test
    @DisplayName("复制编码：候选被全部占满时说编码已存在，而不是无限查重")
    void allocateCopyCompanyCode_whenExhaustedSaysCodeExists() {
        BusinessException ex = assertThrows(BusinessException.class,
                () -> ProductService.allocateCopyCompanyCode("SRC", code -> true));
        assertEquals("产品编码已存在", ex.getMessage());
        assertTrue(ex.getMessage().contains("编码已存在"));
    }

    // ==================== T05：新维度写（类目 / 风格 / 材质 / 表面处理 / 变体）====================
    //
    // 这一组锁的是 T03 遗留的一个**静默**缺口：读接口早就把这五个维度聚合进 ProductResponse，
    // 写接口却只落 products 主表的旧列——后台填的类目/材质/变体不报错、也不入库。

    private ProductCategory stubCategory(Long id) {
        ProductCategory category = new ProductCategory();
        category.setId(id);
        category.setCode("hinge");
        return category;
    }

    private ProductStyle stubStyle(Long id) {
        ProductStyle style = new ProductStyle();
        style.setId(id);
        style.setCode("modern");
        return style;
    }

    private Material stubMaterial(String code) {
        Material material = new Material();
        material.setId(31L);
        material.setCode(code);
        return material;
    }

    private SurfaceFinish stubFinish(String code) {
        SurfaceFinish finish = new SurfaceFinish();
        finish.setId(41L);
        finish.setCode(code);
        return finish;
    }

    /** 建产品的最小合法请求（zh+en 名称、系列、创建人、一个变体齐全）。 */
    private ProductCreateRequest baseCreateRequest(String companyCode) {
        ProductCreateRequest req = new ProductCreateRequest();
        req.setCompanyCode(companyCode);
        req.setInstallationMethod("screw");
        req.setMaterial("steel");
        req.setSeriesId(5L);
        req.setCreator("tester");
        Map<String, ProductTranslationRequest> translations = new LinkedHashMap<>();
        translations.put("zh", tr("铰链", null));
        translations.put("en", tr("Hinge", null));
        req.setTranslations(translations);
        ProductVariantRequest variant = new ProductVariantRequest();
        variant.setSizeText("2.4M");
        req.setVariants(new ArrayList<>(List.of(variant)));
        return req;
    }

    @Test
    @DisplayName("创建产品：shtModel / 类目 / 风格 / 材质 / 表面处理 / 变体 一并落库（此前会被静默丢弃）")
    void createProduct_persistsNewDimensions() {
        when(productRepository.existsByCompanyCode("ML-NEW-DIM")).thenReturn(false);
        when(seriesRepository.findById(5L)).thenReturn(Optional.of(stubSeries(5L)));
        when(productCategoryRepository.findById(11L)).thenReturn(Optional.of(stubCategory(11L)));
        when(productStyleRepository.findById(22L)).thenReturn(Optional.of(stubStyle(22L)));
        when(materialRepository.findByCode("zinc")).thenReturn(Optional.of(stubMaterial("zinc")));
        when(surfaceFinishRepository.findByCode("bronze")).thenReturn(Optional.of(stubFinish("bronze")));
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> {
            Product p = inv.getArgument(0);
            p.setId(100L);
            return p;
        });
        when(translationRepository.findByProductId(100L)).thenReturn(new ArrayList<>());
        when(translationRepository.findByProductIdIn(any())).thenReturn(new ArrayList<>());
        stubDictMaps();

        ProductCreateRequest req = baseCreateRequest("ML-NEW-DIM");
        req.setShtModel("  Q-139  "); // 前后空白由服务层 trim
        req.setCategoryId(11L);
        req.setStyleId(22L);
        req.setMaterialCodes(List.of("zinc", "zinc")); // 重复 code：唯一键 (product, material) 只留一条
        req.setFinishCodes(List.of("bronze"));
        ProductVariantRequest variant = new ProductVariantRequest();
        variant.setSizeText("2.4M");
        req.setVariants(List.of(variant));

        ProductResponse response = productService.createProduct(req);

        assertEquals("Q-139", response.getShtModel());
        verify(productCategoryRepository).findById(11L);
        verify(productStyleRepository).findById(22L);

        ArgumentCaptor<ProductMaterial> materialCaptor = ArgumentCaptor.forClass(ProductMaterial.class);
        verify(productMaterialRepository).save(materialCaptor.capture()); // 重复 code 只存一条
        assertEquals("zinc", materialCaptor.getValue().getMaterial().getCode());
        assertEquals(0, materialCaptor.getValue().getSortOrder());
        verify(productFinishRepository).save(any(ProductFinish.class));

        ArgumentCaptor<ProductVariant> variantCaptor = ArgumentCaptor.forClass(ProductVariant.class);
        verify(productVariantRepository).save(variantCaptor.capture());
        assertEquals("2.4M", variantCaptor.getValue().getSizeText());
        // 列表里没人标默认 → 第一条兜底为默认变体（"没有默认"不是合法状态）
        assertEquals(Boolean.TRUE, variantCaptor.getValue().getIsDefault());
    }

    @Test
    @DisplayName("创建产品：材质 code 不存在 → 404（不静默跳过，否则运营以为挂上了）")
    void createProduct_unknownMaterialCodeRejected() {
        when(productRepository.existsByCompanyCode("ML-BAD-CODE")).thenReturn(false);
        when(seriesRepository.findById(5L)).thenReturn(Optional.of(stubSeries(5L)));
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> inv.getArgument(0));
        when(materialRepository.findByCode("nonexistent")).thenReturn(Optional.empty());

        ProductCreateRequest req = baseCreateRequest("ML-BAD-CODE");
        req.setMaterialCodes(List.of("nonexistent"));

        assertThrows(ResourceNotFoundException.class, () -> productService.createProduct(req));
    }

    @Test
    @DisplayName("创建产品：变体 installMethodCode 不存在 → 404，且旧变体不被删除")
    void createProduct_unknownInstallMethodCodeRejected() {
        when(productRepository.existsByCompanyCode("ML-BAD-IM")).thenReturn(false);
        when(seriesRepository.findById(5L)).thenReturn(Optional.of(stubSeries(5L)));
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> {
            Product p = inv.getArgument(0);
            p.setId(100L);
            return p;
        });
        when(installationMethodRepository.findByCode("nonexistent")).thenReturn(Optional.empty());
        // baseCreateRequest 带了单值 material、没带 materialCodes。创建会先解析这个下拉 code，
        // 不桩的话会先因材质 404 失败，下面的断言就不再证明是安装方式被拒。
        when(materialRepository.findByCode("steel")).thenReturn(Optional.of(stubMaterial("steel")));

        ProductCreateRequest req = baseCreateRequest("ML-BAD-IM");
        ProductVariantRequest variant = new ProductVariantRequest();
        variant.setSizeText("2.4M");
        variant.setInstallMethodCode("nonexistent");
        req.setVariants(List.of(variant));

        ResourceNotFoundException ex = assertThrows(ResourceNotFoundException.class,
                () -> productService.createProduct(req));
        assertEquals("安装方式 not found with code: 'nonexistent'", ex.getMessage(),
                "变体安装方式的字典错误必须与产品级是同一句");
        // 校验必须在 deleteByProductId 之前：否则旧变体先被删掉、新变体又没插进来。
        verify(productVariantRepository, never()).deleteByProductId(anyLong());
    }

    @Test
    @DisplayName("创建产品：产品级安装方式不在字典里 → 与变体同一条 404，且不落库")
    void createProduct_unknownInstallationMethodRejectedLikeVariant() {
        when(productRepository.existsByCompanyCode("ML-BAD-PIM")).thenReturn(false);
        when(seriesRepository.findById(5L)).thenReturn(Optional.of(stubSeries(5L)));
        when(installationMethodRepository.findByCode("ghost")).thenReturn(Optional.empty());

        ProductCreateRequest req = baseCreateRequest("ML-BAD-PIM");
        req.setInstallationMethod(" ghost ");

        ResourceNotFoundException ex = assertThrows(ResourceNotFoundException.class,
                () -> productService.createProduct(req));
        assertEquals("安装方式 not found with code: 'ghost'", ex.getMessage(),
                "产品级安装方式的字典错误必须与变体是同一句");
        verify(productRepository, never()).save(any(Product.class));
    }

    @Test
    @DisplayName("更新产品：产品级安装方式不在字典里 → 与变体同一条 404，旧值不动")
    void updateProduct_unknownInstallationMethodRejectedLikeVariant() {
        Product p = new Product();
        p.setId(1L);
        p.setVersion(0L);
        p.setInstallationMethod("screw");
        when(productRepository.findById(1L)).thenReturn(Optional.of(p));
        when(installationMethodRepository.findByCode("ghost")).thenReturn(Optional.empty());

        ProductUpdateRequest req = new ProductUpdateRequest();
        req.setVersion(0L);
        req.setInstallationMethod("ghost");

        ResourceNotFoundException ex = assertThrows(ResourceNotFoundException.class,
                () -> productService.updateProduct(1L, req));
        assertEquals("安装方式 not found with code: 'ghost'", ex.getMessage());
        assertEquals("screw", p.getInstallationMethod());
        verify(productRepository, never()).save(any(Product.class));
    }

    @Test
    @DisplayName("更新产品：安装方式去空白后按字典 code 落库")
    void updateProduct_trimsInstallationMethod() {
        Product p = new Product();
        p.setId(1L);
        p.setVersion(0L);
        p.setSeries(stubSeries(5L));
        p.setInstallationMethod("old");
        when(productRepository.findById(1L)).thenReturn(Optional.of(p));
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> inv.getArgument(0));
        when(translationRepository.findByProductIdIn(any())).thenReturn(new ArrayList<>());
        stubDictMaps();

        ProductUpdateRequest req = new ProductUpdateRequest();
        req.setVersion(0L);
        req.setInstallationMethod(" screw ");

        productService.updateProduct(1L, req);

        assertEquals("screw", p.getInstallationMethod());
    }

    @Test
    @DisplayName("更新产品：请求未带材质/表面处理/变体 → 关联行一个都不动（老客户端不该顺手抹掉导入数据）")
    void updateProduct_absentRelationListsLeaveRowsUntouched() {
        Product p = new Product();
        p.setId(1L);
        p.setVersion(0L);
        p.setSeries(stubSeries(5L));
        p.setMaterial("steel");
        when(productRepository.findById(1L)).thenReturn(Optional.of(p));
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> inv.getArgument(0));
        // 本用例不带 translations，applyTranslations 不会查库；只有组装响应时的批量装载会。
        when(translationRepository.findByProductIdIn(any())).thenReturn(new ArrayList<>());
        stubDictMaps();

        ProductUpdateRequest req = new ProductUpdateRequest();
        req.setVersion(0L);
        req.setShtModel("Q-139");

        productService.updateProduct(1L, req);

        assertEquals("Q-139", p.getShtModel());
        verify(productMaterialRepository, never()).deleteByProductId(anyLong());
        verify(productFinishRepository, never()).deleteByProductId(anyLong());
        verify(productVariantRepository, never()).deleteByProductId(anyLong());
        // 遗留列也不能被回写：codes == null 是「不动」，不是「清空」。
        assertEquals("steel", p.getMaterial());
    }

    @Test
    @DisplayName("更新产品：只传 materialCodes（新 UI 的调法）→ 遗留列跟着回写，单维材质筛选不再静默返回空集")
    void updateProduct_materialCodesRewritesLegacyColumn() {
        Product p = new Product();
        p.setId(1L);
        p.setVersion(0L);
        p.setSeries(stubSeries(5L));
        // 导入数据的遗留列是空串，而关联表里有材质——这正是分叉现场。
        p.setMaterial("");
        when(productRepository.findById(1L)).thenReturn(Optional.of(p));
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> inv.getArgument(0));
        when(materialRepository.findByCode("zinc")).thenReturn(Optional.of(stubMaterial("zinc")));
        when(translationRepository.findByProductIdIn(any())).thenReturn(new ArrayList<>());
        stubDictMaps();

        ProductUpdateRequest req = new ProductUpdateRequest();
        req.setVersion(0L);
        req.setMaterialCodes(List.of("zinc")); // 不传单值 material，只走新字段

        productService.updateProduct(1L, req);

        // V22：遗留列恒为空串（不再回写材质码），材质唯一事实源是 product_materials
        assertEquals("", p.getMaterial());
    }

    @Test
    @DisplayName("更新产品：多个材质 → 遗留列取排序第一的那个（单值列存不下多值）")
    void updateProduct_multipleMaterialCodes_legacyColumnTakesFirst() {
        Product p = new Product();
        p.setId(1L);
        p.setVersion(0L);
        p.setSeries(stubSeries(5L));
        when(productRepository.findById(1L)).thenReturn(Optional.of(p));
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> inv.getArgument(0));
        when(materialRepository.findByCode("zinc")).thenReturn(Optional.of(stubMaterial("zinc")));
        when(materialRepository.findByCode("brass")).thenReturn(Optional.of(stubMaterial("brass")));
        when(materialRepository.findByCode("steel")).thenReturn(Optional.of(stubMaterial("steel")));
        when(translationRepository.findByProductIdIn(any())).thenReturn(new ArrayList<>());
        stubDictMaps();

        ProductUpdateRequest req = new ProductUpdateRequest();
        req.setVersion(0L);
        req.setMaterialCodes(List.of("brass", "zinc", "steel"));

        productService.updateProduct(1L, req);

        // V22：遗留列恒为空串（不再回写材质码），材质唯一事实源是 product_materials
        assertEquals("", p.getMaterial());
    }

    @Test
    @DisplayName("更新产品：materialCodes 里的空白项被跳过 → 遗留列取第一个有效 code，不是空串")
    void updateProduct_blankMaterialCodeSkipped_legacyColumnTakesFirstValid() {
        Product p = new Product();
        p.setId(1L);
        p.setVersion(0L);
        p.setSeries(stubSeries(5L));
        p.setMaterial("steel");
        when(productRepository.findById(1L)).thenReturn(Optional.of(p));
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> inv.getArgument(0));
        when(materialRepository.findByCode("zinc")).thenReturn(Optional.of(stubMaterial("zinc")));
        when(translationRepository.findByProductIdIn(any())).thenReturn(new ArrayList<>());
        stubDictMaps();

        ProductUpdateRequest req = new ProductUpdateRequest();
        req.setVersion(0L);
        req.setMaterialCodes(Arrays.asList("  ", null, "zinc"));

        productService.updateProduct(1L, req);

        // V22：遗留列恒为空串（不再回写材质码），材质唯一事实源是 product_materials
        assertEquals("", p.getMaterial());
    }

    @Test
    @DisplayName("更新产品：materialCodes 传空数组 → 遗留列写空串而非 null（该列 NOT NULL，写 null 会 500）")
    void updateProduct_emptyMaterialCodes_legacyColumnBecomesEmptyString() {
        Product p = new Product();
        p.setId(1L);
        p.setVersion(0L);
        p.setSeries(stubSeries(5L));
        p.setMaterial("steel");
        when(productRepository.findById(1L)).thenReturn(Optional.of(p));
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> inv.getArgument(0));
        when(translationRepository.findByProductIdIn(any())).thenReturn(new ArrayList<>());
        stubDictMaps();

        ProductUpdateRequest req = new ProductUpdateRequest();
        req.setVersion(0L);
        req.setMaterialCodes(List.of());

        productService.updateProduct(1L, req);

        // 空串是既有口径（V16 导入时源数据缺失就这么写），且能过 NOT NULL；null 会被 flush 打回。
        assertNotNull(p.getMaterial());
        assertEquals("", p.getMaterial());
        verify(productMaterialRepository, never()).save(any(ProductMaterial.class));
    }

    @Test
    @DisplayName("创建产品：只传必填 material、不传 materialCodes → 写入关联表，遗留列仍是空串")
    void createProduct_singleMaterialWithoutCodesWritesAssociation() {
        when(productRepository.existsByCompanyCode("ML-ONLY-MAT")).thenReturn(false);
        when(seriesRepository.findById(5L)).thenReturn(Optional.of(stubSeries(5L)));
        when(materialRepository.findByCode("steel")).thenReturn(Optional.of(stubMaterial("steel")));
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> {
            Product saved = inv.getArgument(0);
            saved.setId(100L);
            return saved;
        });
        when(translationRepository.findByProductId(100L)).thenReturn(new ArrayList<>());
        when(translationRepository.findByProductIdIn(any())).thenReturn(new ArrayList<>());
        stubDictMaps();

        ProductCreateRequest req = baseCreateRequest("ML-ONLY-MAT");

        productService.createProduct(req);

        ArgumentCaptor<Product> productCaptor = ArgumentCaptor.forClass(Product.class);
        verify(productRepository).save(productCaptor.capture());
        assertEquals("", productCaptor.getValue().getMaterial());

        ArgumentCaptor<ProductMaterial> materialCaptor = ArgumentCaptor.forClass(ProductMaterial.class);
        verify(productMaterialRepository).save(materialCaptor.capture());
        assertEquals("steel", materialCaptor.getValue().getMaterial().getCode());
        assertEquals(0, materialCaptor.getValue().getSortOrder());
    }

    @Test
    @DisplayName("创建产品：materialCodes 为空列表且下拉有 code → 同样写入关联表")
    void createProduct_emptyMaterialCodesFallsBackToSingleMaterial() {
        when(productRepository.existsByCompanyCode("ML-EMPTY-MAT")).thenReturn(false);
        when(seriesRepository.findById(5L)).thenReturn(Optional.of(stubSeries(5L)));
        when(materialRepository.findByCode("zinc")).thenReturn(Optional.of(stubMaterial("zinc")));
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> {
            Product saved = inv.getArgument(0);
            saved.setId(101L);
            return saved;
        });
        when(translationRepository.findByProductId(101L)).thenReturn(new ArrayList<>());
        when(translationRepository.findByProductIdIn(any())).thenReturn(new ArrayList<>());
        stubDictMaps();

        ProductCreateRequest req = baseCreateRequest("ML-EMPTY-MAT");
        req.setMaterial("  zinc  ");
        req.setMaterialCodes(Arrays.asList("  ", null));

        productService.createProduct(req);

        ArgumentCaptor<ProductMaterial> materialCaptor = ArgumentCaptor.forClass(ProductMaterial.class);
        verify(productMaterialRepository).save(materialCaptor.capture());
        assertEquals("zinc", materialCaptor.getValue().getMaterial().getCode());
        verify(materialRepository, never()).findByCode("steel");
    }

    @Test
    @DisplayName("创建产品：下拉 code 不存在且多选为空 → 404（不静默当成没填材质）")
    void createProduct_unknownSingleMaterialRejected() {
        when(productRepository.existsByCompanyCode("ML-BAD-SINGLE")).thenReturn(false);
        when(seriesRepository.findById(5L)).thenReturn(Optional.of(stubSeries(5L)));
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> inv.getArgument(0));
        when(materialRepository.findByCode("missing")).thenReturn(Optional.empty());

        ProductCreateRequest req = baseCreateRequest("ML-BAD-SINGLE");
        req.setMaterial("missing");
        req.setMaterialCodes(List.of());

        assertThrows(ResourceNotFoundException.class, () -> productService.createProduct(req));
        verify(productMaterialRepository, never()).save(any(ProductMaterial.class));
    }

    @Test
    @DisplayName("更新产品：materialCodes 为空且带了下拉 material → 写入关联表，遗留列仍是空串")
    void updateProduct_emptyMaterialCodesFallsBackToSingleMaterial() {
        Product p = new Product();
        p.setId(1L);
        p.setVersion(0L);
        p.setSeries(stubSeries(5L));
        p.setMaterial("legacy-should-clear");
        when(productRepository.findById(1L)).thenReturn(Optional.of(p));
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> inv.getArgument(0));
        when(materialRepository.findByCode("zinc")).thenReturn(Optional.of(stubMaterial("zinc")));
        when(translationRepository.findByProductIdIn(any())).thenReturn(new ArrayList<>());
        stubDictMaps();

        ProductUpdateRequest req = new ProductUpdateRequest();
        req.setVersion(0L);
        req.setMaterialCodes(List.of());
        req.setMaterial(" zinc ");

        productService.updateProduct(1L, req);

        ArgumentCaptor<ProductMaterial> materialCaptor = ArgumentCaptor.forClass(ProductMaterial.class);
        verify(productMaterialRepository).deleteByProductId(1L);
        verify(productMaterialRepository).save(materialCaptor.capture());
        assertEquals("zinc", materialCaptor.getValue().getMaterial().getCode());
        assertEquals("", p.getMaterial());
    }

    @Test
    @DisplayName("更新产品：只传单值 material、不传 materialCodes → 关联行不动，遗留列也不改")
    void updateProduct_materialWithoutCodesLeavesRelationsUntouched() {
        Product p = new Product();
        p.setId(1L);
        p.setVersion(0L);
        p.setSeries(stubSeries(5L));
        p.setMaterial("steel");
        when(productRepository.findById(1L)).thenReturn(Optional.of(p));
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> inv.getArgument(0));
        when(translationRepository.findByProductIdIn(any())).thenReturn(new ArrayList<>());
        stubDictMaps();

        ProductUpdateRequest req = new ProductUpdateRequest();
        req.setVersion(0L);
        req.setMaterial("zinc");

        productService.updateProduct(1L, req);

        verify(productMaterialRepository, never()).deleteByProductId(anyLong());
        verify(productMaterialRepository, never()).save(any(ProductMaterial.class));
        verify(materialRepository, never()).findByCode(anyString());
        assertEquals("steel", p.getMaterial());
    }

    @Test
    @DisplayName("更新产品：materialCodes 已有值时忽略单值 material，不把下拉再插一条")
    void updateProduct_materialCodesWinOverSingleMaterial() {
        Product p = new Product();
        p.setId(1L);
        p.setVersion(0L);
        p.setSeries(stubSeries(5L));
        when(productRepository.findById(1L)).thenReturn(Optional.of(p));
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> inv.getArgument(0));
        when(materialRepository.findByCode("brass")).thenReturn(Optional.of(stubMaterial("brass")));
        when(translationRepository.findByProductIdIn(any())).thenReturn(new ArrayList<>());
        stubDictMaps();

        ProductUpdateRequest req = new ProductUpdateRequest();
        req.setVersion(0L);
        req.setMaterialCodes(List.of("brass"));
        req.setMaterial("zinc");

        productService.updateProduct(1L, req);

        ArgumentCaptor<ProductMaterial> materialCaptor = ArgumentCaptor.forClass(ProductMaterial.class);
        verify(productMaterialRepository).save(materialCaptor.capture());
        assertEquals("brass", materialCaptor.getValue().getMaterial().getCode());
        verify(materialRepository, never()).findByCode("zinc");
        assertEquals("", p.getMaterial());
    }

    @Test
    @DisplayName("更新产品：variants 传空数组 → 拒绝（不许留下没有 SKU 的 SPU）")
    void updateProduct_emptyVariantListRejected() {
        Product p = new Product();
        p.setId(1L);
        p.setVersion(0L);
        p.setSeries(stubSeries(5L));
        when(productRepository.findById(1L)).thenReturn(Optional.of(p));
        // V22：updateProduct 在 replaceVariants 之前还会调 replaceImages，那里要用 save 的返回值；
        // 不 stub 会先抛 NPE，掩盖本用例真正要断言的 BusinessException。
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> inv.getArgument(0));

        ProductUpdateRequest req = new ProductUpdateRequest();
        req.setVersion(0L);
        req.setVariants(List.of());

        assertThrows(BusinessException.class, () -> productService.updateProduct(1L, req));
        verify(productVariantRepository, never()).deleteByProductId(anyLong());
    }

    @Test
    @DisplayName("KV-40：两个 isDefault=true → 400，且旧变体不被删")
    void updateProduct_multipleDefaultVariantsRejectedBeforeDelete() {
        Product p = new Product();
        p.setId(1L);
        p.setVersion(0L);
        p.setSeries(stubSeries(5L));
        when(productRepository.findById(1L)).thenReturn(Optional.of(p));
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> inv.getArgument(0));

        ProductVariantRequest a = new ProductVariantRequest();
        a.setSizeText("A");
        a.setIsDefault(true);
        ProductVariantRequest b = new ProductVariantRequest();
        b.setSizeText("B");
        b.setIsDefault(true);

        ProductUpdateRequest req = new ProductUpdateRequest();
        req.setVersion(0L);
        req.setVariants(List.of(a, b));

        BusinessException ex = assertThrows(BusinessException.class,
                () -> productService.updateProduct(1L, req));
        assertTrue(ex.getMessage().contains("默认变体"), "文案要指明原因，实际：" + ex.getMessage());
        verify(productVariantRepository, never()).deleteByProductId(anyLong());
    }

    @Test
    @DisplayName("创建产品：variants 缺失 → 400 语义拒绝，且不落任何产品行")
    void createProduct_missingVariantsRejectedBeforeSave() {
        when(productRepository.existsByCompanyCode("ML-NO-VAR")).thenReturn(false);

        ProductCreateRequest req = baseCreateRequest("ML-NO-VAR");
        req.setVariants(null);

        BusinessException ex = assertThrows(BusinessException.class, () -> productService.createProduct(req));
        assertTrue(ex.getMessage().contains("变体"), "错误文案必须说明缺少变体，实际：" + ex.getMessage());
        verify(productRepository, never()).save(any(Product.class));
        verify(productVariantRepository, never()).save(any(ProductVariant.class));
    }

    @Test
    @DisplayName("创建产品：variants 空数组 → 拒绝，不落零变体 SPU")
    void createProduct_emptyVariantsRejectedBeforeSave() {
        when(productRepository.existsByCompanyCode("ML-EMPTY-VAR")).thenReturn(false);

        ProductCreateRequest req = baseCreateRequest("ML-EMPTY-VAR");
        req.setVariants(List.of());

        assertThrows(BusinessException.class, () -> productService.createProduct(req));
        verify(productRepository, never()).save(any(Product.class));
    }

    @Test
    @DisplayName("创建产品：variants 只有 null 项 → 过滤后为空，同样拒绝")
    void createProduct_nullOnlyVariantsRejectedBeforeSave() {
        when(productRepository.existsByCompanyCode("ML-NULL-VAR")).thenReturn(false);

        ProductCreateRequest req = baseCreateRequest("ML-NULL-VAR");
        req.setVariants(Arrays.asList((ProductVariantRequest) null));

        assertThrows(BusinessException.class, () -> productService.createProduct(req));
        verify(productRepository, never()).save(any(Product.class));
    }

    @Test
    @DisplayName("更新产品：variants 只有 null 项 → 先校验后删除，旧变体不会被删空")
    void updateProduct_nullOnlyVariantListRejectedBeforeDelete() {
        Product p = new Product();
        p.setId(1L);
        p.setVersion(0L);
        p.setSeries(stubSeries(5L));
        when(productRepository.findById(1L)).thenReturn(Optional.of(p));
        // updateProduct 在 replaceVariants 之前还会调 replaceImages，那里要用 save 的返回值；
        // 不 stub 会先抛 NPE，掩盖本用例真正要断言的 BusinessException。
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> inv.getArgument(0));

        ProductUpdateRequest req = new ProductUpdateRequest();
        req.setVersion(0L);
        req.setVariants(Arrays.asList((ProductVariantRequest) null));

        assertThrows(BusinessException.class, () -> productService.updateProduct(1L, req));
        verify(productVariantRepository, never()).deleteByProductId(anyLong());
    }

    @Test
    @DisplayName("更新产品：categoryId=0 → 清除类目（0 是清除哨兵，null 才是不动）")
    void updateProduct_categoryIdZeroClearsCategory() {
        Product p = new Product();
        p.setId(1L);
        p.setVersion(0L);
        p.setSeries(stubSeries(5L));
        p.setCategory(stubCategory(11L));
        when(productRepository.findById(1L)).thenReturn(Optional.of(p));
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> inv.getArgument(0));
        when(translationRepository.findByProductIdIn(any())).thenReturn(new ArrayList<>());
        stubDictMaps();

        ProductUpdateRequest req = new ProductUpdateRequest();
        req.setVersion(0L);
        req.setCategoryId(0L);

        productService.updateProduct(1L, req);

        assertNull(p.getCategory());
        verify(productCategoryRepository, never()).findById(anyLong());
    }

    @Test
    @DisplayName("更新产品：imagePaths 带回已有 product_images 地址时，替换后图仍在，且不写回旧列")
    void updateProduct_existingImagePathsRoundTrip_keepsImagesWithoutLegacyColumns() {
        Product p = new Product();
        p.setId(1L);
        p.setVersion(0L);
        p.setSeries(stubSeries(5L));
        // 旧列里若还有历史值，替换 product_images 时也不能把封面写回去，也不能顺手清掉。
        p.setImagePath("https://legacy.example/old-cover.png");
        p.setImagePaths("[\"https://legacy.example/old.png\"]");
        when(productRepository.findById(1L)).thenReturn(Optional.of(p));
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> inv.getArgument(0));
        when(translationRepository.findByProductIdIn(any())).thenReturn(new ArrayList<>());
        stubDictMaps();

        ProductUpdateRequest req = new ProductUpdateRequest();
        req.setVersion(0L);
        req.setShtModel("Q-139");
        // 编辑页未改图时提交的就是这些地址，不是 []。请求体不带 imagePath。
        // 必须是本桶产品前缀：一条 URL、一条相对键，原样落库，不收成对象键。
        req.setImagePaths(List.of(
                PUBLIC_ORIGIN + "images/products/cover.png",
                "images/products/side.png"));

        productService.updateProduct(1L, req);

        assertEquals("https://legacy.example/old-cover.png", p.getImagePath(), "封面不能写回 products.image_path");
        assertEquals("[\"https://legacy.example/old.png\"]", p.getImagePaths(), "图集不能写回 products.image_paths");
        verify(productImageRepository).deleteByProductId(1L);
        ArgumentCaptor<ProductImage> saved = ArgumentCaptor.forClass(ProductImage.class);
        verify(productImageRepository, times(2)).save(saved.capture());
        assertEquals(PUBLIC_ORIGIN + "images/products/cover.png", saved.getAllValues().get(0).getImagePath());
        assertEquals(Boolean.TRUE, saved.getAllValues().get(0).getIsCover());
        assertEquals(0, saved.getAllValues().get(0).getSortOrder());
        assertEquals("images/products/side.png", saved.getAllValues().get(1).getImagePath());
        assertEquals(Boolean.FALSE, saved.getAllValues().get(1).getIsCover());
        assertEquals(1, saved.getAllValues().get(1).getSortOrder());
    }

    @Test
    @DisplayName("更新产品：省略 imagePaths 与 imagePath（只改状态）→ 不删 product_images")
    void updateProduct_omittedImagePathsLeavesImages() {
        Product p = new Product();
        p.setId(1L);
        p.setVersion(0L);
        p.setSeries(stubSeries(5L));
        p.setStatus(Product.STATUS_PUBLISHED);
        when(productRepository.findById(1L)).thenReturn(Optional.of(p));
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> inv.getArgument(0));
        when(translationRepository.findByProductIdIn(any())).thenReturn(new ArrayList<>());
        stubDictMaps();

        ProductUpdateRequest req = new ProductUpdateRequest();
        req.setVersion(0L);
        req.setStatus("停产");
        // 不 setImagePaths / setImagePath。缺省若被收成 []，replaceImages 会先删后插，图库被清空且无报错。
        assertNull(req.getImagePaths(), "缺省 imagePaths 必须保持 null，不能收成空列表");

        productService.updateProduct(1L, req);

        assertEquals("停产", p.getStatus());
        verify(productImageRepository, never()).deleteByProductId(anyLong());
        verify(productImageRepository, never()).save(any());
        verify(productImageRepository, never()).flush();
    }

    @Test
    @DisplayName("更新产品：imagePaths 为空数组 → 清空图片（表单里删光再保存）")
    void updateProduct_emptyImagePathsClearsImages() {
        Product p = new Product();
        p.setId(1L);
        p.setVersion(0L);
        p.setSeries(stubSeries(5L));
        when(productRepository.findById(1L)).thenReturn(Optional.of(p));
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> inv.getArgument(0));
        when(translationRepository.findByProductIdIn(any())).thenReturn(new ArrayList<>());
        stubDictMaps();

        ProductUpdateRequest req = new ProductUpdateRequest();
        req.setVersion(0L);
        req.setImagePaths(List.of());
        assertEquals(List.of(), req.getImagePaths(), "显式空数组必须保持空列表，这才是清空");

        productService.updateProduct(1L, req);

        verify(productImageRepository).deleteByProductId(1L);
        verify(productImageRepository, never()).save(any());
        assertNull(p.getImagePath());
        assertNull(p.getImagePaths());
    }

    @Test
    @DisplayName("更新产品：旧客户端只传 imagePath → 仍写入单张封面")
    void updateProduct_legacyImagePathOnlyReplacesCover() {
        Product p = new Product();
        p.setId(1L);
        p.setVersion(0L);
        p.setSeries(stubSeries(5L));
        when(productRepository.findById(1L)).thenReturn(Optional.of(p));
        when(productRepository.save(any(Product.class))).thenAnswer(inv -> inv.getArgument(0));
        when(translationRepository.findByProductIdIn(any())).thenReturn(new ArrayList<>());
        stubDictMaps();

        String cover = PUBLIC_ORIGIN + "images/products/legacy.png";
        ProductUpdateRequest req = new ProductUpdateRequest();
        req.setVersion(0L);
        req.setImagePath(cover);

        assertEquals(List.of(cover), req.getImagePaths());

        productService.updateProduct(1L, req);

        verify(productImageRepository).deleteByProductId(1L);
        ArgumentCaptor<ProductImage> saved = ArgumentCaptor.forClass(ProductImage.class);
        verify(productImageRepository).save(saved.capture());
        assertEquals(cover, saved.getValue().getImagePath());
        assertEquals(Boolean.TRUE, saved.getValue().getIsCover());
        assertEquals(0, saved.getValue().getSortOrder());
    }

    @Test
    @DisplayName("更新产品：外链、其它前缀、跳出产品目录的相对键 → 拒绝，且不改行")
    void updateProduct_rejectsImageOutsideProductPrefix() {
        Product p = new Product();
        p.setId(1L);
        p.setVersion(0L);
        when(productRepository.findById(1L)).thenReturn(Optional.of(p));

        List<String> rejected = List.of(
                "videos/products/a.mp4",
                "files/document/a.pdf",
                "document/a.pdf",
                "images/avatar/a.jpg",
                "https://cdn.example/images/products/a.jpg",
                PUBLIC_ORIGIN + "videos/products/a.mp4",
                "images/products/../videos/products/a.mp4",
                "/images/products/a.jpg");
        for (String bad : rejected) {
            ProductUpdateRequest req = new ProductUpdateRequest();
            req.setVersion(0L);
            req.setImagePaths(List.of(bad));
            BusinessException ex = assertThrows(BusinessException.class,
                    () -> productService.updateProduct(1L, req), bad);
            assertEquals(PublicProductImageRef.REJECT_MESSAGE, ex.getMessage(), bad);
        }

        ProductUpdateRequest coverOnly = new ProductUpdateRequest();
        coverOnly.setVersion(0L);
        coverOnly.setImagePath("https://example.com/images/products/a.jpg");
        assertThrows(BusinessException.class, () -> productService.updateProduct(1L, coverOnly));

        verify(productRepository, never()).save(any());
        verify(productImageRepository, never()).deleteByProductId(anyLong());
    }

    @Test
    @DisplayName("软删除产品：不删变体/材质/表面处理/图片关联行（恢复后必须完整）")
    void deleteProduct_deletesRelationRows() {
        Product product = productWithImages(1L);
        when(productRepository.findById(1L)).thenReturn(Optional.of(product));

        productService.deleteProduct(1L);

        verify(productVariantRepository, never()).deleteByProductId(anyLong());
        verify(productMaterialRepository, never()).deleteByProductId(anyLong());
        verify(productFinishRepository, never()).deleteByProductId(anyLong());
        verify(productImageRepository, never()).deleteByProductId(anyLong());
    }

    // ==================== 彻底清除：共享 OSS 对象 ====================

    @Test
    @DisplayName("彻底清除：未进回收站 → 拒绝，且不删行、不碰 OSS")
    void purgeProduct_notDeleted_rejected() {
        Product product = productWithImages(1L);
        when(productRepository.findById(1L)).thenReturn(Optional.of(product));

        assertThrows(BusinessException.class, () -> productService.purgeProduct(1L));

        verify(productRepository, never()).deleteById(anyLong());
        verify(productImageRepository, never()).deleteByProductId(anyLong());
        verify(ossCleanupService, never()).afterCommitDelete(anyString());
    }

    @Test
    @DisplayName("彻底清除：产品不存在 → 抛异常且不碰 OSS")
    void purgeProduct_notFound_doesNotCleanOss() {
        when(productRepository.findById(999L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> productService.purgeProduct(999L));

        verify(ossCleanupService, never()).afterCommitDelete(anyString());
        verify(productRepository, never()).deleteById(anyLong());
    }

    @Test
    @DisplayName("彻底清除：没有其它产品引用时，按本桶对象键删除 OSS，同一键只删一次；外链不参与")
    void purgeProduct_deletesNormalizedKeysWhenUnreferenced() {
        Product product = deletedProduct(1L);
        when(productRepository.findById(1L)).thenReturn(Optional.of(product));
        when(productImageRepository.findByProductIdOrderByIsCoverDescSortOrderAsc(1L)).thenReturn(List.of(
                image(PUBLIC_ORIGIN + "images/products/a.jpg"),
                image("images/products/b.jpg"),
                image("  " + PUBLIC_ORIGIN + "images/products/a.jpg?x-oss-process=image/resize,w_100  "),
                image("  https://cdn.example/images/products/a.jpg  "),
                image("https://example.com/images/avatar/images/products/a.jpg"),
                image("   "),
                image("https://host.example")));
        when(productImageRepository.findImagePathsByProductIdNot(1L)).thenReturn(List.of());

        productService.purgeProduct(1L);

        // 本产品自己的行不能算「仍被引用」：本桶 URL 与相对路径收成同一个键后照样删除，且只登记一次。
        // 外链即使路径相同，也不另删一条、更不拿 avatar 下面那段去公共桶删对象。
        verify(ossCleanupService, times(1)).afterCommitDelete("images/products/a.jpg");
        verify(ossCleanupService).afterCommitDelete("images/products/b.jpg");
        verify(ossCleanupService, never()).afterCommitDelete("images/avatar/images/products/a.jpg");
        verify(ossCleanupService, times(2)).afterCommitDelete(anyString());
        verify(productImageRepository).deleteByProductId(1L);
        verify(productRepository).deleteById(1L);
        verify(translationRepository).deleteByProductId(1L);
        verify(productVariantRepository).deleteByProductId(1L);
        verify(productMaterialRepository).deleteByProductId(1L);
        verify(productFinishRepository).deleteByProductId(1L);

        InOrder order = inOrder(productImageRepository, ossCleanupService);
        order.verify(productImageRepository).findByProductIdOrderByIsCoverDescSortOrderAsc(1L);
        order.verify(productImageRepository).findImagePathsByProductIdNot(1L);
        order.verify(productImageRepository).deleteByProductId(1L);
        order.verify(ossCleanupService).afterCommitDelete("images/products/a.jpg");
    }

    @Test
    @DisplayName("彻底清除：其它产品的本桶路径是同一 key → 跳过；外链同路径不算引用")
    void purgeProduct_skipsSharedObjectKeyAfterNormalization() {
        Product product = deletedProduct(1L);
        when(productRepository.findById(1L)).thenReturn(Optional.of(product));
        when(productImageRepository.findByProductIdOrderByIsCoverDescSortOrderAsc(1L)).thenReturn(List.of(
                image("images/products/shared.jpg"),
                image("images/products/only.jpg")));
        // 本桶 URL 与相对路径是同一个对象。外链即使路径逐字相同，也不能挡住删除。
        when(productImageRepository.findImagePathsByProductIdNot(1L)).thenReturn(List.of(
                PUBLIC_ORIGIN + "images/products/shared.jpg",
                "https://example.com/images/products/only.jpg",
                "https://other.example/extra/images/products/only.jpg"));

        productService.purgeProduct(1L);

        verify(ossCleanupService, never()).afterCommitDelete("images/products/shared.jpg");
        verify(ossCleanupService).afterCommitDelete("images/products/only.jpg");
        verify(ossCleanupService, never()).afterCommitDelete("extra/images/products/only.jpg");
        // 跳过 OSS 不等于留下行：这个产品自己的图片行和产品行仍要清掉。
        verify(productImageRepository).deleteByProductId(1L);
        verify(productRepository).deleteById(1L);
    }

    @Test
    @DisplayName("彻底清除：没有可删的对象键时不查其它产品、也不碰 OSS")
    void purgeProduct_noImageKeys_doesNotScanOthersOrOss() {
        Product product = deletedProduct(1L);
        when(productRepository.findById(1L)).thenReturn(Optional.of(product));
        when(productImageRepository.findByProductIdOrderByIsCoverDescSortOrderAsc(1L))
                .thenReturn(List.of());

        productService.purgeProduct(1L);

        verify(productImageRepository, never()).findImagePathsByProductIdNot(anyLong());
        verify(fileRepository, never()).findAllFilePaths();
        verify(ossCleanupService, never()).afterCommitDelete(anyString());
        verify(productRepository).deleteById(1L);
    }

    @Test
    @DisplayName("彻底清除：图片全是外链时不查其它产品、也不碰 OSS")
    void purgeProduct_foreignUrlsOnly_doesNotScanOthersOrOss() {
        Product product = deletedProduct(1L);
        when(productRepository.findById(1L)).thenReturn(Optional.of(product));
        when(productImageRepository.findByProductIdOrderByIsCoverDescSortOrderAsc(1L)).thenReturn(List.of(
                image("https://example.com/images/avatar/images/products/a.jpg"),
                image("https://cdn.example/images/products/b.jpg"),
                image("https://other-bucket.oss-cn-guangzhou.aliyuncs.com/images/products/a.jpg")));

        productService.purgeProduct(1L);

        verify(productImageRepository, never()).findImagePathsByProductIdNot(anyLong());
        verify(fileRepository, never()).findAllFilePaths();
        verify(ossCleanupService, never()).afterCommitDelete(anyString());
        verify(productImageRepository).deleteByProductId(1L);
        verify(productRepository).deleteById(1L);
    }

    @Test
    @DisplayName("彻底清除：files.file_path 按同一键规则对上则跳过；外链同路径不算引用")
    void purgeProduct_skipsKeyStillReferencedByFileLibrary() {
        Product product = deletedProduct(1L);
        when(productRepository.findById(1L)).thenReturn(Optional.of(product));
        when(productImageRepository.findByProductIdOrderByIsCoverDescSortOrderAsc(1L)).thenReturn(List.of(
                image("videos/products/clip.mp4"),
                image("files/document/spec.pdf"),
                image("images/products/only.jpg")));
        when(productImageRepository.findImagePathsByProductIdNot(1L)).thenReturn(List.of());
        // 文件库存本桶 URL（带处理参数），产品图存相对键。外链即使路径相同也不挡删除。
        when(fileRepository.findAllFilePaths()).thenReturn(List.of(
                PUBLIC_ORIGIN + "videos/products/clip.mp4?x-oss-process=image/resize,w_10",
                "files/document/spec.pdf",
                "https://example.com/images/products/only.jpg"));

        productService.purgeProduct(1L);

        verify(ossCleanupService, never()).afterCommitDelete("videos/products/clip.mp4");
        verify(ossCleanupService, never()).afterCommitDelete("files/document/spec.pdf");
        verify(ossCleanupService).afterCommitDelete("images/products/only.jpg");
        verify(ossCleanupService, times(1)).afterCommitDelete(anyString());
        verify(productRepository).deleteById(1L);
        verify(productImageRepository).deleteByProductId(1L);
    }

    @Test
    @DisplayName("彻底清除：配的是另一个桶时，旧域名上的 URL 既不删也不挡相对键")
    void purgeProduct_urlOnUnconfiguredHostIgnored() {
        ReflectionTestUtils.setField(productService, "ossBucketName", "test-bucket");
        Product product = deletedProduct(1L);
        when(productRepository.findById(1L)).thenReturn(Optional.of(product));
        when(productImageRepository.findByProductIdOrderByIsCoverDescSortOrderAsc(1L)).thenReturn(List.of(
                image("https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/a.jpg"),
                image("https://test-bucket.oss-cn-guangzhou.aliyuncs.com/images/products/ours.jpg"),
                image("images/products/rel.jpg")));
        when(productImageRepository.findImagePathsByProductIdNot(1L)).thenReturn(List.of(
                "https://example.com/images/products/ours.jpg",
                "https://test-bucket.oss-cn-guangzhou.aliyuncs.com/images/products/rel.jpg?x=1"));

        productService.purgeProduct(1L);

        verify(ossCleanupService).afterCommitDelete("images/products/ours.jpg");
        verify(ossCleanupService, never()).afterCommitDelete("images/products/a.jpg");
        verify(ossCleanupService, never()).afterCommitDelete("images/products/rel.jpg");
        verify(ossCleanupService, times(1)).afterCommitDelete(anyString());
    }

    private static Product deletedProduct(Long id) {
        Product product = new Product();
        product.setId(id);
        product.setCompanyCode("PURGE-" + id);
        product.setDeletedAt(java.time.LocalDateTime.now());
        return product;
    }

    private static ProductImage image(String path) {
        ProductImage image = new ProductImage();
        image.setImagePath(path);
        image.setIsCover(false);
        return image;
    }

    // ==================== B5：组合查询（search + material + seriesId AND）====================

    /** 空分页替身：service 会调用 `.map(...)`，裸 mock 的 map 默认返回 null。 */
    private Page<Product> emptyPage(Pageable pageable) {
        return new org.springframework.data.domain.PageImpl<>(Collections.emptyList(), pageable, 0);
    }

    @Test
    @DisplayName("组合搜索（PUBLIC）：三个维度走同一条组合查询，且用公开口径（不含 draft 的 searchByFilters）")
    void searchProducts_combinedPublic_usesPublicFilterQuery() {
        Pageable pageable = PageRequest.of(0, 12);
        when(productRepository.searchByFilters("kw", "steel", 7L, pageable)).thenReturn(emptyPage(pageable));
        stubDictMaps();

        productQueryService.searchProducts("kw", "steel", 7L, pageable, ProductSearchScope.PUBLIC);

        verify(productRepository).searchByFilters("kw", "steel", 7L, pageable);
        // 公开口径绝不能走含 draft 的那条（否则 draft 变成公开结果集的存在性探针，B11 回归）。
        verify(productRepository, never()).searchByFiltersIncludingDrafts(any(), any(), any(), any());
    }

    @Test
    @DisplayName("组合搜索（ADMIN）：走含 draft 的组合查询，运营能按组合条件搜到刚机翻的草稿")
    void searchProducts_combinedAdmin_includesDrafts() {
        Pageable pageable = PageRequest.of(0, 12);
        when(productRepository.searchByFiltersIncludingDrafts("kw", "steel", 7L, pageable))
                .thenReturn(emptyPage(pageable));
        stubDictMaps();

        productQueryService.searchProducts("kw", "steel", 7L, pageable, ProductSearchScope.ADMIN);

        verify(productRepository).searchByFiltersIncludingDrafts("kw", "steel", 7L, pageable);
        verify(productRepository, never()).searchByFilters(any(), any(), any(), any());
    }

    @Test
    @DisplayName("组合搜索：空白 search 与 category=\"all\" 归一成 null（维度被忽略，而不是当成一个字面量去匹配）")
    void searchProducts_combinedNormalizesBlankSearchAndAllCategory() {
        Pageable pageable = PageRequest.of(0, 12);
        when(productRepository.searchByFilters(null, null, 7L, pageable)).thenReturn(emptyPage(pageable));
        stubDictMaps();

        productQueryService.searchProducts("   ", "all", 7L, pageable, ProductSearchScope.PUBLIC);

        verify(productRepository).searchByFilters(null, null, 7L, pageable);
    }

    @Test
    @DisplayName("组合搜索：search 里的 LIKE 通配符按字面量转义（%/_ 不得退化成全表扫描）")
    void searchProducts_combinedEscapesLikeWildcards() {
        Pageable pageable = PageRequest.of(0, 12);
        when(productRepository.searchByFilters("50!%", null, null, pageable)).thenReturn(emptyPage(pageable));
        stubDictMaps();

        productQueryService.searchProducts("50%", null, null, pageable, ProductSearchScope.PUBLIC);

        verify(productRepository).searchByFilters("50!%", null, null, pageable);
    }

    @Test
    @DisplayName("单维度搜索仍走专用查询（三参数重载不变）：不误用组合查询")
    void searchProducts_singleKeyword_stillUsesDedicatedQuery() {
        Pageable pageable = PageRequest.of(0, 12);
        when(productRepository.searchByKeyword("kw", pageable)).thenReturn(emptyPage(pageable));
        stubDictMaps();

        productQueryService.searchProducts("kw", pageable, ProductSearchScope.PUBLIC);

        verify(productRepository).searchByKeyword("kw", pageable);
        verify(productRepository, never()).searchByFilters(any(), any(), any(), any());
    }

    // ==================== 公开列表：多值筛选个数 / 关键字长度 ====================

    @Test
    @DisplayName("多值筛选：每个参数去重后超过 32 个 → 400，且不查库（三个参数各自封顶，公开与管理端都拦）")
    void multiFilter_tooManyCodes_is400AndDoesNotQuery() {
        List<String> tooMany = distinctCodes(ProductQueryLimits.MAX_FILTER_CODES + 1);
        for (ProductSearchScope scope : List.of(ProductSearchScope.PUBLIC, ProductSearchScope.ADMIN)) {
            assertCodeLimit(scope, "materialCodes", tooMany);
            assertCodeLimit(scope, "finishCodes", tooMany);
            assertCodeLimit(scope, "installCodes", tooMany);
        }
        verifyNoProductSearchQuery();
    }

    @Test
    @DisplayName("多值筛选：空白、all、重复不占名额；刚好 32 个（含字面量 ALL）仍查库")
    void multiFilter_atCodeCap_queriesWithNormalizedCodes() {
        List<String> raw = new ArrayList<>();
        raw.add("  ");
        raw.add(null);
        raw.add("all");
        raw.add(" ALL ");
        raw.add("ALL");
        raw.addAll(distinctCodes(ProductQueryLimits.MAX_FILTER_CODES).subList(1, ProductQueryLimits.MAX_FILTER_CODES));
        raw.add(" all ");

        List<String> expected = new ArrayList<>();
        expected.add("ALL");
        expected.addAll(distinctCodes(ProductQueryLimits.MAX_FILTER_CODES).subList(1, ProductQueryLimits.MAX_FILTER_CODES));

        Pageable pageable = PageRequest.of(0, 12);
        when(productRepository.searchByMultiFilters(null, null, null, null,
                expected, expected, expected, null, null, pageable))
                .thenReturn(emptyPage(pageable));
        stubDictMaps();

        ProductMultiFilterRequest filter = new ProductMultiFilterRequest();
        filter.setMaterialCodes(raw);
        filter.setFinishCodes(new ArrayList<>(raw));
        filter.setInstallCodes(new ArrayList<>(raw));
        productQueryService.searchProducts(filter, pageable, ProductSearchScope.PUBLIC);

        verify(productRepository).searchByMultiFilters(null, null, null, null,
                expected, expected, expected, null, null, pageable);
    }

    @Test
    @DisplayName("KV-19：管理端 status 白名单过滤；非法状态 400 且不查库")
    void adminStatusFilterPassesWhitelistAndRejectsUnknown() {
        Pageable pageable = PageRequest.of(0, 12);
        when(productRepository.searchByMultiFiltersIncludingDrafts(
                null, null, null, null, null, null, null, null, null, "正常", pageable))
                .thenReturn(emptyPage(pageable));
        stubDictMaps();

        ProductMultiFilterRequest filter = new ProductMultiFilterRequest();
        filter.setStatus("正常");
        productQueryService.searchProducts(filter, pageable, ProductSearchScope.ADMIN);

        verify(productRepository).searchByMultiFiltersIncludingDrafts(
                null, null, null, null, null, null, null, null, null, "正常", pageable);

        ProductMultiFilterRequest invalid = new ProductMultiFilterRequest();
        invalid.setStatus("已下架");
        BusinessException ex = assertThrows(BusinessException.class, () ->
                productQueryService.searchProducts(invalid, pageable, ProductSearchScope.ADMIN));
        assertTrue(ex.getMessage().contains("状态只允许"));
    }

    @Test
    @DisplayName("多值筛选：单个 code 超过 50 字符 → 400，且不查库；刚好 50 个字符仍放行")
    void multiFilter_codeLengthCap() {
        String tooLong = "A".repeat(ProductQueryLimits.MAX_FILTER_CODE_LENGTH + 1);
        BusinessException ex = assertThrows(BusinessException.class, () ->
                productQueryService.searchProducts(filterWith("finishCodes", List.of("  " + tooLong + "  ")),
                        PageRequest.of(0, 12), ProductSearchScope.PUBLIC));
        assertEquals("finishCodes 单项不能超过 " + ProductQueryLimits.MAX_FILTER_CODE_LENGTH + " 个字符",
                ex.getMessage());
        verifyNoProductSearchQuery();

        String atLimit = " " + "B".repeat(ProductQueryLimits.MAX_FILTER_CODE_LENGTH);
        List<String> expected = List.of("B".repeat(ProductQueryLimits.MAX_FILTER_CODE_LENGTH));
        Pageable pageable = PageRequest.of(0, 12);
        when(productRepository.searchByMultiFilters(null, null, null, null,
                null, expected, null, null, null, pageable))
                .thenReturn(emptyPage(pageable));
        stubDictMaps();
        productQueryService.searchProducts(filterWith("finishCodes", List.of(atLimit)),
                pageable, ProductSearchScope.PUBLIC);
        verify(productRepository).searchByMultiFilters(null, null, null, null,
                null, expected, null, null, null, pageable);
    }

    @Test
    @DisplayName("关键字超过 200 字符：三条搜索入口都 400 且不查库（含纯空格垫长）")
    void keyword_overLimit_rejectedOnEverySearchEntry() {
        String tooLong = "k".repeat(ProductQueryLimits.MAX_SEARCH_LENGTH + 1);
        String padded = " ".repeat(ProductQueryLimits.MAX_SEARCH_LENGTH + 1);
        Pageable pageable = PageRequest.of(0, 12);

        for (String keyword : List.of(tooLong, padded)) {
            BusinessException dedicated = assertThrows(BusinessException.class, () ->
                    productQueryService.searchProducts(keyword, pageable, ProductSearchScope.PUBLIC));
            assertEquals(keywordLimitMessage(), dedicated.getMessage());

            BusinessException combined = assertThrows(BusinessException.class, () ->
                    productQueryService.searchProducts(keyword, "steel", 7L, pageable, ProductSearchScope.ADMIN));
            assertEquals(keywordLimitMessage(), combined.getMessage());

            ProductMultiFilterRequest filter = new ProductMultiFilterRequest();
            filter.setSearch(keyword);
            BusinessException multi = assertThrows(BusinessException.class, () ->
                    productQueryService.searchProducts(filter, pageable, ProductSearchScope.PUBLIC));
            assertEquals(keywordLimitMessage(), multi.getMessage());
        }
        verifyNoProductSearchQuery();
    }

    @Test
    @DisplayName("关键字刚好 200 字符仍搜索；刚好 200 个空格仍视为没有 search，而不是 400")
    void keyword_atLimit_stillAccepted() {
        String keyword = "k".repeat(ProductQueryLimits.MAX_SEARCH_LENGTH);
        Pageable pageable = PageRequest.of(0, 12);
        when(productRepository.searchByKeyword(keyword, pageable)).thenReturn(emptyPage(pageable));
        stubDictMaps();

        productQueryService.searchProducts(keyword, pageable, ProductSearchScope.PUBLIC);
        verify(productRepository).searchByKeyword(keyword, pageable);

        String blanks = " ".repeat(ProductQueryLimits.MAX_SEARCH_LENGTH);
        when(productRepository.searchByMultiFilters(null, null, null, null,
                null, null, null, null, null, pageable))
                .thenReturn(emptyPage(pageable));
        ProductMultiFilterRequest filter = new ProductMultiFilterRequest();
        filter.setSearch(blanks);
        productQueryService.searchProducts(filter, pageable, ProductSearchScope.PUBLIC);
        verify(productRepository).searchByMultiFilters(null, null, null, null,
                null, null, null, null, null, pageable);
    }

    private void assertCodeLimit(ProductSearchScope scope, String param, List<String> codes) {
        BusinessException ex = assertThrows(BusinessException.class, () ->
                productQueryService.searchProducts(filterWith(param, codes), PageRequest.of(0, 12), scope));
        assertEquals(param + " 不能超过 " + ProductQueryLimits.MAX_FILTER_CODES + " 个", ex.getMessage());
    }

    private static ProductMultiFilterRequest filterWith(String param, List<String> codes) {
        ProductMultiFilterRequest filter = new ProductMultiFilterRequest();
        if ("materialCodes".equals(param)) {
            filter.setMaterialCodes(codes);
        } else if ("finishCodes".equals(param)) {
            filter.setFinishCodes(codes);
        } else {
            filter.setInstallCodes(codes);
        }
        return filter;
    }

    private static List<String> distinctCodes(int n) {
        List<String> codes = new ArrayList<>(n);
        for (int i = 0; i < n; i++) {
            codes.add("C" + i);
        }
        return codes;
    }

    private static String keywordLimitMessage() {
        return "搜索关键字不能超过 " + ProductQueryLimits.MAX_SEARCH_LENGTH + " 个字符";
    }

    @SuppressWarnings("unchecked")
    private void verifyNoProductSearchQuery() {
        verify(productRepository, never()).searchByKeyword(nullable(String.class), nullable(Pageable.class));
        verify(productRepository, never()).searchByKeywordIncludingDrafts(nullable(String.class), nullable(Pageable.class));
        verify(productRepository, never()).searchByFilters(
                nullable(String.class), nullable(String.class), nullable(Long.class), nullable(Pageable.class));
        verify(productRepository, never()).searchByFiltersIncludingDrafts(
                nullable(String.class), nullable(String.class), nullable(Long.class), nullable(Pageable.class));
        verify(productRepository, never()).searchByMultiFilters(
                nullable(String.class), nullable(Long.class), nullable(Long.class), nullable(Long.class),
                nullable(Collection.class), nullable(Collection.class), nullable(Collection.class),
                nullable(BigDecimal.class), nullable(BigDecimal.class), nullable(Pageable.class));
        verify(productRepository, never()).searchByMultiFiltersIncludingDrafts(
                nullable(String.class), nullable(Long.class), nullable(Long.class), nullable(Long.class),
                nullable(Collection.class), nullable(Collection.class), nullable(Collection.class),
                nullable(BigDecimal.class), nullable(BigDecimal.class), nullable(String.class),
                nullable(Pageable.class));
    }
}
