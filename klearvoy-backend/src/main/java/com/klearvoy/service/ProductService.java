package com.klearvoy.service;

import com.klearvoy.common.LikePattern;
import com.klearvoy.common.ProductSearchScope;
import com.klearvoy.common.ReviewStatus;
import com.klearvoy.common.SupportedLangs;
import com.klearvoy.common.VersionGuard;
import com.klearvoy.dto.request.ProductCreateRequest;
import com.klearvoy.dto.request.ProductMultiFilterRequest;
import com.klearvoy.dto.request.ProductTranslationRequest;
import com.klearvoy.dto.request.ProductUpdateRequest;
import com.klearvoy.dto.request.ProductVariantRequest;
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
import com.klearvoy.entity.Material;
import com.klearvoy.entity.ProductMaterial;
import com.klearvoy.entity.ProductStyle;
import com.klearvoy.entity.SurfaceFinish;
import com.klearvoy.entity.ProductStyleTranslation;
import com.klearvoy.entity.ProductTranslation;
import com.klearvoy.entity.ProductVariant;
import com.klearvoy.entity.Series;
import com.klearvoy.entity.SeriesTranslation;
import com.klearvoy.entity.SurfaceFinishTranslation;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.util.Csv;
import com.klearvoy.exception.ResourceNotFoundException;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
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
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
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
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class ProductService {

    private final ProductRepository productRepository;
    private final ProductTranslationRepository translationRepository;
    private final SeriesRepository seriesRepository;
    private final SeriesTranslationRepository seriesTranslationRepository;
    private final ProductMaterialRepository productMaterialRepository;
    private final ProductFinishRepository productFinishRepository;
    private final ProductVariantRepository productVariantRepository;
    private final ProductImageRepository productImageRepository;
    private final ProductCategoryTranslationRepository productCategoryTranslationRepository;
    private final ProductStyleTranslationRepository productStyleTranslationRepository;
    private final SurfaceFinishTranslationRepository surfaceFinishTranslationRepository;
    // T05：写接口此前只落 products 主表的旧列，类目/风格/材质/表面处理/变体这五个新维度
    // **读得回、写不进**（表单填了被静默丢弃）。下面四个字典仓库是为写路径补上的。
    private final ProductCategoryRepository productCategoryRepository;
    private final ProductStyleRepository productStyleRepository;
    private final MaterialRepository materialRepository;
    private final SurfaceFinishRepository surfaceFinishRepository;
    private final DictLookupService dictLookupService;
    private final OperationLogService logService;
    private final OssCleanupService ossCleanupService;
    private static final ObjectMapper objectMapper = new ObjectMapper();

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
     * <p>{@code t.getProduct().getId()} 读的是 LAZY 代理的标识符，不会触发额外查询。
     */
    private Map<Long, Map<String, ProductTranslationResponse>> loadTranslations(Collection<Product> products) {
        if (products == null || products.isEmpty()) {
            return Collections.emptyMap();
        }
        List<Long> ids = products.stream().map(Product::getId).filter(Objects::nonNull).toList();
        if (ids.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<Long, Map<String, ProductTranslationResponse>> grouped = new HashMap<>();
        for (ProductTranslation row : translationRepository.findByProductIdIn(ids)) {
            grouped.computeIfAbsent(row.getProduct().getId(), k -> new LinkedHashMap<>())
                    .put(row.getLang(), ProductTranslationResponse.fromEntity(row));
        }
        return grouped;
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

    private Map<String, ProductTranslationResponse> translationsOf(Product product) {
        return loadTranslations(List.of(product)).getOrDefault(product.getId(), Collections.emptyMap());
    }

    private Map<String, SeriesTranslationResponse> seriesTranslationsOf(Product product) {
        if (product.getSeries() == null) {
            return Collections.emptyMap();
        }
        return loadSeriesTranslations(List.of(product))
                .getOrDefault(product.getSeries().getId(), Collections.emptyMap());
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

    private ProductResponse assembleSingle(Product product) {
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

    // ==================== 翻译写入（upsert / 删除）====================

    /**
     * 校验语言白名单：非 10 个受支持语言码 → 400（避免写入"永远读不到"的死数据）。
     */
    private void validateLangs(Map<String, ProductTranslationRequest> translations) {
        if (translations == null) {
            return;
        }
        for (String lang : translations.keySet()) {
            if (!SupportedLangs.isSupported(lang)) {
                throw new BusinessException("不支持的语言代码：" + lang);
            }
        }
    }

    private boolean hasBlankName(Map<String, ProductTranslationRequest> translations, String lang) {
        if (translations == null) {
            return true;
        }
        ProductTranslationRequest entry = translations.get(lang);
        return entry == null || entry.getName() == null || entry.getName().isBlank();
    }

    /** 创建：zh 与 en 名称都必须非空（延续旧 @NotBlank 不变量）。 */
    private void validateForCreate(Map<String, ProductTranslationRequest> translations) {
        validateLangs(translations);
        if (hasBlankName(translations, "zh")) {
            throw new BusinessException("产品中文名称不能为空");
        }
        if (hasBlankName(translations, "en")) {
            throw new BusinessException("产品英文名称不能为空");
        }
    }

    /** 更新：请求里**出现**的 zh/en 名称不可为空（不可清空）；未出现则不动。 */
    private void validateForUpdate(Map<String, ProductTranslationRequest> translations) {
        validateLangs(translations);
        if (translations == null) {
            return;
        }
        if (translations.containsKey("zh") && hasBlankName(translations, "zh")) {
            throw new BusinessException("产品中文名称不能为空（不可清空）");
        }
        if (translations.containsKey("en") && hasBlankName(translations, "en")) {
            throw new BusinessException("产品英文名称不能为空（不可清空）");
        }
    }

    /**
     * 按请求里的 translations 做 upsert / 删除。语义（设计文档 §3.6）：
     * <ul>
     *   <li>键未出现 → 该语言不动；</li>
     *   <li>名非空 → upsert（新增行 review_status=reviewed；已存在行**保持原校对状态**）；</li>
     *   <li>名为空 → 删除该语言行（zh/en 已在校验阶段拦下，不会走到这里）。</li>
     * </ul>
     * 编辑内容**不**改已存在行的校对状态——否则"改个错别字"会把已校对打成待校对、前台语言瞬间消失。
     */
    private void applyTranslations(Product product, Map<String, ProductTranslationRequest> requested) {
        if (requested == null || requested.isEmpty()) {
            return;
        }
        Map<String, ProductTranslation> existing = translationRepository.findByProductId(product.getId())
                .stream()
                .collect(Collectors.toMap(ProductTranslation::getLang, t -> t, (a, b) -> a, LinkedHashMap::new));

        for (Map.Entry<String, ProductTranslationRequest> entry : requested.entrySet()) {
            String lang = entry.getKey();
            ProductTranslationRequest req = entry.getValue();
            String name = (req == null || req.getName() == null) ? "" : req.getName().trim();
            ProductTranslation row = existing.get(lang);

            if (name.isEmpty()) {
                if (row != null) {
                    translationRepository.delete(row);
                }
                continue;
            }

            if (row == null) {
                row = new ProductTranslation();
                row.setProduct(product);
                row.setLang(lang);
                // 手写新增 = 人工内容 = 已校对
                row.setReviewStatus(ReviewStatus.REVIEWED);
            }
            row.setName(name);
            row.setDescription(req.getDescription());
            translationRepository.save(row);
        }
    }

    /** 复制产品时把源产品的翻译行一并复制（保留各自校对状态）。 */
    private void copyTranslations(Product source, Product target) {
        for (ProductTranslation row : translationRepository.findByProductId(source.getId())) {
            ProductTranslation copy = new ProductTranslation();
            copy.setProduct(target);
            copy.setLang(row.getLang());
            copy.setName(row.getName());
            copy.setDescription(row.getDescription());
            copy.setReviewStatus(row.getReviewStatus());
            translationRepository.save(copy);
        }
    }

    // ==================== 新维度写（类目 / 风格 / 材质 / 表面处理 / 变体） ====================
    //
    // 读接口在 T03 就把这五个维度聚合进 ProductResponse 了，但写接口一直只落 products 主表的
    // 旧列——后台表单填的类目/材质/变体会被**静默丢弃**（不报错、不入库）。T05 把它们补齐，
    // 口径与读接口保持一致。
    //
    // 两套语义（别混）：
    //   · 标量（shtModel / categoryId / styleId）——**部分更新**：null = 不动，0 = 清除。
    //   · 集合（materialCodes / finishCodes / variants）——**整组替换**：null = 不动，[] = 清空。
    // 集合不能用"部分更新"：多对多关系没有"第几条"这种稳定标识，逐条 diff 必然漂移。

    /** 空白串归一成 null（'' / '   ' 都当"没填"，避免把空格写进库里）。 */
    private static String blankToNull(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return value.trim();
    }

    /**
     * 类目：{@code null} = 不动，{@code 0} = 清除。id 非 0 但不存在 → 404（不静默置空，
     * 否则运营以为选上了、实际存成了 NULL）。
     */
    private ProductCategory resolveCategory(Long categoryId) {
        if (categoryId == null || categoryId == 0L) {
            return null;
        }
        return productCategoryRepository.findById(categoryId)
                .orElseThrow(() -> new ResourceNotFoundException("产品类目", "id", categoryId));
    }

    /** 风格系列：语义同 {@link #resolveCategory(Long)}。 */
    private ProductStyle resolveStyle(Long styleId) {
        if (styleId == null || styleId == 0L) {
            return null;
        }
        return productStyleRepository.findById(styleId)
                .orElseThrow(() -> new ResourceNotFoundException("产品风格系列", "id", styleId));
    }

    /** 整组替换产品的材质关系。{@code codes == null} = 不动。 */
    private void replaceMaterials(Product product, List<String> codes) {
        if (codes == null) {
            return;
        }
        productMaterialRepository.deleteByProductId(product.getId());
        int order = 0;
        // 唯一键 (product_id, material_id)：同一 code 重复出现只算一条，否则直接撞唯一键 500。
        for (String code : new LinkedHashSet<>(codes)) {
            String normalized = blankToNull(code);
            if (normalized == null) {
                continue;
            }
            Material material = materialRepository.findByCode(normalized)
                    .orElseThrow(() -> new ResourceNotFoundException("材质", "code", normalized));
            ProductMaterial row = new ProductMaterial();
            row.setProduct(product);
            row.setMaterial(material);
            row.setSortOrder(order++);
            productMaterialRepository.save(row);
        }
    }

    /** 整组替换产品的表面处理关系。{@code codes == null} = 不动。 */
    private void replaceFinishes(Product product, List<String> codes) {
        if (codes == null) {
            return;
        }
        productFinishRepository.deleteByProductId(product.getId());
        int order = 0;
        for (String code : new LinkedHashSet<>(codes)) {
            String normalized = blankToNull(code);
            if (normalized == null) {
                continue;
            }
            SurfaceFinish finish = surfaceFinishRepository.findByCode(normalized)
                    .orElseThrow(() -> new ResourceNotFoundException("表面处理", "code", normalized));
            ProductFinish row = new ProductFinish();
            row.setProduct(product);
            row.setFinish(finish);
            row.setSortOrder(order++);
            productFinishRepository.save(row);
        }
    }

    /**
     * 整组替换产品的变体（SKU）。{@code items == null} = 不动。
     *
     * <p>空列表**拒绝**而不是清空：实体层不变量是"每个产品至少 1 个变体"，放行会留下一个
     * 没有 SKU 的 SPU，前台详情页的选择器就没有可选项了。
     */
    private void replaceVariants(Product product, List<ProductVariantRequest> items) {
        if (items == null) {
            return;
        }
        if (items.isEmpty()) {
            throw new BusinessException("产品至少需要保留一个变体（规格）");
        }
        productVariantRepository.deleteByProductId(product.getId());
        boolean hasExplicitDefault = items.stream()
                .filter(Objects::nonNull)
                .anyMatch(item -> Boolean.TRUE.equals(item.getIsDefault()));
        // 唯一键 (product_id, size_text)：size_text 相同的条目只留第一条；size_text 为空的
        // 不受唯一键约束（MySQL 唯一键里 NULL 互不相同），故不去重。
        Set<String> seen = new LinkedHashSet<>();
        int added = 0;
        for (ProductVariantRequest item : items) {
            if (item == null) {
                continue;
            }
            String sizeText = blankToNull(item.getSizeText());
            if (sizeText != null && !seen.add(sizeText)) {
                continue;
            }
            ProductVariant row = new ProductVariant();
            row.setProduct(product);
            row.setVariantCode(blankToNull(item.getVariantCode()));
            row.setSizeText(sizeText);
            row.setLengthMm(item.getLengthMm());
            row.setWidthMm(item.getWidthMm());
            row.setHeightMm(item.getHeightMm());
            row.setThicknessMm(item.getThicknessMm());
            row.setInstallMethodCode(blankToNull(item.getInstallMethodCode()));
            // 没人标默认 → 第一条兜底。手艺填的规格视为确定，不带 needs_review。
            row.setIsDefault(hasExplicitDefault ? Boolean.TRUE.equals(item.getIsDefault()) : added == 0);
            row.setSortOrder(item.getSortOrder() != null ? item.getSortOrder() : added);
            row.setNeedsReview(false);
            productVariantRepository.save(row);
            added++;
        }
    }

    /** 把已有变体行折成写接口的请求形状（复制产品时用）。 */
    private static ProductVariantRequest toVariantRequest(ProductVariant row) {
        ProductVariantRequest item = new ProductVariantRequest();
        item.setVariantCode(row.getVariantCode());
        item.setSizeText(row.getSizeText());
        item.setLengthMm(row.getLengthMm());
        item.setWidthMm(row.getWidthMm());
        item.setHeightMm(row.getHeightMm());
        item.setThicknessMm(row.getThicknessMm());
        item.setInstallMethodCode(row.getInstallMethodCode());
        item.setIsDefault(row.getIsDefault());
        item.setSortOrder(row.getSortOrder());
        return item;
    }

    // ==================== 业务 ====================

    @Transactional
    public ProductResponse createProduct(ProductCreateRequest request) {
        if (productRepository.existsByCompanyCode(request.getCompanyCode())) {
            throw new BusinessException("产品编码已存在");
        }
        validateForCreate(request.getTranslations());

        Series series = seriesRepository.findById(request.getSeriesId())
                .orElseThrow(() -> new ResourceNotFoundException("系列", "id", request.getSeriesId()));

        Product product = new Product();
        product.setCompanyCode(request.getCompanyCode());
        product.setInstallationMethod(request.getInstallationMethod());
        product.setMaterial(request.getMaterial());
        product.setSeries(series);
        product.setSubtype(request.getSubtype());
        product.setStatus(request.getStatus() != null ? request.getStatus() : "正常");
        product.setCreator(request.getCreator());
        product.setRemark(request.getRemark());
        product.setImagePath(request.getImagePath());

        // 保存图片（封面 + JSON多图）
        List<String> imagePaths = request.getImagePaths();
        if (!imagePaths.isEmpty()) {
            product.setImagePath(imagePaths.get(0));
            product.setImagePaths(toJson(imagePaths));
        }

        // 新维度先落（需要产品 id 才能建关联行），再回写主表上的类目/风格/型号。
        Product savedProduct = productRepository.save(product);
        savedProduct.setShtModel(blankToNull(request.getShtModel()));
        savedProduct.setCategory(resolveCategory(request.getCategoryId()));
        savedProduct.setStyle(resolveStyle(request.getStyleId()));
        replaceMaterials(savedProduct, request.getMaterialCodes());
        replaceFinishes(savedProduct, request.getFinishCodes());
        replaceVariants(savedProduct, request.getVariants());
        applyTranslations(savedProduct, request.getTranslations());

        Map<String, ProductTranslationResponse> translations = translationsOf(savedProduct);
        String name = displayName(translations);
        logService.log("CREATE", "PRODUCT", savedProduct.getId(), name,
                "创建产品：" + name + " (" + savedProduct.getCompanyCode() + ")");
        return assembleSingle(savedProduct);
    }

    @Transactional
    public ProductResponse copyProduct(Long id) {
        Product source = productRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("产品", "id", id));

        // Generate unique copy code
        String baseCode = source.getCompanyCode() + "-副本";
        String newCode = baseCode;
        int suffix = 1;
        while (productRepository.existsByCompanyCode(newCode)) {
            newCode = baseCode + (++suffix);
        }

        Product copy = new Product();
        copy.setCompanyCode(newCode);
        copy.setShtModel(source.getShtModel());
        copy.setInstallationMethod(source.getInstallationMethod());
        copy.setMaterial(source.getMaterial());
        copy.setSeries(source.getSeries());
        copy.setCategory(source.getCategory());
        copy.setStyle(source.getStyle());
        copy.setSubtype(source.getSubtype());
        copy.setStatus("正常");
        copy.setCreator(source.getCreator());
        copy.setRemark(source.getRemark());
        copy.setImagePath(source.getImagePath());
        copy.setImagePaths(source.getImagePaths());

        Product saved = productRepository.save(copy);
        copyTranslations(source, saved);
        // 新维度的关联行也要跟着复制，否则"复制产品"会静默丢掉类目/风格以外的材质·表面处理·变体。
        replaceMaterials(saved, productMaterialRepository.findByProductIdOrderBySortOrderAsc(source.getId())
                .stream().map(row -> row.getMaterial().getCode()).toList());
        replaceFinishes(saved, productFinishRepository.findByProductIdOrderBySortOrderAsc(source.getId())
                .stream().map(row -> row.getFinish().getCode()).toList());
        // 变体只在源产品确实有变体时复制：`replaceVariants` 拒绝空列表（产品至少 1 个变体），
        // 而历史产品（V16 之前的手工数据）本来就没有变体行，复制它们不该失败。
        List<ProductVariantRequest> variantSnapshot = productVariantRepository
                .findByProductIdOrderBySortOrderAsc(source.getId())
                .stream().map(ProductService::toVariantRequest).toList();
        if (!variantSnapshot.isEmpty()) {
            replaceVariants(saved, variantSnapshot);
        }

        Map<String, ProductTranslationResponse> translations = translationsOf(saved);
        String name = displayName(translations);
        String sourceName = displayName(translationsOf(source));
        logService.log("CREATE", "PRODUCT", saved.getId(), name,
                "复制产品：" + sourceName + " → " + name + " (" + saved.getCompanyCode() + ")");
        return assembleSingle(saved);
    }

    private String toJson(List<String> paths) {
        try {
            return objectMapper.writeValueAsString(paths);
        } catch (JsonProcessingException e) {
            return "[]";
        }
    }

    /** 操作日志用的显示名：优先 zh，其次 en（名称恒非空，V8 保证每产品有 zh+en 行）。 */
    private String displayName(Map<String, ProductTranslationResponse> translations) {
        for (String lang : List.of("zh", "en")) {
            ProductTranslationResponse entry = translations.get(lang);
            if (entry != null && entry.getName() != null && !entry.getName().isBlank()) {
                return entry.getName();
            }
        }
        return "(未命名)";
    }

    public Page<ProductResponse> getAllProducts(Pageable pageable) {
        return toResponsePage(productRepository.findAll(pageable));
    }

    public ProductResponse getProductById(Long id) {
        Product product = productRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("产品", "id", id));
        return assembleSingle(product);
    }

    public ProductResponse getProductByCompanyCode(String companyCode) {
        Product product = productRepository.findByCompanyCode(companyCode)
                .orElseThrow(() -> new ResourceNotFoundException("产品", "companyCode", companyCode));
        return assembleSingle(product);
    }

    @Transactional
    public ProductResponse updateProduct(Long id, ProductUpdateRequest request) {
        Product product = productRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("产品", "id", id));

        // OP-49 遗留：先比对版本再改字段。服务端是"先查后改"，事务内读到的永远是最新版本，
        // 因此只靠 @Version 挡不住"拿着旧表单提交"的覆盖——必须用客户端回传的版本号判定。
        VersionGuard.requireMatch(request.getVersion(), product.getVersion());
        validateForUpdate(request.getTranslations());

        if (request.getInstallationMethod() != null) {
            product.setInstallationMethod(request.getInstallationMethod());
        }
        if (request.getMaterial() != null) {
            product.setMaterial(request.getMaterial());
        }
        if (request.getSeriesId() != null) {
            Series series = seriesRepository.findById(request.getSeriesId())
                    .orElseThrow(() -> new ResourceNotFoundException("系列", "id", request.getSeriesId()));
            product.setSeries(series);
        }
        if (request.getSubtype() != null) {
            product.setSubtype(request.getSubtype());
        }
        if (request.getStatus() != null) {
            product.setStatus(request.getStatus());
        }
        // 新维度（部分更新：null = 不动，0 = 清除；集合出现即整组替换）
        if (request.getShtModel() != null) {
            product.setShtModel(blankToNull(request.getShtModel()));
        }
        if (request.getCategoryId() != null) {
            product.setCategory(resolveCategory(request.getCategoryId()));
        }
        if (request.getStyleId() != null) {
            product.setStyle(resolveStyle(request.getStyleId()));
        }
        if (request.getCreator() != null) {
            product.setCreator(request.getCreator());
        }
        if (request.getRemark() != null) {
            product.setRemark(request.getRemark());
        }
        if (request.getImagePath() != null) {
            product.setImagePath(request.getImagePath());
        }

        // 处理多图：直接更新 JSON 列
        if (request.getImagePaths() != null && !request.getImagePaths().isEmpty()) {
            product.setImagePath(request.getImagePaths().get(0));
            product.setImagePaths(toJson(request.getImagePaths()));
        }

        Product updatedProduct = productRepository.save(product);
        replaceMaterials(updatedProduct, request.getMaterialCodes());
        replaceFinishes(updatedProduct, request.getFinishCodes());
        replaceVariants(updatedProduct, request.getVariants());
        applyTranslations(updatedProduct, request.getTranslations());

        Map<String, ProductTranslationResponse> translations = translationsOf(updatedProduct);
        String name = displayName(translations);
        logService.log("UPDATE", "PRODUCT", updatedProduct.getId(), name, "更新产品：" + name);
        return assembleSingle(updatedProduct);
    }

    @Transactional
    public void deleteProduct(Long id) {
        Product product = productRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("产品", "id", id));

        // 显式删除翻译行与全部关联行：DDL 有 ON DELETE CASCADE，但测试用的 ddl-auto 不生成
        // CASCADE，显式删除保证 prod/test 行为一致。
        // 关联行必须删：2026 导入的产品都带变体/材质/表面处理，漏删会让"删除产品"直接撞外键 500。
        translationRepository.deleteByProductId(id);
        productVariantRepository.deleteByProductId(id);
        productMaterialRepository.deleteByProductId(id);
        productFinishRepository.deleteByProductId(id);
        productImageRepository.deleteByProductId(id);
        productRepository.deleteById(id);
        // DB 提交后再清理产品封面/多图引用的 OSS 对象，避免删除产品留下孤儿图片
        for (String key : collectImageObjectKeys(product)) {
            ossCleanupService.afterCommitDelete(key);
        }
        logService.log("DELETE", "PRODUCT", id, null, "删除产品 (ID: " + id + ")");
    }

    /**
     * 关键字搜索。**可见范围由 {@code scope} 决定**：
     * <ul>
     *   <li>{@link ProductSearchScope#PUBLIC} → 只命中 reviewed 译文；</li>
     *   <li>{@link ProductSearchScope#ADMIN} → 含 draft 译文（与后台列表、CSV 导出同口径）。</li>
     * </ul>
     */
    public Page<ProductResponse> searchProducts(String keyword, Pageable pageable, ProductSearchScope scope) {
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
     *
     * <p>公开端传 {@link ProductSearchScope#PUBLIC}（只命中 reviewed），管理端传
     * {@link ProductSearchScope#ADMIN}（含 draft）。
     */
    public Page<ProductResponse> searchProducts(ProductMultiFilterRequest filter, Pageable pageable,
                                                ProductSearchScope scope) {
        String search = normalizeSearch(filter.getSearch());
        List<String> materialCodes = normalizeCodes(filter.getMaterialCodes());
        List<String> finishCodes = normalizeCodes(filter.getFinishCodes());
        List<String> installCodes = normalizeCodes(filter.getInstallCodes());
        Page<Product> page = scope == ProductSearchScope.ADMIN
                ? productRepository.searchByMultiFiltersIncludingDrafts(search, filter.getCategoryId(),
                        filter.getStyleId(), filter.getSeriesId(), materialCodes, finishCodes, installCodes,
                        filter.getSizeMin(), filter.getSizeMax(), pageable)
                : productRepository.searchByMultiFilters(search, filter.getCategoryId(),
                        filter.getStyleId(), filter.getSeriesId(), materialCodes, finishCodes, installCodes,
                        filter.getSizeMin(), filter.getSizeMax(), pageable);
        return toResponsePage(page);
    }

    private static String normalizeSearch(String keyword) {
        return (keyword == null || keyword.isBlank()) ? null : LikePattern.escape(keyword.trim());
    }

    /** 归一化多值 code：去空白、丢弃空串与 "all"；结果为空返回 null（= 该维度不生效）。 */
    private static List<String> normalizeCodes(List<String> codes) {
        if (codes == null || codes.isEmpty()) {
            return null;
        }
        List<String> cleaned = codes.stream()
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(s -> !s.isEmpty() && !"all".equals(s))
                .distinct()
                .toList();
        return cleaned.isEmpty() ? null : cleaned;
    }

    public Page<ProductResponse> getProductsByMaterial(String material, Pageable pageable) {
        return toResponsePage(productRepository.findByMaterial(material, pageable));
    }

    public Page<ProductResponse> getProductsByStatus(String status, Pageable pageable) {
        return toResponsePage(productRepository.findByStatus(status, pageable));
    }

    /**
     * OP-71：详情页"相关产品"此前走 findAll(size=500) 全量 + 内存过滤——产品超 500 条后
     * 同系列推荐静默变少。改为按 seriesId 分页查询，DB 只返回需要的条数。
     */
    public Page<ProductResponse> getProductsBySeriesId(Long seriesId, Pageable pageable) {
        return toResponsePage(productRepository.findBySeriesId(seriesId, pageable));
    }

    public boolean checkCompanyCodeExists(String companyCode) {
        return productRepository.existsByCompanyCode(companyCode);
    }

    @Transactional
    public void batchDeleteProducts(List<Long> ids) {
        if (ids == null || ids.isEmpty()) {
            throw new BusinessException("请选择要删除的产品");
        }
        List<Product> products = productRepository.findAllById(ids);
        for (Long id : ids) {
            translationRepository.deleteByProductId(id);
        }
        productRepository.deleteAllById(ids);
        for (Product product : products) {
            for (String key : collectImageObjectKeys(product)) {
                ossCleanupService.afterCommitDelete(key);
            }
        }
        logService.log("DELETE", "PRODUCT", null, null, "批量删除产品 (" + ids.size() + " 个)");
    }

    /** 从产品封面/多图字段解析 OSS 对象键（兼容完整 URL 与相对路径）。 */
    private List<String> collectImageObjectKeys(Product product) {
        List<String> keys = new ArrayList<>();
        addObjectKey(keys, product.getImagePath());
        String imagePathsJson = product.getImagePaths();
        if (imagePathsJson != null && !imagePathsJson.isBlank()) {
            try {
                List<String> parsed = objectMapper.readValue(imagePathsJson, new TypeReference<List<String>>() {});
                for (String ref : parsed) {
                    addObjectKey(keys, ref);
                }
            } catch (Exception ignored) {
                // JSON 解析失败时跳过，残留交由对账脚本兜底
            }
        }
        return keys;
    }

    private void addObjectKey(List<String> keys, String reference) {
        if (reference == null || reference.isBlank()) {
            return;
        }
        String ref = reference.trim();
        int scheme = ref.indexOf("://");
        if (scheme >= 0) {
            int slash = ref.indexOf('/', scheme + 3);
            ref = slash >= 0 ? ref.substring(slash + 1) : "";
        }
        if (!ref.isEmpty()) {
            keys.add(ref);
        }
    }

    @Transactional(readOnly = true)
    public void exportProductsCsv(java.io.OutputStream outputStream, String search, String category) throws java.io.IOException {
        List<Product> products;
        if (search != null && !search.isEmpty()) {
            // 导出与后台列表同口径（含 draft）：运营要能导出他刚生成、还没校对的条目，
            // 否则"导出 → 线下校对"这条路径同样被 reviewed-only 过滤堵死（见 ProductSearchScope）。
            products = productRepository.searchByKeywordIncludingDrafts(LikePattern.escape(search), Pageable.unpaged()).getContent();
        } else if (category != null && !category.isEmpty() && !category.equals("all")) {
            products = productRepository.findByMaterial(category, Pageable.unpaged()).getContent();
        } else {
            products = productRepository.findAll();
        }

        // 表头不变（仍导出 zh 名 + en 名两列）；名称从翻译表批量取，避免逐行查询。
        Map<Long, Map<String, ProductTranslationResponse>> translations = loadTranslations(products);
        // 系列名同样在翻译表里（V9 起 series.name 已删），批量取 zh 名填充"产品系列"列。
        Map<Long, Map<String, SeriesTranslationResponse>> seriesTranslations = loadSeriesTranslations(products);

        java.io.PrintWriter writer = new java.io.PrintWriter(new java.io.OutputStreamWriter(outputStream, java.nio.charset.StandardCharsets.UTF_8));

        // CSV header
        writer.println("编码,中文名称,英文名称,材质,安装方式,产品系列,子类型,状态,创建时间");

        for (Product p : products) {
            Map<String, ProductTranslationResponse> tr = translations.getOrDefault(p.getId(), Collections.emptyMap());
            writer.printf("%s,%s,%s,%s,%s,%s,%s,%s,%s%n",
                    Csv.escape(p.getCompanyCode()),
                    Csv.escape(nameOfLang(tr, "zh")),
                    Csv.escape(nameOfLang(tr, "en")),
                    Csv.escape(p.getMaterial()),
                    Csv.escape(p.getInstallationMethod()),
                    Csv.escape(seriesNameOf(seriesTranslations, p)),
                    Csv.escape(p.getSubtype()),
                    Csv.escape(p.getStatus()),
                    p.getCreatedAt() != null ? p.getCreatedAt().toString() : ""
            );
        }
        writer.flush();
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
