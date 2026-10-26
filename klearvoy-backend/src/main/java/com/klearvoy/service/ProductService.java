package com.klearvoy.service;

import com.klearvoy.common.ProductSearchScope;
import com.klearvoy.common.VersionGuard;
import com.klearvoy.dto.request.ProductCreateRequest;
import com.klearvoy.dto.request.ProductMultiFilterRequest;
import com.klearvoy.dto.request.ProductTranslationRequest;
import com.klearvoy.dto.request.ProductUpdateRequest;
import com.klearvoy.dto.request.ProductVariantRequest;
import com.klearvoy.dto.response.ProductResponse;
import com.klearvoy.dto.response.ProductTranslationResponse;
import com.klearvoy.entity.Product;
import com.klearvoy.entity.ProductCategory;
import com.klearvoy.entity.ProductFinish;
import com.klearvoy.entity.Material;
import com.klearvoy.entity.ProductMaterial;
import com.klearvoy.entity.ProductStyle;
import com.klearvoy.entity.SurfaceFinish;
import com.klearvoy.entity.ProductTranslation;
import com.klearvoy.entity.ProductVariant;
import com.klearvoy.entity.Series;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.klearvoy.repository.MaterialRepository;
import com.klearvoy.repository.ProductCategoryRepository;
import com.klearvoy.repository.ProductFinishRepository;
import com.klearvoy.repository.ProductImageRepository;
import com.klearvoy.repository.ProductMaterialRepository;
import com.klearvoy.repository.ProductRepository;
import com.klearvoy.repository.ProductStyleRepository;
import com.klearvoy.repository.ProductTranslationRepository;
import com.klearvoy.repository.ProductVariantRepository;
import com.klearvoy.repository.SeriesRepository;
import com.klearvoy.repository.SurfaceFinishRepository;
import com.klearvoy.service.translation.ProductTranslationStore;
import com.klearvoy.service.translation.TranslationStoreRegistry;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class ProductService {

    private final ProductRepository productRepository;
    private final ProductTranslationRepository translationRepository;
    private final ProductTranslationStore store;
    private final SeriesRepository seriesRepository;
    private final ProductMaterialRepository productMaterialRepository;
    private final ProductFinishRepository productFinishRepository;
    private final ProductVariantRepository productVariantRepository;
    private final ProductImageRepository productImageRepository;
    // T05：写接口此前只落 products 主表的旧列，类目/风格/材质/表面处理/变体这五个新维度
    // **读得回、写不进**（表单填了被静默丢弃）。下面四个字典仓库是为写路径补上的。
    private final ProductCategoryRepository productCategoryRepository;
    private final ProductStyleRepository productStyleRepository;
    private final MaterialRepository materialRepository;
    private final SurfaceFinishRepository surfaceFinishRepository;
    private final OperationLogService logService;
    private final OssCleanupService ossCleanupService;
    /**
     * 只读查询与响应映射（含装配链）已抽到 {@link ProductQueryService}。
     * <p>依赖方向恒为 ProductService → ProductQueryService：装配链是读写共用（写路径落库后也要回响应），
     * 反向注入会成构造器循环依赖。
     */
    private final ProductQueryService productQueryService;
    private static final ObjectMapper objectMapper = new ObjectMapper();

    // ==================== 翻译写入（upsert / 删除）====================

    /**
     * 校验语言白名单：非 10 个受支持语言码 → 400（避免写入"永远读不到"的死数据）。
     */
    private void validateLangs(Map<String, ProductTranslationRequest> translations) {
        TranslationStoreRegistry.validateLangs(translations);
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
     *
     * <p>实现已抽到 {@link TranslationStoreRegistry#applyUpsert}，该不变量也在那里守着。
     */
    private void applyTranslations(Product product, Map<String, ProductTranslationRequest> requested) {
        TranslationStoreRegistry.applyUpsert(store, product, requested);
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

    /**
     * 整组替换产品的材质关系，并把遗留列 {@code products.material} 一并回写。{@code codes == null} = 不动。
     *
     * <p><b>为什么要回写遗留列</b>：材质有两个落点——关联表 {@code product_materials}（新的、多值）
     * 和主表 {@code products.material}（旧的、单值）。两处各有一套查询：{@code findByMaterial} /
     * {@code searchByFilters} 读遗留列，{@code searchByMultiFilters} 读关联表，**走哪条取决于本次
     * 请求还带了几个其它维度**。不回写的后果是：后台只用新 UI 填 {@code materialCodes} 时遗留列是
     * 空串，于是单维 {@code GET /api/products?material=X} 与"材质+系列"**静默返回空集**，而"材质+
     * 新维度"却有结果——运营看到的是"筛选有时候能用有时候不能用"。
     *
     * <p><b>为什么取第一个</b>：遗留列是 {@code varchar(50)} 单值，存不下多材质。关联表按
     * {@code sort_order} 有序，取排第一的那个 code，至少保证"主材质"可被旧查询命中；多材质的次要项
     * 仍只有关联表知道。这是替代方案的定位——**消灭分叉，不是让遗留列变成完整真相**。
     *
     * <p><b>为什么无材质时写空串而不是 {@code null}</b>：{@code products.material} 是
     * {@code varchar(50) NOT NULL}（{@code V1__baseline.sql} 建、此后无迁移放宽），写 null 会在
     * flush 时撞约束变成 500。空串也正是既有口径——{@code V16} 导入时对源数据缺失就写空串。
     *
     * <p><b>残留方向（本条没修）</b>：只传单值 {@code material} 而不传 {@code materialCodes} 时，
     * 仍是"只写遗留列、不建关联行"，多维护查询读不到。那条路要靠把 {@code material} 参数在服务端
     * 转成单元素 {@code materialCodes} 才能收口，属下一步删列时一起做的事；此处不顺手改，避免把
     * "对外契约不变"的替代方案做成行为变更。
     */
    private void replaceMaterials(Product product, List<String> codes) {
        if (codes == null) {
            return;
        }
        productMaterialRepository.deleteByProductId(product.getId());
        int order = 0;
        // 遗留列只存得下一个 code，取排序第一的有效 code；没有则空串（列 NOT NULL，见 javadoc）。
        String legacyCode = "";
        // 唯一键 (product_id, material_id)：同一 code 重复出现只算一条，否则直接撞唯一键 500。
        for (String code : new LinkedHashSet<>(codes)) {
            String normalized = blankToNull(code);
            if (normalized == null) {
                continue;
            }
            Material material = materialRepository.findByCode(normalized)
                    .orElseThrow(() -> new ResourceNotFoundException("材质", "code", normalized));
            if (order == 0) {
                legacyCode = normalized;
            }
            ProductMaterial row = new ProductMaterial();
            row.setProduct(product);
            row.setMaterial(material);
            row.setSortOrder(order++);
            productMaterialRepository.save(row);
        }
        // 实体已在事务内被管理，dirty checking 会在 flush 时把这一句带出去，无需再 save 一次。
        product.setMaterial(legacyCode);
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
        // 未指定状态即"新建即发布"：复用 Product.STATUS_PUBLISHED（公开可见性判据的唯一定义点），
        // 不在这里再写一份字面量——否则改动可见性口径时，新建的记录会带着旧状态进来、
        // 建完立刻从公开列表消失。
        product.setStatus(request.getStatus() != null ? request.getStatus() : Product.STATUS_PUBLISHED);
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

        Map<String, ProductTranslationResponse> translations = productQueryService.translationsOf(savedProduct);
        String name = productQueryService.displayName(savedProduct);
        logService.log("CREATE", "PRODUCT", savedProduct.getId(), name,
                "创建产品：" + name + " (" + savedProduct.getCompanyCode() + ")");
        return productQueryService.assembleSingle(savedProduct);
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
        // 复制件一律回到发布态：否则复制一个停用品会得到另一个停用品，运营还得手动改两次。
        copy.setStatus(Product.STATUS_PUBLISHED);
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

        Map<String, ProductTranslationResponse> translations = productQueryService.translationsOf(saved);
        String name = productQueryService.displayName(saved);
        String sourceName = productQueryService.displayName(source);
        logService.log("CREATE", "PRODUCT", saved.getId(), name,
                "复制产品：" + sourceName + " → " + name + " (" + saved.getCompanyCode() + ")");
        return productQueryService.assembleSingle(saved);
    }

    private String toJson(List<String> paths) {
        try {
            return objectMapper.writeValueAsString(paths);
        } catch (JsonProcessingException e) {
            return "[]";
        }
    }

    public Page<ProductResponse> getAllProducts(Pageable pageable, ProductSearchScope scope) {
        return productQueryService.getAllProducts(pageable, scope);
    }

    public ProductResponse getProductById(Long id) {
        return productQueryService.getProductById(id);
    }

    public ProductResponse getProductByCompanyCode(String companyCode) {
        return productQueryService.getProductByCompanyCode(companyCode);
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

        Map<String, ProductTranslationResponse> translations = productQueryService.translationsOf(updatedProduct);
        String name = productQueryService.displayName(updatedProduct);
        logService.log("UPDATE", "PRODUCT", updatedProduct.getId(), name, "更新产品：" + name);
        return productQueryService.assembleSingle(updatedProduct);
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
        return productQueryService.searchProducts(keyword, pageable, scope);
    }

    /**
     * **组合搜索**：{@code search} / {@code material} / {@code seriesId} 三者可同时生效（AND）。
     * 公开端传 {@link ProductSearchScope#PUBLIC}（只命中 reviewed），管理端传
     * {@link ProductSearchScope#ADMIN}（含 draft）。
     */
    public Page<ProductResponse> searchProducts(String keyword, String material, Long seriesId,
                                                Pageable pageable, ProductSearchScope scope) {
        return productQueryService.searchProducts(keyword, material, seriesId, pageable, scope);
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
        return productQueryService.searchProducts(filter, pageable, scope);
    }

    public Page<ProductResponse> getProductsByMaterial(String material, Pageable pageable,
                                                       ProductSearchScope scope) {
        return productQueryService.getProductsByMaterial(material, pageable, scope);
    }

    /**
     * OP-71：详情页"相关产品"此前走 findAll(size=500) 全量 + 内存过滤——产品超 500 条后
     * 同系列推荐静默变少。改为按 seriesId 分页查询，DB 只返回需要的条数。
     */
    public Page<ProductResponse> getProductsBySeriesId(Long seriesId, Pageable pageable,
                                                       ProductSearchScope scope) {
        return productQueryService.getProductsBySeriesId(seriesId, pageable, scope);
    }

    public boolean checkCompanyCodeExists(String companyCode) {
        return productQueryService.checkCompanyCodeExists(companyCode);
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

    /**
     * CSV 导出。事务边界与抽取前同位（读路径唯一的 {@code @Transactional(readOnly = true)}）：
     * 方法体已搬到 {@link ProductQueryService#exportProductsCsv}，这里只保留入口与事务注解。
     */
    @Transactional(readOnly = true)
    public void exportProductsCsv(java.io.OutputStream outputStream, String search, String category) throws java.io.IOException {
        productQueryService.exportProductsCsv(outputStream, search, category);
    }
}
