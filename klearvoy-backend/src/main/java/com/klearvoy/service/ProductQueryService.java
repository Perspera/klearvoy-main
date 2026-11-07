package com.klearvoy.service;

import com.klearvoy.common.LikePattern;
import com.klearvoy.common.ProductQueryLimits;
import com.klearvoy.common.ProductSearchScope;
import com.klearvoy.common.QueryGuard;
import com.klearvoy.common.StableSort;
import com.klearvoy.dto.request.ProductMultiFilterRequest;
import com.klearvoy.dto.response.DictTranslationResponse;
import com.klearvoy.dto.response.ProductCategoryResponse;
import com.klearvoy.dto.response.ProductCategoryTranslationResponse;
import com.klearvoy.dto.response.ProductFinishResponse;
import com.klearvoy.dto.response.ProductImageResponse;
import com.klearvoy.dto.response.ProductMaterialResponse;
import com.klearvoy.dto.response.ProductResponse;
import com.klearvoy.dto.response.ProductStyleResponse;
import com.klearvoy.dto.response.ProductStyleTranslationResponse;
import com.klearvoy.dto.response.ProductTranslationResponse;
import com.klearvoy.dto.response.ProductVariantResponse;
import com.klearvoy.dto.response.SeriesTranslationResponse;
import com.klearvoy.dto.response.SurfaceFinishTranslationResponse;
import com.klearvoy.entity.Product;
import com.klearvoy.entity.ProductCategory;
import com.klearvoy.entity.ProductCategoryTranslation;
import com.klearvoy.entity.ProductFinish;
import com.klearvoy.entity.ProductImage;
import com.klearvoy.entity.ProductMaterial;
import com.klearvoy.entity.ProductStyle;
import com.klearvoy.entity.ProductStyleTranslation;
import com.klearvoy.entity.ProductVariant;
import com.klearvoy.entity.Series;
import com.klearvoy.entity.SeriesTranslation;
import com.klearvoy.entity.SurfaceFinishTranslation;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.ProductCategoryTranslationRepository;
import com.klearvoy.repository.ProductFinishRepository;
import com.klearvoy.repository.ProductImageRepository;
import com.klearvoy.repository.ProductMaterialRepository;
import com.klearvoy.repository.ProductRepository;
import com.klearvoy.repository.ProductStyleTranslationRepository;
import com.klearvoy.repository.ProductVariantRepository;
import com.klearvoy.repository.SeriesTranslationRepository;
import com.klearvoy.repository.SurfaceFinishTranslationRepository;
import com.klearvoy.service.translation.ProductTranslationStore;
import com.klearvoy.service.translation.TranslationStoreRegistry;
import com.klearvoy.util.Csv;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.Objects;

/**
 * 产品的只读查询与响应映射（从 {@code ProductService} 抽出，行为不变）。
 *
 * <p><b>为什么装配链在这里而不是在 ProductService</b>：{@code assembleSingle / assemble / loadContext /
 * load* / imagesFor / Context} 是**读写两侧共用**的——写路径（{@code ProductService#createProduct /
 * copyProduct / updateProduct}）落库后也要回一份完整响应。放在本类后依赖方向恒为
 * {@code ProductService → ProductQueryService}；**本类不得反向引用 ProductService**（否则成构造器循环依赖）。
 * 因此 {@link #assembleSingle}、{@link #translationsOf}、{@link #displayName} 对包外可见，供写路径直接调用。
 *
 * <p>事务口径与抽取前一致：{@code exportProductsCsv} 的 {@code @Transactional(readOnly = true)}
 * 留在 {@code ProductService} 的公开入口上（原始位置），本类自身不开事务。
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class ProductQueryService {

    /** CSV 表头（列序与导出口径的唯一定义处：改这里就是改导出的列）。 */
    static final String CSV_HEADER = "编码,中文名称,英文名称,材质,安装方式,产品系列,子类型,状态,创建时间";

    /**
     * 单次导出的行数上限。见 {@link #exportProductsCsv} 的 javadoc。
     *
     * <p>5000 的来历：全量目录远小于它时形同不存在，而真到几十万行时一次导出对 Excel 与
     * 服务端都无意义——导出是给运营线下校对的，不是数据备份通道。
     */
    public static final int CSV_EXPORT_MAX_ROWS = 5000;

    /** 导出分块大小：与列表读路径同一上限（{@link QueryGuard#MAX_SIZE}）。 */
    private static final int CSV_EXPORT_CHUNK = QueryGuard.MAX_SIZE;

    private final ProductRepository productRepository;
    private final ProductTranslationStore store;
    private final SeriesTranslationRepository seriesTranslationRepository;
    private final ProductMaterialRepository productMaterialRepository;
    private final ProductFinishRepository productFinishRepository;
    private final ProductVariantRepository productVariantRepository;
    private final ProductImageRepository productImageRepository;
    private final ProductCategoryTranslationRepository productCategoryTranslationRepository;
    private final ProductStyleTranslationRepository productStyleTranslationRepository;
    private final SurfaceFinishTranslationRepository surfaceFinishTranslationRepository;
    private final DictLookupService dictLookupService;

    private Map<String, String> getMaterialNameMap() {
        return dictLookupService.materialNameMap();
    }

    private Map<String, String> getInstallationMethodNameMap() {
        return dictLookupService.installationMethodNameMap();
    }

    // ==================== 翻译装载 / 组装 ====================

    /**
     * 批量装载一批产品的翻译行，按 productId 分组（一次查询，避免列表页 N+1）。
     *
     * <p>实现已抽到 {@link TranslationStoreRegistry#loadGrouped}。
     */
    private Map<Long, Map<String, ProductTranslationResponse>> loadTranslations(Collection<Product> products) {
        return TranslationStoreRegistry.loadGrouped(store, products);
    }

    /**
     * 批量装载一批产品所属**系列**的译文行，按 seriesId 分组（一次查询，避免列表页 N+1）。
     *
     * <p>V9 起 series 的名称在 {@code series_translations} 里，产品响应要带 {@code seriesTranslations}
     * （反规范化），故与产品译文一样批量装载，而不是逐条查。
     */
    private Map<Long, Map<String, SeriesTranslationResponse>> loadSeriesTranslations(Collection<Product> products) {
        if (products == null || products.isEmpty()) {
            return Collections.emptyMap();
        }
        List<Long> seriesIds = products.stream()
                .map(Product::getSeries)
                .filter(Objects::nonNull)
                .map(Series::getId)
                .filter(Objects::nonNull)
                .distinct()
                .toList();
        if (seriesIds.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<Long, Map<String, SeriesTranslationResponse>> grouped = new HashMap<>();
        for (SeriesTranslation row : seriesTranslationRepository.findBySeriesIdIn(seriesIds)) {
            grouped.computeIfAbsent(row.getSeries().getId(), k -> new LinkedHashMap<>())
                    .put(row.getLang(), SeriesTranslationResponse.fromEntity(row));
        }
        return grouped;
    }

    /** 单个产品的译文行（写路径的操作日志名与响应回读用）。 */
    public Map<String, ProductTranslationResponse> translationsOf(Product product) {
        return loadTranslations(List.of(product)).getOrDefault(product.getId(), Collections.emptyMap());
    }

    // ==================== 多值维度批量装载（V14）====================

    /** 产品 ↔ 材质（复合材质拆分后每产品多条），按 productId 分组，按展示顺序排序。 */
    private Map<Long, List<ProductMaterialResponse>> loadMaterials(Collection<Long> productIds) {
        if (productIds == null || productIds.isEmpty()) {
            return Collections.emptyMap();
        }
        List<ProductMaterial> rows = productMaterialRepository.findByProductIdIn(productIds);
        if (rows.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<Long, Map<String, DictTranslationResponse>> translations = dictLookupService.materialTranslations();
        Map<Long, List<ProductMaterialResponse>> grouped = new HashMap<>();
        for (ProductMaterial row : rows) {
            Long pid = row.getProduct() == null ? null : row.getProduct().getId();
            if (pid == null) {
                continue;
            }
            Long materialId = row.getMaterial() == null ? null : row.getMaterial().getId();
            Map<String, DictTranslationResponse> tr = materialId == null
                    ? Collections.emptyMap()
                    : translations.getOrDefault(materialId, Collections.emptyMap());
            grouped.computeIfAbsent(pid, k -> new ArrayList<>()).add(ProductMaterialResponse.fromEntity(row, tr));
        }
        grouped.values().forEach(list -> list.sort(Comparator
                .comparing(ProductMaterialResponse::getSortOrder, Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(ProductMaterialResponse::getMaterialId, Comparator.nullsLast(Comparator.naturalOrder()))));
        return grouped;
    }

    /** 产品 ↔ 表面处理/颜色（多值拆分后每产品多条），按 productId 分组，按展示顺序排序。 */
    private Map<Long, List<ProductFinishResponse>> loadFinishes(Collection<Long> productIds) {
        if (productIds == null || productIds.isEmpty()) {
            return Collections.emptyMap();
        }
        List<ProductFinish> rows = productFinishRepository.findByProductIdIn(productIds);
        if (rows.isEmpty()) {
            return Collections.emptyMap();
        }
        List<Long> finishIds = rows.stream()
                .map(ProductFinish::getFinish)
                .filter(Objects::nonNull)
                .map(f -> f.getId())
                .filter(Objects::nonNull)
                .distinct()
                .toList();
        Map<Long, Map<String, SurfaceFinishTranslationResponse>> translations = new HashMap<>();
        if (!finishIds.isEmpty()) {
            for (SurfaceFinishTranslation row : surfaceFinishTranslationRepository.findByFinishIdIn(finishIds)) {
                translations.computeIfAbsent(row.getFinish().getId(), k -> new LinkedHashMap<>())
                        .put(row.getLang(), SurfaceFinishTranslationResponse.fromEntity(row));
            }
        }
        Map<Long, List<ProductFinishResponse>> grouped = new HashMap<>();
        for (ProductFinish row : rows) {
            Long pid = row.getProduct() == null ? null : row.getProduct().getId();
            if (pid == null) {
                continue;
            }
            Long finishId = row.getFinish() == null ? null : row.getFinish().getId();
            Map<String, SurfaceFinishTranslationResponse> tr = finishId == null
                    ? Collections.emptyMap()
                    : translations.getOrDefault(finishId, Collections.emptyMap());
            grouped.computeIfAbsent(pid, k -> new ArrayList<>()).add(ProductFinishResponse.fromEntity(row, tr));
        }
        grouped.values().forEach(list -> list.sort(Comparator
                .comparing(ProductFinishResponse::getSortOrder, Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(ProductFinishResponse::getFinishId, Comparator.nullsLast(Comparator.naturalOrder()))));
        return grouped;
    }

    /** 产品变体/SKU（规格 × 安装方式），按 productId 分组，按展示顺序排序。 */
    private Map<Long, List<ProductVariantResponse>> loadVariants(Collection<Long> productIds) {
        if (productIds == null || productIds.isEmpty()) {
            return Collections.emptyMap();
        }
        List<ProductVariant> rows = productVariantRepository.findByProductIdIn(productIds);
        if (rows.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<Long, List<ProductVariantResponse>> grouped = new HashMap<>();
        for (ProductVariant row : rows) {
            Long pid = row.getProduct() == null ? null : row.getProduct().getId();
            if (pid == null) {
                continue;
            }
            grouped.computeIfAbsent(pid, k -> new ArrayList<>()).add(ProductVariantResponse.fromEntity(row));
        }
        grouped.values().forEach(list -> list.sort(Comparator
                .comparing(ProductVariantResponse::getSortOrder, Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(ProductVariantResponse::getId, Comparator.nullsLast(Comparator.naturalOrder()))));
        return grouped;
    }

    /**
     * 产品图片（{@code product_images}），按 productId 分组，封面在前、再按展示顺序。
     *
     * <p>某产品在 {@code product_images} 无行时由 {@link ProductImageResponse#legacyFromProduct} 回退合成，
     * 保证历史 demo 数据在详情页仍有图。
     */
    private Map<Long, List<ProductImageResponse>> loadImages(Collection<Product> products) {
        if (products == null || products.isEmpty()) {
            return Collections.emptyMap();
        }
        List<Long> ids = products.stream().map(Product::getId).filter(Objects::nonNull).toList();
        Map<Long, List<ProductImageResponse>> grouped = new HashMap<>();
        if (!ids.isEmpty()) {
            for (ProductImage row : productImageRepository.findByProductIdIn(ids)) {
                Long pid = row.getProduct() == null ? null : row.getProduct().getId();
                if (pid == null) {
                    continue;
                }
                grouped.computeIfAbsent(pid, k -> new ArrayList<>()).add(ProductImageResponse.fromEntity(row));
            }
        }
        grouped.values().forEach(list -> list.sort(Comparator
                .comparing((ProductImageResponse i) -> Boolean.TRUE.equals(i.getIsCover()) ? 0 : 1)
                .thenComparing(ProductImageResponse::getSortOrder, Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(ProductImageResponse::getId, Comparator.nullsLast(Comparator.naturalOrder()))));
        return grouped;
    }

    /** 本页产品的类目（去重后批量装载译文）。 */
    private Map<Long, ProductCategoryResponse> loadCategories(Collection<Product> products) {
        if (products == null || products.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<Long, ProductCategory> categories = new LinkedHashMap<>();
        for (Product p : products) {
            ProductCategory c = p.getCategory();
            if (c != null && c.getId() != null) {
                categories.putIfAbsent(c.getId(), c);
            }
        }
        if (categories.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<Long, Map<String, ProductCategoryTranslationResponse>> translations = new HashMap<>();
        for (ProductCategoryTranslation row : productCategoryTranslationRepository.findByCategoryIdIn(categories.keySet())) {
            translations.computeIfAbsent(row.getCategory().getId(), k -> new LinkedHashMap<>())
                    .put(row.getLang(), ProductCategoryTranslationResponse.fromEntity(row));
        }
        Map<Long, ProductCategoryResponse> out = new HashMap<>();
        for (ProductCategory c : categories.values()) {
            out.put(c.getId(), ProductCategoryResponse.fromEntity(c,
                    translations.getOrDefault(c.getId(), Collections.emptyMap())));
        }
        return out;
    }

    /** 本页产品的风格系列（去重后批量装载译文）。 */
    private Map<Long, ProductStyleResponse> loadStyles(Collection<Product> products) {
        if (products == null || products.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<Long, ProductStyle> styles = new LinkedHashMap<>();
        for (Product p : products) {
            ProductStyle s = p.getStyle();
            if (s != null && s.getId() != null) {
                styles.putIfAbsent(s.getId(), s);
            }
        }
        if (styles.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<Long, Map<String, ProductStyleTranslationResponse>> translations = new HashMap<>();
        for (ProductStyleTranslation row : productStyleTranslationRepository.findByStyleIdIn(styles.keySet())) {
            translations.computeIfAbsent(row.getStyle().getId(), k -> new LinkedHashMap<>())
                    .put(row.getLang(), ProductStyleTranslationResponse.fromEntity(row));
        }
        Map<Long, ProductStyleResponse> out = new HashMap<>();
        for (ProductStyle s : styles.values()) {
            out.put(s.getId(), ProductStyleResponse.fromEntity(s,
                    translations.getOrDefault(s.getId(), Collections.emptyMap())));
        }
        return out;
    }

    /** 一次装载一页产品所需的全部关联，避免逐条查询（N+1）。 */
    private Context loadContext(Collection<Product> products) {
        if (products == null || products.isEmpty()) {
            return Context.empty();
        }
        List<Long> ids = products.stream().map(Product::getId).filter(Objects::nonNull).toList();
        return new Context(
                loadTranslations(products),
                loadSeriesTranslations(products),
                loadMaterials(ids),
                loadFinishes(ids),
                loadVariants(ids),
                loadImages(products),
                loadCategories(products),
                loadStyles(products));
    }

    private ProductResponse assemble(Product product, Context ctx) {
        Long pid = product.getId();
        ProductCategoryResponse category = product.getCategory() == null
                ? null
                : ctx.categories().get(product.getCategory().getId());
        ProductStyleResponse style = product.getStyle() == null
                ? null
                : ctx.styles().get(product.getStyle().getId());
        return ProductResponse.fromEntity(product, getMaterialNameMap(), getInstallationMethodNameMap(),
                ctx.translations().getOrDefault(pid, Collections.emptyMap()),
                product.getSeries() == null ? Collections.emptyMap()
                        : ctx.seriesTranslations().getOrDefault(product.getSeries().getId(), Collections.emptyMap()),
                category,
                style,
                ctx.materials().getOrDefault(pid, Collections.emptyList()),
                ctx.finishes().getOrDefault(pid, Collections.emptyList()),
                ctx.variants().getOrDefault(pid, Collections.emptyList()),
                imagesFor(product, ctx));
    }

    /** 结构化图片；无 {@code product_images} 行时回退到遗留 image_path/image_paths。 */
    private List<ProductImageResponse> imagesFor(Product product, Context ctx) {
        List<ProductImageResponse> images = ctx.images().getOrDefault(product.getId(), Collections.emptyList());
        if (images.isEmpty()) {
            return ProductImageResponse.legacyFromProduct(product);
        }
        return images;
    }

    /** 单个产品 → 响应（写路径落库后回响应也走这里）。 */
    public ProductResponse assembleSingle(Product product) {
        return assemble(product, loadContext(List.of(product)));
    }

    /**
     * 把一页产品实体组装成响应：一次批量装载产品译文、系列译文与全部多值维度（各一次查询，避免 N+1）。
     * **所有分页读路径共用本方法**。
     */
    private Page<ProductResponse> toResponsePage(Page<Product> page) {
        Context ctx = loadContext(page.getContent());
        return page.map(p -> assemble(p, ctx));
    }

    /** 一页产品所需的全部已装载关联（一次装载、多次复用）。 */
    private record Context(
            Map<Long, Map<String, ProductTranslationResponse>> translations,
            Map<Long, Map<String, SeriesTranslationResponse>> seriesTranslations,
            Map<Long, List<ProductMaterialResponse>> materials,
            Map<Long, List<ProductFinishResponse>> finishes,
            Map<Long, List<ProductVariantResponse>> variants,
            Map<Long, List<ProductImageResponse>> images,
            Map<Long, ProductCategoryResponse> categories,
            Map<Long, ProductStyleResponse> styles) {

        static Context empty() {
            return new Context(Collections.emptyMap(), Collections.emptyMap(), Collections.emptyMap(),
                    Collections.emptyMap(), Collections.emptyMap(), Collections.emptyMap(),
                    Collections.emptyMap(), Collections.emptyMap());
        }
    }

    /** 操作日志用的显示名：优先 zh，其次 en（名称恒非空，V8 保证每产品有 zh+en 行）。 */
    public String displayName(Product product) {
        return TranslationStoreRegistry.displayName(
                store, Map.of(product.getId(), translationsOf(product)), product.getId());
    }

    /**
     * 产品列表（无过滤维度）。**可见范围由 {@code scope} 决定**：
     * <ul>
     *   <li>{@link ProductSearchScope#PUBLIC} → 只含发布态（{@code status = '正常'}）；</li>
     *   <li>{@link ProductSearchScope#ADMIN} → 未软删除的全量（含停用 / 测试中，不含回收站）。</li>
     * </ul>
     *
     * <p>⚠️ <b>有意不提供不带 scope 的重载</b>：本方法由公开列表与后台列表**共用编排**
     * （{@code ProductController#queryProducts}），少传一个参数就静默变成"访客能看见停用品"
     * 或"运营看不见停用品"，前者是缺陷、后者让运营无法把记录改回正常。让编译器替我们问一句
     * 比让两者之一静默错掉便宜。
     */
    public Page<ProductResponse> getAllProducts(Pageable pageable, ProductSearchScope scope) {
        Page<Product> page = scope == ProductSearchScope.ADMIN
                ? productRepository.findAdminActive(pageable)
                : productRepository.findPublished(pageable);
        return toResponsePage(page);
    }

    /** 回收站列表（V22）：只看已软删除的记录，按删除时间倒序。 */
    public Page<ProductResponse> getDeletedProducts(Pageable pageable) {
        return toResponsePage(productRepository.findDeleted(pageable));
    }

    /**
     * 管理端详情：**包含已软删除的记录**，也不筛发布态。
     *
     * <p>与 {@link #getPublishedProductById} 分开是刻意的：公开详情对已删、停产、测试中
     * 一律 404，但回收站里必须能点开看内容（"这是不是我删错的那条"），否则运营只能盲恢复。
     * 停产 / 测试中同样必须看得见，否则无法改回 {@link Product#STATUS_PUBLISHED}。
     */
    public ProductResponse getProductForAdmin(Long id) {
        Product product = productRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("产品", "id", id));
        return assembleSingle(product);
    }

    /**
     * 未软删除的产品，**不筛发布态**。
     *
     * <p>译文管理校对后刷新走这里：停产 / 测试中仍要能校对。公开详情不要调用本方法——
     * 知道 id 就能把未发布记录整条取走。公开入口用 {@link #getPublishedProductById}。
     *
     * <p>软删除在这里等同不存在。为什么不在 {@code Repository#findById} 上过滤：
     * delete / restore / purge 以及 {@link #getProductForAdmin} 都必须读得到已删行。
     */
    public ProductResponse getProductById(Long id) {
        Product product = productRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("产品", "id", id));
        if (product.isDeleted()) {
            throw new ResourceNotFoundException("产品", "id", id);
        }
        return assembleSingle(product);
    }

    /**
     * 公开详情：与 {@code ProductRepository#findPublished} 同一条记录级谓词
     * （未软删除且 {@code status =} {@link Product#STATUS_PUBLISHED}）。其余 404，
     * 与「没有这条记录」同形——不能靠把 status 字段置 null 冒充不可见。
     *
     * <p>不额外要求存在 reviewed 译文。公开列表会包含「只有 draft 译文」的发布态产品，
     * 详情必须同口径；reviewed 只约束搜索关键字那一支 EXISTS，不是记录级可见性。
     */
    public ProductResponse getPublishedProductById(Long id) {
        Product product = productRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("产品", "id", id));
        if (!isPubliclyListable(product)) {
            throw new ResourceNotFoundException("产品", "id", id);
        }
        return assembleSingle(product);
    }

    /**
     * 公开按公司编码取详情。谓词与 {@link #getPublishedProductById} 相同。
     *
     * <p>{@code findByCompanyCode} 已经排除软删除；这里再挡非发布态，避免两条公开入口口径分叉。
     */
    public ProductResponse getPublishedProductByCompanyCode(String companyCode) {
        Product product = productRepository.findByCompanyCode(companyCode)
                .orElseThrow(() -> new ResourceNotFoundException("产品", "companyCode", companyCode));
        if (!isPubliclyListable(product)) {
            throw new ResourceNotFoundException("产品", "companyCode", companyCode);
        }
        return assembleSingle(product);
    }

    /**
     * 公开列表的记录级谓词：未软删除，且 status 等于 {@link Product#STATUS_PUBLISHED}。
     * 用常量而不是再写一份「正常」字面量，避免和 JPQL 谓词各漂移一份。
     */
    private static boolean isPubliclyListable(Product product) {
        return !product.isDeleted() && Product.STATUS_PUBLISHED.equals(product.getStatus());
    }

    /**
     * 关键字搜索。**可见范围由 {@code scope} 决定**：
     * <ul>
     *   <li>{@link ProductSearchScope#PUBLIC} → 只命中 reviewed 译文，且不按 {@code shtModel} 命中；</li>
     *   <li>{@link ProductSearchScope#ADMIN} → 含 draft 译文、含停用，但排除已软删除
     *       （与后台列表、CSV 导出同口径；已删记录只在回收站）。</li>
     * </ul>
     */
    public Page<ProductResponse> searchProducts(String keyword, Pageable pageable, ProductSearchScope scope) {
        rejectOversizedKeyword(keyword);
        String escaped = LikePattern.escape(keyword);
        Page<Product> page = scope == ProductSearchScope.ADMIN
                ? productRepository.searchByKeywordIncludingDrafts(escaped, pageable)
                : productRepository.searchByKeyword(escaped, pageable);
        return toResponsePage(page);
    }

    /**
     * **组合搜索**：{@code search} / {@code material} / {@code seriesId} 三者可同时生效（AND）。
     * 公开端传 {@link ProductSearchScope#PUBLIC}（只命中 reviewed），管理端传
     * {@link ProductSearchScope#ADMIN}（含 draft）。
     */
    public Page<ProductResponse> searchProducts(String keyword, String material, Long seriesId,
                                                Pageable pageable, ProductSearchScope scope) {
        rejectOversizedKeyword(keyword);
        String escaped = (keyword == null || keyword.isBlank()) ? null : LikePattern.escape(keyword);
        String materialFilter = (material == null || material.isEmpty() || "all".equals(material)) ? null : material;
        Page<Product> page = scope == ProductSearchScope.ADMIN
                ? productRepository.searchByFiltersIncludingDrafts(escaped, materialFilter, seriesId, pageable)
                : productRepository.searchByFilters(escaped, materialFilter, seriesId, pageable);
        return toResponsePage(page);
    }

    /**
     * **多维筛选**（T03）：类目 / 风格系列 / 结构系列 / 材质 / 表面处理 / 安装方式 / 尺寸区间
     * 七个维度可同时生效（AND）。归一化（空白 search、空集合、"all"）后交给
     * {@code ProductRepository#searchByMultiFilters*}（EXISTS 子查询，分页留在 DB）。
     * 关键字与每个多值参数有上限，超限 400，见 {@link ProductQueryLimits}。
     *
     * <p>公开端传 {@link ProductSearchScope#PUBLIC}（只命中 reviewed），管理端传
     * {@link ProductSearchScope#ADMIN}（含 draft）。
     */
    public Page<ProductResponse> searchProducts(ProductMultiFilterRequest filter, Pageable pageable,
                                                ProductSearchScope scope) {
        String search = normalizeSearch(filter.getSearch());
        List<String> materialCodes = normalizeCodes(filter.getMaterialCodes(), "materialCodes");
        List<String> finishCodes = normalizeCodes(filter.getFinishCodes(), "finishCodes");
        List<String> installCodes = normalizeCodes(filter.getInstallCodes(), "installCodes");
        String status = scope == ProductSearchScope.ADMIN ? normalizeStatus(filter.getStatus()) : null;
        Page<Product> page = scope == ProductSearchScope.ADMIN
                ? productRepository.searchByMultiFiltersIncludingDrafts(search, filter.getCategoryId(),
                        filter.getStyleId(), filter.getSeriesId(), materialCodes, finishCodes, installCodes,
                        filter.getSizeMin(), filter.getSizeMax(), status, pageable)
                : productRepository.searchByMultiFilters(search, filter.getCategoryId(),
                        filter.getStyleId(), filter.getSeriesId(), materialCodes, finishCodes, installCodes,
                        filter.getSizeMin(), filter.getSizeMax(), pageable);
        return toResponsePage(page);
    }

    /** KV-19：管理端状态筛选白名单；空白 / {@code all} 视为不筛选。发布态引用常量，避免字面量漂移。 */
    private static final Set<String> ALLOWED_STATUSES =
            Set.of(Product.STATUS_PUBLISHED, "测试中", "停产");

    private static String normalizeStatus(String status) {
        if (status == null || status.isBlank() || "all".equals(status)) {
            return null;
        }
        if (!ALLOWED_STATUSES.contains(status)) {
            throw new BusinessException("状态只允许 正常/测试中/停产");
        }
        return status;
    }

    /** 原始长度超限即 400。空白关键字在各入口仍按原口径处理（专用查询保留、组合/多维视为没有 search）。 */
    private static void rejectOversizedKeyword(String keyword) {
        if (keyword != null && keyword.length() > ProductQueryLimits.MAX_SEARCH_LENGTH) {
            throw new BusinessException(
                    "搜索关键字不能超过 " + ProductQueryLimits.MAX_SEARCH_LENGTH + " 个字符");
        }
    }

    private static String normalizeSearch(String keyword) {
        rejectOversizedKeyword(keyword);
        return (keyword == null || keyword.isBlank()) ? null : LikePattern.escape(keyword.trim());
    }

    /**
     * 归一化多值 code：去空白、丢弃空串与 {@code "all"}、去重。结果为空返回 null（= 该维度不生效）。
     * 去重后的个数、以及单个 code 的长度都有上限，超限 400——上限之前这条 {@code IN} 列表不封顶。
     */
    private static List<String> normalizeCodes(List<String> codes, String paramName) {
        if (codes == null || codes.isEmpty()) {
            return null;
        }
        LinkedHashSet<String> cleaned = new LinkedHashSet<>();
        for (String raw : codes) {
            if (!ProductQueryLimits.isEffectiveCode(raw)) {
                continue;
            }
            String code = raw.trim();
            if (code.length() > ProductQueryLimits.MAX_FILTER_CODE_LENGTH) {
                throw new BusinessException(paramName + " 单项不能超过 "
                        + ProductQueryLimits.MAX_FILTER_CODE_LENGTH + " 个字符");
            }
            cleaned.add(code);
            if (cleaned.size() > ProductQueryLimits.MAX_FILTER_CODES) {
                throw new BusinessException(paramName + " 不能超过 "
                        + ProductQueryLimits.MAX_FILTER_CODES + " 个");
            }
        }
        return cleaned.isEmpty() ? null : List.copyOf(cleaned);
    }

    /**
     * 材质维度单查。**可见范围由 {@code scope} 决定**（与 {@link #getAllProducts} 同口径：
     * PUBLIC 只含发布态、ADMIN 全量）。{@code material} 为空的语义由调用方保证。
     */
    public Page<ProductResponse> getProductsByMaterial(String material, Pageable pageable,
                                                       ProductSearchScope scope) {
        // KV-21：遗留公开端点也走材质 code 长度上限，避免与主列表的 code 口径分叉。
        if (material != null && material.length() > ProductQueryLimits.MAX_FILTER_CODE_LENGTH) {
            throw new BusinessException("材质编码不能超过 "
                    + ProductQueryLimits.MAX_FILTER_CODE_LENGTH + " 个字符");
        }
        Page<Product> page = scope == ProductSearchScope.ADMIN
                ? productRepository.findByMaterial(material, pageable)
                : productRepository.findPublishedByMaterial(material, pageable);
        return toResponsePage(page);
    }

    /**
     * OP-71：详情页"相关产品"此前走 findAll(size=500) 全量 + 内存过滤——产品超 500 条后
     * 同系列推荐静默变少。改为按 seriesId 分页查询，DB 只返回需要的条数。
     *
     * <p>**可见范围由 {@code scope} 决定**（同上）：公开面的"相关产品"不该推荐停用品 ——
     * 那等于从另一个入口把已下架的产品又递到访客眼前。
     */
    public Page<ProductResponse> getProductsBySeriesId(Long seriesId, Pageable pageable,
                                                       ProductSearchScope scope) {
        Page<Product> page = scope == ProductSearchScope.ADMIN
                ? productRepository.findBySeriesId(seriesId, pageable)
                : productRepository.findPublishedBySeriesId(seriesId, pageable);
        return toResponsePage(page);
    }

    /**
     * 管理端查重口径：编码是否已被<b>任一未删除</b>产品占用。
     *
     * <p>故意不过滤 {@code status}。停产 / 测试中的记录同样占码，后台新建必须拦住；
     * 软删除的记录不占码，允许重建同编码。公开面「是否存在」不是这个方法的职责
     * （访客不该知道未发布编码）。
     */
    public boolean checkCompanyCodeExists(String companyCode) {
        return productRepository.existsByCompanyCode(companyCode);
    }

    /**
     * 响应头/BOM 写入回调。
     *
     * <p>为什么不在控制器里直接写：{@code setContentType} 本身不提交响应，但写 BOM 的字节会，
     * 之后任何查询异常都无法再变成 JSON 错误（{@code sendError} 抛
     * "response already committed"），客户端只会拿到一份截断 CSV。把"写头"推迟到**首块查询
     * 成功之后**，失败路径就仍在响应未提交状态。
     */
    @FunctionalInterface
    public interface CsvResponsePreparer {
        void prepare(java.io.OutputStream outputStream) throws java.io.IOException;
    }

    /**
     * CSV 导出取数。事务边界仍由 {@code ProductService#exportProductsCsv} 上的
     * {@code @Transactional(readOnly = true)} 开（抽取前的原始位置），本方法不开事务。
     *
     * <p><b>为什么分块</b>：此前三条分支都是全量取数（{@code Pageable.unpaged()} / {@code findAll()}），
     * 再整表批量取译文、整表逐行写出——产品表长起来后，一次点"导出"就是把整表读进堆，
     * 且响应体无界。现在按 {@link StableSort} 的分页逐块取、逐块批量取译文、逐块写出，
     * 常驻内存与响应体都只与块大小有关。顺带消掉了 {@code Pageable.unpaged()} —— 它曾是
     * **全仓唯一绕过 {@link QueryGuard} 的读路径**。
     *
     * <p><b>为什么还要有行数上限</b>：分块解决的是内存，不是"一次导出多少行"这个业务问题。
     * 没有上限时一次误点就能拉出全表，运营那边则是 Excel 卡死。上限触顶时**不静默截断**：
     * 在文件末尾追加一行提示——下载走浏览器，响应头对运营不可见（他们看的是 Excel 里的文件），
     * 所以提示必须落在文件里；同时记 WARN 日志供运维观察。要全量就用搜索/分类分次导出。
     */
    public void exportProductsCsv(java.io.OutputStream outputStream, String search, String category) throws java.io.IOException {
        exportProductsCsv(outputStream, search, category, null, null, out -> { });
    }

    public void exportProductsCsv(java.io.OutputStream outputStream, String search, String category,
                                  CsvResponsePreparer responsePreparer) throws java.io.IOException {
        exportProductsCsv(outputStream, search, category, null, null, responsePreparer);
    }

    public void exportProductsCsv(java.io.OutputStream outputStream, String search, String category,
                                  Long seriesId, Long categoryId) throws java.io.IOException {
        exportProductsCsv(outputStream, search, category, seriesId, categoryId, out -> { });
    }

    /**
     * 带完整筛选维度的导出：{@code search} / 材质 {@code category} / {@code seriesId} /
     * {@code categoryId} 可同时生效（AND），与后台列表同一口径。
     *
     * <p><b>为什么必须补齐这几个参数</b>：此前只有 search / category，且 {@code search} 非空时
     * 材质被静默丢弃 —— 运营按「系列 + 关键字」筛选后导出，拿到的文件不含系列过滤，
     * 而文件本身看不出筛选被忽略（KV-26）。
     */
    public void exportProductsCsv(java.io.OutputStream outputStream, String search, String category,
                                  Long seriesId, Long categoryId,
                                  CsvResponsePreparer responsePreparer) throws java.io.IOException {
        // 与列表搜索同一上限（KV-05）：超长关键字在写任何字节之前就 400。
        rejectOversizedKeyword(search);
        String escapedSearch = (search != null && !search.isEmpty()) ? LikePattern.escape(search) : null;
        String material = (category == null || category.isEmpty() || "all".equals(category)) ? null : category;
        Long seriesFilter = (seriesId != null && seriesId > 0) ? seriesId : null;
        Long categoryFilter = (categoryId != null && categoryId > 0) ? categoryId : null;

        // 先执行首块查询：查询失败时调用方还没写过任何字节，响应未提交 → 仍可正常返回 4xx/5xx。
        Page<Product> firstPage = fetchExportChunk(escapedSearch, material, seriesFilter, categoryFilter, 0);
        responsePreparer.prepare(outputStream);

        java.io.PrintWriter writer = new java.io.PrintWriter(
                new java.io.OutputStreamWriter(outputStream, java.nio.charset.StandardCharsets.UTF_8));

        // CSV header
        writer.println(CSV_HEADER);

        int written = 0;
        long total = 0;
        for (int pageIndex = 0; written < CSV_EXPORT_MAX_ROWS; pageIndex++) {
            List<Product> chunk;
            Map<Long, Map<String, ProductTranslationResponse>> translations;
            Map<Long, Map<String, SeriesTranslationResponse>> seriesTranslations;
            Map<Long, List<ProductMaterialResponse>> materials;
            try {
                Page<Product> page = pageIndex == 0
                        ? firstPage
                        : fetchExportChunk(escapedSearch, material, seriesFilter, categoryFilter, pageIndex);
                if (pageIndex == 0) {
                    // 首页自带真实总行数（不再单独 count 一次），据此判断是否触顶。
                    total = page.getTotalElements();
                }
                chunk = page.getContent();
                if (chunk.isEmpty()) {
                    break;
                }
                // 逐块批量取译文：每块一次查询，不会退化成逐行查。
                translations = loadTranslations(chunk);
                seriesTranslations = loadSeriesTranslations(chunk);
                // 材质同样逐块批量取：V22 起 CSV 的材质列来自 product_materials，
                // 不再读 products.material（该列恒为空串；列仍在，删列草稿未入库）。
                materials = loadMaterials(chunk.stream().map(Product::getId).toList());
            } catch (RuntimeException ex) {
                // KV-34：首块成功后响应头/BOM 已提交，后续块失败改不了状态码。
                // 与联系导出同口径：把"文件不完整"写进文件里，绝不静默产出看似完整的截断 CSV。
                log.error("产品 CSV 导出中断：已写出 {} 行，第 {} 页（第 {} 行之后）查询失败",
                        written, pageIndex + 1, written, ex);
                writer.printf("# 导出中断：已输出 %d 行，第 %d 行之后的数据缺失%n", written, written);
                writer.flush();
                return;
            }
            for (Product p : chunk) {
                if (written >= CSV_EXPORT_MAX_ROWS) {
                    break;
                }
                writeProductRow(writer, p, translations, seriesTranslations, materials);
                written++;
            }
            if (chunk.size() < CSV_EXPORT_CHUNK) {
                break; // 最后一个不满块：再翻也是空页
            }
        }

        if (total > written) {
            // 不静默截断：提示必须落在文件里（见方法 javadoc）。以 '#' 开头且不含半角逗号，
            // 因此这一行是单字段行，不会被误读成一条产品记录。
            writer.printf("# 已截断：本文件只含前 %d 行（筛选结果共 %d 行）。请用搜索或分类缩小范围后分次导出。%n",
                    CSV_EXPORT_MAX_ROWS, total);
            log.warn("产品 CSV 导出触顶截断：已导出 {} 行，筛选结果共 {} 行（上限 {}）",
                    written, total, CSV_EXPORT_MAX_ROWS);
        }
        writer.flush();
    }

    /**
     * 导出取数的一个分块。三条分支与后台列表**同口径**：关键字搜索含 draft、排除已软删除
     * （运营要能导出刚生成、还没校对的条目，见 {@link ProductSearchScope}；已删记录不进 CSV），
     * 材质筛选走 {@code findByMaterial}，其余为 {@code findAdminActive}。
     *
     * <p><b>排序必须带兜底键</b>：并列时相对顺序由执行计划决定，翻页会重复/漏行
     * （{@link StableSort} 的 javadoc 记了实测）——导出文件出现重复行或漏行，运营是拿它跟
     * 线下表格对账的，所以三条分支统一用 {@link StableSort#descending}。
     */
    private Page<Product> fetchExportChunk(String escapedSearch, String material, Long seriesId,
                                           Long categoryId, int pageIndex) {
        Pageable pageable = PageRequest.of(pageIndex, CSV_EXPORT_CHUNK, StableSort.descending("createdAt"));
        // 任一维度存在 → 走多维筛选（管理口径），保证 search / 材质 / 系列 / 类目是 AND。
        if (material != null || seriesId != null || categoryId != null) {
            return productRepository.searchByMultiFiltersIncludingDrafts(escapedSearch, categoryId,
                    null, seriesId, material == null ? null : java.util.List.of(material),
                    null, null, null, null, null, pageable);
        }
        if (escapedSearch != null) {
            return productRepository.searchByKeywordIncludingDrafts(escapedSearch, pageable);
        }
        return productRepository.findAdminActive(pageable);
    }

    /** 单行写出。表头与列序不变（仍导出 zh 名 + en 名两列），名称取自本块的批量译文。 */
    private void writeProductRow(java.io.PrintWriter writer, Product p,
            Map<Long, Map<String, ProductTranslationResponse>> translations,
            Map<Long, Map<String, SeriesTranslationResponse>> seriesTranslations,
            Map<Long, List<ProductMaterialResponse>> materials) {
        Map<String, ProductTranslationResponse> tr = translations.getOrDefault(p.getId(), Collections.emptyMap());
        // 材质列取关联表首项（与 ProductResponse.material 同口径）；无材质时输出空串而不是 null。
        List<ProductMaterialResponse> ms = materials.getOrDefault(p.getId(), Collections.emptyList());
        String materialCell = ms.isEmpty() || ms.get(0).getCode() == null ? "" : ms.get(0).getCode();
        writer.printf("%s,%s,%s,%s,%s,%s,%s,%s,%s%n",
                Csv.escape(p.getCompanyCode()),
                Csv.escape(nameOfLang(tr, "zh")),
                Csv.escape(nameOfLang(tr, "en")),
                Csv.escape(materialCell),
                Csv.escape(p.getInstallationMethod()),
                Csv.escape(seriesNameOf(seriesTranslations, p)),
                Csv.escape(p.getSubtype()),
                Csv.escape(p.getStatus()),
                p.getCreatedAt() != null ? p.getCreatedAt().toString() : ""
        );
    }

    private String nameOfLang(Map<String, ProductTranslationResponse> translations, String lang) {
        ProductTranslationResponse entry = translations.get(lang);
        return entry == null || entry.getName() == null ? "" : entry.getName();
    }

    /** CSV 的"产品系列"列：取系列 zh 名（回退 en，再回退 slug）——V9 起 series.name 已删。 */
    private String seriesNameOf(Map<Long, Map<String, SeriesTranslationResponse>> all, Product p) {
        if (p.getSeries() == null) {
            return "";
        }
        Map<String, SeriesTranslationResponse> tr =
                all.getOrDefault(p.getSeries().getId(), Collections.emptyMap());
        for (String lang : List.of("zh", "en")) {
            SeriesTranslationResponse entry = tr.get(lang);
            if (entry != null && entry.getName() != null && !entry.getName().isBlank()) {
                return entry.getName();
            }
        }
        String slug = p.getSeries().getSlug();
        return slug == null ? "" : slug;
    }
}
