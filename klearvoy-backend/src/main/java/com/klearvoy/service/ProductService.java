package com.klearvoy.service;

import com.klearvoy.common.LikePattern;
import com.klearvoy.common.VersionGuard;
import com.klearvoy.dto.request.ProductCreateRequest;
import com.klearvoy.dto.request.ProductTranslationRequest;
import com.klearvoy.dto.request.ProductUpdateRequest;
import com.klearvoy.dto.request.ProductVariantRequest;
import com.klearvoy.dto.response.BatchDeleteResponse;
import com.klearvoy.dto.response.ProductResponse;
import com.klearvoy.dto.response.ProductTranslationResponse;
import com.klearvoy.entity.Product;
import com.klearvoy.entity.ProductCategory;
import com.klearvoy.entity.ProductFinish;
import com.klearvoy.entity.ProductImage;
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
import com.klearvoy.repository.FileRepository;
import com.klearvoy.repository.InstallationMethodRepository;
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
import com.klearvoy.util.AliOssUtil;
import com.klearvoy.util.PublicProductImageRef;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Predicate;

@Slf4j
@Service
@RequiredArgsConstructor
public class ProductService {

    /**
     * {@code products.company_code} 是 varchar(50)（{@code @Column(length = 50)} 与建表脚本一致）。
     * 复制出来的编码必须落在这个宽度里，否则插入会被列宽拒绝。
     */
    static final int COMPANY_CODE_MAX_LENGTH = 50;

    /** 第一份副本的后缀。之后是「-副本2」「-副本3」……没有「-副本1」，与原先短编码的序号一致。 */
    private static final String COPY_MARK = "-副本";

    /** 同一源码连续占号的上限。占满后报编码已存在，而不是一直查下去。 */
    private static final int MAX_COPY_ATTEMPTS = 9999;

    /** 后缀最长形态（{@code -副本9999}）的字符数，用于确定前缀查询的最短公共前缀。 */
    private static final int COPY_SUFFIX_MAX_LENGTH = (COPY_MARK + MAX_COPY_ATTEMPTS).length();

    /** 候选编码的最小公共前缀长度：所有候选都以前 43 字（50 - 最长后缀）开头。 */
    private static final int COPY_PREFIX_LENGTH = COMPANY_CODE_MAX_LENGTH - COPY_SUFFIX_MAX_LENGTH;

    /** 批量删除单次 id 上限：防止一次请求把任意多的产品塞进同一事务。 */
    public static final int MAX_BATCH_DELETE_IDS = 100;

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
    private final InstallationMethodRepository installationMethodRepository;
    private final OperationLogService logService;
    private final OssCleanupService ossCleanupService;
    /** 彻底清除前核对文件库是否仍引用同一对象。产品图上传会落一条 {@code files} 行。 */
    private final FileRepository fileRepository;
    /**
     * 公共桶虚拟主机 {@code {bucket}.{endpoint}}，与 {@link AliOssUtil#upload} 拼进 fileUrl 的是同一形态。
     * 彻底清除只把这个 host（以及没有 host 的相对键）当成公共桶对象；私有桶不参与——产品图不进私有桶，
     * 删除走的也是公共桶，认错 host 会把同名对象从公共桶删掉。
     */
    @Value("${aliyun.oss.bucket-name}")
    private String ossBucketName;
    @Value("${aliyun.oss.endpoint}")
    private String ossEndpoint;
    /**
     * 只读查询与响应映射（含装配链）已抽到 {@link ProductQueryService}。
     * <p>依赖方向恒为 ProductService → ProductQueryService：装配链是读写共用（写路径落库后也要回响应），
     * 反向注入会成构造器循环依赖。
     */
    private final ProductQueryService productQueryService;
    private static final ObjectMapper objectMapper = new ObjectMapper();

    // ==================== 翻译写入（upsert / 删除）====================

    private boolean hasBlankName(Map<String, ProductTranslationRequest> translations, String lang) {
        if (translations == null) {
            return true;
        }
        ProductTranslationRequest entry = translations.get(lang);
        return entry == null || entry.getName() == null || entry.getName().isBlank();
    }

    /** 创建：zh 与 en 名称都必须非空（延续旧 @NotBlank 不变量）。 */
    private void validateForCreate(Map<String, ProductTranslationRequest> translations) {
        TranslationStoreRegistry.validateLangs(translations);
        if (hasBlankName(translations, "zh")) {
            throw new BusinessException("产品中文名称不能为空");
        }
        if (hasBlankName(translations, "en")) {
            throw new BusinessException("产品英文名称不能为空");
        }
    }

    /** 更新：请求里**出现**的 zh/en 名称不可为空（不可清空）；未出现则不动。 */
    private void validateForUpdate(Map<String, ProductTranslationRequest> translations) {
        TranslationStoreRegistry.validateLangs(translations);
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

    /**
     * 创建路径的变体不变量：{@code variants} 缺失、空数组、或只含 null 项都视为「没有变体」，直接拒绝。
     *
     * <p>与更新路径的"null = 不动"不同——创建时没有旧变体可保留，缺失就是真的零变体。复制产品的
     * 历史例外（源产品本来没有变体行）不走这里，仍由 {@code copyProduct} 的显式判断决定是否复制。
     */
    private static void validateVariantsForCreate(List<ProductVariantRequest> items) {
        if (items == null || items.stream().noneMatch(Objects::nonNull)) {
            throw new BusinessException("创建产品时至少需要一个变体（规格），variants 不能为空");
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
     * 整组替换产品的材质关系。{@code codes == null} = 不动。
     *
     * <p>材质的唯一事实源是 {@code product_materials}。遗留列 {@code products.material} 仍是
     * {@code varchar(50) NOT NULL}：已入库的 {@code V25__add_contact_version} 只给 contacts 加
     * version，不会删它；删列草稿在 {@code deliverables/db-migration-V22-V25/}，未进 migration，
     * 不要现在 DROP。这里只写空串占位，不再写入材质码——写了会重新造出
     * 「旧列 vs 关联表」两个数据源。查询侧（含关键字 + 材质的 {@code searchByFilters}）全部走关联表。
     *
     * <p><b>为什么无材质时写空串而不是 {@code null}</b>：该列 NOT NULL（{@code V1__baseline.sql} 建、
     * 此后无迁移放宽），写 null 会在 flush 时撞约束变成 500。空串也正是既有口径——{@code V16}
     * 导入时对源数据缺失就写空串。
     */
    private void replaceMaterials(Product product, List<String> codes) {
        if (codes == null) {
            return;
        }
        productMaterialRepository.deleteByProductId(product.getId());
        // ⚠️ 同 replaceImages：Hibernate 先插后删，不 flush 会让新行先于旧行删除被插入，
        //    撞唯一键 (product_id, material_id) —— 编辑时原样保存也会失败。
        productMaterialRepository.flush();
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
        // 遗留列 `products.material` 仍是 varchar(50) NOT NULL。删列草稿未入库
        // （已入库的 V25 是 contacts.version，不会删本列），这里必须继续写，
        // 但**只写空串、不再写第一个 code**：
        // 写了就会重新造出"旧列 vs 关联表"两个数据源，正是 V22 要消灭的口径分裂。
        // 查询侧（findByMaterial / findPublishedByMaterial / searchByFilters / 多维筛选）已全部改走关联表。
        product.setMaterial("");
    }

    /**
     * 决定这次写入 {@code product_materials} 的 code 列表。
     *
     * <p>公开读写只认关联表。后台必填下拉提交单值 {@code material}，多选才是
     * {@code materialCodes}。只填下拉时 codes 为空（创建时也可能整段省略），这里把下拉
     * code 并成唯一一条，再交给 {@link #replaceMaterials}。遗留列仍由
     * {@code replaceMaterials} 写成空串，不在这里回写材质码。
     *
     * <p>{@code preserveWhenCodesAbsent}：更新接口里 {@code materialCodes == null}
     * 表示「不改关联」。此时即使请求带了 {@code material} 也不回退——老客户端只改
     * 名称或图片时，不该把已有多材质收成单值。创建接口没有「不动」语义，null 与空列表
     * 一样可以回退下拉。
     *
     * <p>codes 里已有非空白项时原样返回（多选优先，不把下拉再插进去）。
     */
    private List<String> materialCodesForWrite(List<String> materialCodes, String material,
                                                boolean preserveWhenCodesAbsent) {
        if (hasEffectiveMaterialCode(materialCodes)) {
            return materialCodes;
        }
        if (materialCodes == null && preserveWhenCodesAbsent) {
            return null;
        }
        String primary = blankToNull(material);
        if (primary == null) {
            return materialCodes;
        }
        return List.of(primary);
    }

    /** codes 里是否至少有一条非空白材质码。null / 空列表 / 只有空白都算「没有」。 */
    private static boolean hasEffectiveMaterialCode(List<String> codes) {
        if (codes == null) {
            return false;
        }
        for (String code : codes) {
            if (blankToNull(code) != null) {
                return true;
            }
        }
        return false;
    }

    /**
     * 整组替换产品图片（V22）。**唯一事实源是 {@code product_images}**。
     *
     * <p><b>为什么必须新建这个方法而不是只删旧列写入</b>：改造前应用层**从未**写过
     * {@code product_images}（只有 V16 导入脚本用 SQL 写过），图片一直存在
     * {@code products.image_path / image_paths} 两个列里。若直接删掉那两列的写入，
     * 新上传的图片会无处可去——用户看到的是"图片上传成功但产品页没有图"。
     *
     * <p><b>为什么删完必须 flush</b>：Hibernate 的 ActionQueue 执行顺序是
     * Inserts → Updates → Deletions，即**先插后删**。V22 给 {@code product_images} 加了
     * 「一产品一封面」唯一约束（{@code uk_product_images_one_cover}），不 flush 的话
     * 新封面行会先于旧封面行的删除被插入 → 直接撞唯一键。
     *
     * @param imagePaths 全部图片（顺序即展示顺序）；{@code null} 表示"不改动"
     * @param coverPath  显式指定的封面；为空则取 {@code imagePaths} 第一个
     */
    private void replaceImages(Product product, List<String> imagePaths, String coverPath) {
        if (imagePaths == null && (coverPath == null || coverPath.isBlank())) {
            return; // 两个都没传 = 不动图片，与部分更新语义一致
        }
        productImageRepository.deleteByProductId(product.getId());
        productImageRepository.flush(); // 必须先删后插，理由见 javadoc

        List<String> ordered = new ArrayList<>();
        if (coverPath != null && !coverPath.isBlank()) {
            ordered.add(coverPath);
        }
        if (imagePaths != null) {
            for (String path : imagePaths) {
                if (path != null && !path.isBlank() && !ordered.contains(path)) {
                    ordered.add(path);
                }
            }
        }

        int order = 0;
        for (String path : ordered) {
            ProductImage image = new ProductImage();
            image.setProduct(product);
            image.setImagePath(path);
            image.setIsCover(order == 0);
            image.setSortOrder(order++);
            image.setCreatedAt(java.time.LocalDateTime.now());
            productImageRepository.save(image);
        }
    }

    /** 整组替换产品的表面处理关系。{@code codes == null} = 不动。 */
    private void replaceFinishes(Product product, List<String> codes) {
        if (codes == null) {
            return;
        }
        productFinishRepository.deleteByProductId(product.getId());
        // ⚠️ 同 replaceImages：先插后删会撞唯一键 (product_id, finish_id)。
        productFinishRepository.flush();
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
     *
     * <p><b>null 项必须先过滤、再校验、最后才删旧行</b>：客户端传 {@code [null]} 时若只判断
     * {@code items.isEmpty()}，会先删掉全部旧变体、再插 0 条——旧数据没了、新数据也没进来。
     * 因此本方法把「过滤后是否还有有效项」的判断放在 {@code deleteByProductId} **之前**。
     */
    private void replaceVariants(Product product, List<ProductVariantRequest> items) {
        replaceVariants(product, items, true);
    }

    /**
     * @param validateInstallMethod 是否校验 {@code installMethodCode} 在字典里存在。
     *        用户写入路径必须校验；复制产品时传 {@code false}——历史变体可能引用已下线的字典项，
     *        复制件应原样保留，不能因此失败。
     */
    private void replaceVariants(Product product, List<ProductVariantRequest> items,
                                 boolean validateInstallMethod) {
        if (items == null) {
            return;
        }
        List<ProductVariantRequest> validItems = items.stream().filter(Objects::nonNull).toList();
        if (validItems.isEmpty()) {
            throw new BusinessException("产品至少需要保留一个变体（规格）");
        }
        if (validateInstallMethod) {
            validateInstallMethodCodes(validItems);
        }
        // KV-40：DTO 注释写明「最多一个 isDefault=true」，但此前没有校验，两个 true 会原样落库。
        // 必须放在删除旧行**之前**——否则拒绝时旧变体已经被删。
        long defaultCount = validItems.stream()
                .filter(item -> Boolean.TRUE.equals(item.getIsDefault()))
                .count();
        if (defaultCount > 1) {
            throw new BusinessException("只能有一个默认变体");
        }
        productVariantRepository.deleteByProductId(product.getId());
        // ⚠️ 同 replaceImages：先插后删会撞唯一键 (product_id, size_text)
        //    （size_text 为 NULL 的行不受该唯一键约束，但非空规格会撞）。
        productVariantRepository.flush();
        boolean hasExplicitDefault = validItems.stream()
                .anyMatch(item -> Boolean.TRUE.equals(item.getIsDefault()));
        // 唯一键 (product_id, size_text)：size_text 相同的条目只留第一条；size_text 为空的
        // 不受唯一键约束（MySQL 唯一键里 NULL 互不相同），故不去重。
        Set<String> seen = new LinkedHashSet<>();
        int added = 0;
        for (ProductVariantRequest item : validItems) {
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

    /**
     * 变体里的安装方式代码必须是已存在的字典项（与材质/表面处理同一口径）。
     * 空白 = 沿用产品级安装方式，不在这里查字典。
     */
    private void validateInstallMethodCodes(List<ProductVariantRequest> items) {
        for (ProductVariantRequest item : items) {
            requireKnownInstallationMethod(item.getInstallMethodCode());
        }
    }

    /**
     * 产品级 {@code installationMethod} 与变体 {@code installMethodCode} 共用这一条：
     * 非空 code 必须在 {@code installation_methods} 里。两处分开写会让产品列收下字典里没有的值，
     * 详情用代码本身冒充名称，筛选下拉里又选不中。
     *
     * <p>空白直接返回——变体可空（沿用产品级）；产品级必填由 {@code @NotBlank} 挡住。
     */
    private void requireKnownInstallationMethod(String raw) {
        String code = blankToNull(raw);
        if (code == null) {
            return;
        }
        if (installationMethodRepository.findByCode(code).isEmpty()) {
            throw new ResourceNotFoundException("安装方式", "code", code);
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
        // 创建路径的变体是**必需维度**：缺失或（过滤 null 后）为空都会留下一个没有 SKU 的 SPU。
        // 校验必须在 save 之前，不能依赖 replaceVariants 里的空列表判断——它把 null 当作「不动」。
        validateVariantsForCreate(request.getVariants());
        // 图片地址在落库前拒绝。复制产品不走这里：它抄的是已有行，见 copyProduct。
        requireWritableImages(request.getImagePath(), request.getImagePaths());

        Series series = seriesRepository.findById(request.getSeriesId())
                .orElseThrow(() -> new ResourceNotFoundException("系列", "id", request.getSeriesId()));
        // 与变体 installMethodCode 同一条字典校验。放在系列查找之后：缺系列的请求仍先报系列不存在。
        String installationMethod = blankToNull(request.getInstallationMethod());
        requireKnownInstallationMethod(installationMethod);

        Product product = new Product();
        product.setCompanyCode(request.getCompanyCode());
        product.setInstallationMethod(installationMethod);
        // 遗留列 NOT NULL，删列草稿未进 migration，这里必须继续写；不再存任何材质码——唯一事实源是 product_materials。
        // replaceMaterials 会在下面按 request.getMaterialCodes() 建关联行。
        product.setMaterial("");
        product.setSeries(series);
        product.setSubtype(request.getSubtype());
        // 未指定状态即"新建即发布"：复用 Product.STATUS_PUBLISHED（公开可见性判据的唯一定义点），
        // 不在这里再写一份字面量——否则改动可见性口径时，新建的记录会带着旧状态进来、
        // 建完立刻从公开列表消失。
        product.setStatus(request.getStatus() != null ? request.getStatus() : Product.STATUS_PUBLISHED);
        product.setCreator(request.getCreator());
        product.setRemark(request.getRemark());
        // 图片不再写 products.image_path / image_paths（V22）：唯一事实源是 product_images，
        // 由下面的 replaceImages 在拿到产品 id 之后落库。两列仍在；删列草稿未入库，不要现在 DROP。

        // 新维度先落（需要产品 id 才能建关联行），再回写主表上的类目/风格/型号。
        Product savedProduct = productRepository.save(product);
        savedProduct.setShtModel(blankToNull(request.getShtModel()));
        savedProduct.setCategory(resolveCategory(request.getCategoryId()));
        savedProduct.setStyle(resolveStyle(request.getStyleId()));
        replaceMaterials(savedProduct, materialCodesForWrite(
                request.getMaterialCodes(), request.getMaterial(), false));
        replaceFinishes(savedProduct, request.getFinishCodes());
        replaceVariants(savedProduct, request.getVariants());
        replaceImages(savedProduct, request.getImagePaths(), request.getImagePath());
        TranslationStoreRegistry.applyUpsert(store, savedProduct, request.getTranslations());

        Map<String, ProductTranslationResponse> translations = productQueryService.translationsOf(savedProduct);
        String name = productQueryService.displayName(savedProduct);
        logService.logAfterCommit("CREATE", "PRODUCT", savedProduct.getId(), name,
                "创建产品：" + name + " (" + savedProduct.getCompanyCode() + ")");
        return productQueryService.assembleSingle(savedProduct);
    }

    @Transactional
    public ProductResponse copyProduct(Long id) {
        Product source = productRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("产品", "id", id));

        // 源码可以已经是 50 字。直接接「-副本」或数字会超出 varchar(50)，
        // 插入时撞列宽，再被收成泛化的「数据冲突」。按后缀长度截断源码，写入前再核一次宽度。
        // 并发复制仍可能同时通过 exists 检查、撞上 uk_products_active_company_code，
        // 那条由 GlobalExceptionHandler 单独说成「产品编码已存在」。
        // 一次性取出同前缀的活跃编码，在本地挑号：此前循环里逐个 existsByCompanyCode，
        // 最坏 9999 次 SQL；现在无论占号多少都只查一次。前缀取候选的公共前缀
        // （源码截到 43 字），LIKE 通配符按字面量转义。
        String sourceCode = source.getCompanyCode();
        Set<String> takenCodes = new HashSet<>(
                productRepository.findActiveCompanyCodesStartingWith(
                        LikePattern.escape(copyCodePrefix(sourceCode))));
        String newCode = allocateCopyCompanyCode(sourceCode, takenCodes::contains);
        if (newCode.length() > COMPANY_CODE_MAX_LENGTH) {
            throw new BusinessException("公司编码长度不能超过50");
        }

        Product copy = new Product();
        copy.setCompanyCode(newCode);
        copy.setShtModel(source.getShtModel());
        copy.setInstallationMethod(source.getInstallationMethod());
        // 遗留列只写空串（NOT NULL 占位）；材质由下面复制 product_materials 关联行承载。
        copy.setMaterial("");
        copy.setSeries(source.getSeries());
        copy.setCategory(source.getCategory());
        copy.setStyle(source.getStyle());
        copy.setSubtype(source.getSubtype());
        // 复制件一律回到发布态：否则复制一个停用品会得到另一个停用品，运营还得手动改两次。
        copy.setStatus(Product.STATUS_PUBLISHED);
        copy.setCreator(source.getCreator());
        copy.setRemark(source.getRemark());
        // 图片不再复制旧列（V22）：改在 save 之后复制 product_images 行，见下方 replaceImages。

        Product saved = productRepository.save(copy);
        copyTranslations(source, saved);
        // 新维度的关联行也要跟着复制，否则"复制产品"会静默丢掉类目/风格以外的材质·表面处理·变体。
        replaceMaterials(saved, productMaterialRepository.findByProductIdOrderBySortOrderAsc(source.getId())
                .stream().map(row -> row.getMaterial().getCode()).toList());
        // 复制件与原产品共享同一批 OSS 对象（只复制路径，不复制文件）。不做 OSS 真拷贝。
        // 这里不重校验路径：源行可能是收紧口径之前写入的。新的写入走 request 校验。
        // purge 时若其它产品的 product_images 或 files.file_path 规范化后仍引用同一 key，会跳过删除。
        replaceImages(saved, productImageRepository
                .findByProductIdOrderByIsCoverDescSortOrderAsc(source.getId())
                .stream().map(ProductImage::getImagePath).toList(), null);
        replaceFinishes(saved, productFinishRepository.findByProductIdOrderBySortOrderAsc(source.getId())
                .stream().map(row -> row.getFinish().getCode()).toList());
        // 变体只在源产品确实有变体时复制：`replaceVariants` 拒绝空列表（产品至少 1 个变体），
        // 而历史产品（V16 之前的手工数据）本来就没有变体行，复制它们不该失败。
        List<ProductVariantRequest> variantSnapshot = productVariantRepository
                .findByProductIdOrderBySortOrderAsc(source.getId())
                .stream().map(ProductService::toVariantRequest).toList();
        if (!variantSnapshot.isEmpty()) {
            replaceVariants(saved, variantSnapshot, false);
        }

        Map<String, ProductTranslationResponse> translations = productQueryService.translationsOf(saved);
        String name = productQueryService.displayName(saved);
        String sourceName = productQueryService.displayName(source);
        logService.logAfterCommit("CREATE", "PRODUCT", saved.getId(), name,
                "复制产品：" + sourceName + " → " + name + " (" + saved.getCompanyCode() + ")");
        return productQueryService.assembleSingle(saved);
    }

    /**
     * 复制候选编码的公共前缀：所有候选（{@code 源码截断到 room + 后缀}）都以前
     * {@link #COPY_PREFIX_LENGTH} 字（或更短的源码本身）开头。用最长的公共前缀查一次，
     * 一次拿回所有可能冲突的编码。
     */
    static String copyCodePrefix(String sourceCode) {
        String source = sourceCode == null ? "" : sourceCode;
        return source.length() <= COPY_PREFIX_LENGTH ? source : source.substring(0, COPY_PREFIX_LENGTH);
    }

    /**
     * 为复制件挑一个尚未占用、且不超过 {@link #COMPANY_CODE_MAX_LENGTH} 的公司编码。
     * 源码过长时从末尾截掉，保留前缀（型号前缀比尾巴更能认出是哪条产品）。
     */
    static String allocateCopyCompanyCode(String sourceCode, Predicate<String> taken) {
        String source = sourceCode == null ? "" : sourceCode;
        for (int n = 1; n <= MAX_COPY_ATTEMPTS; n++) {
            String candidate = fitCopyCompanyCode(source, n);
            if (candidate.length() > COMPANY_CODE_MAX_LENGTH) {
                throw new BusinessException("公司编码长度不能超过50");
            }
            if (!taken.test(candidate)) {
                return candidate;
            }
        }
        throw new BusinessException("产品编码已存在");
    }

    /**
     * 第 {@code n} 份副本（从 1 起）的编码。后缀放得下就原样拼接；放不下就截断源码。
     * 结果长度始终 ≤ {@link #COMPANY_CODE_MAX_LENGTH}。
     */
    static String fitCopyCompanyCode(String sourceCode, int n) {
        if (n < 1) {
            throw new IllegalArgumentException("copy sequence must be >= 1");
        }
        String suffix = n == 1 ? COPY_MARK : COPY_MARK + n;
        if (suffix.length() > COMPANY_CODE_MAX_LENGTH) {
            throw new BusinessException("公司编码长度不能超过50");
        }
        String source = sourceCode == null ? "" : sourceCode;
        int room = COMPANY_CODE_MAX_LENGTH - suffix.length();
        String head = source.length() <= room ? source : source.substring(0, room);
        return head + suffix;
    }

    private String toJson(List<String> paths) {
        try {
            return objectMapper.writeValueAsString(paths);
        } catch (JsonProcessingException e) {
            return "[]";
        }
    }

    @Transactional
    public ProductResponse updateProduct(Long id, ProductUpdateRequest request) {
        Product product = productRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("产品", "id", id));

        // OP-49 遗留：先比对版本再改字段。服务端是"先查后改"，事务内读到的永远是最新版本，
        // 因此只靠 @Version 挡不住"拿着旧表单提交"的覆盖——必须用客户端回传的版本号判定。
        VersionGuard.requireMatch(request.getVersion(), product.getVersion());
        validateForUpdate(request.getTranslations());
        // 先拒绝非法图片，再改其它字段。不通过时产品行保持原样。
        requireWritableImages(request.getImagePath(), request.getImagePaths());

        if (request.getInstallationMethod() != null) {
            // 与创建、与变体 installMethodCode 同一条字典校验。空白仍写成空串（列 NOT NULL）。
            String installationMethod = blankToNull(request.getInstallationMethod());
            requireKnownInstallationMethod(installationMethod);
            product.setInstallationMethod(installationMethod == null ? "" : installationMethod);
        }
        // 单值 material 不写遗留列（该列继续由 replaceMaterials 写成空串）。
        // 只填必填下拉、materialCodes 为空时，materialCodesForWrite 会把这个 code 并进关联表。
        // materialCodes == null 仍是「不改关联」，不能在这里用 getMaterial() 覆盖已有多材质。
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
        // 图片不再写 products.image_path / image_paths（V22）：改由下面的 replaceImages
        // 落到 product_images（唯一事实源）。两列仍在；删列草稿未入库，不要现在 DROP。
        // ⚠️ 部分更新语义保留：两个字段都为 null 时不动图片（replaceImages 内部判断）。
        // getImagePaths() 缺省必须是 null；收成空列表会走先删后插，把没传图片的更新变成清空。

        Product updatedProduct = productRepository.save(product);
        replaceMaterials(updatedProduct, materialCodesForWrite(
                request.getMaterialCodes(), request.getMaterial(), true));
        replaceImages(updatedProduct, request.getImagePaths(), request.getImagePath());
        replaceFinishes(updatedProduct, request.getFinishCodes());
        replaceVariants(updatedProduct, request.getVariants());
        TranslationStoreRegistry.applyUpsert(store, updatedProduct, request.getTranslations());

        Map<String, ProductTranslationResponse> translations = productQueryService.translationsOf(updatedProduct);
        String name = productQueryService.displayName(updatedProduct);
        logService.logAfterCommit("UPDATE", "PRODUCT", updatedProduct.getId(), name, "更新产品：" + name);
        return productQueryService.assembleSingle(updatedProduct);
    }

    /**
     * **软删除**（V22）：只写 {@code deleted_at}，不动任何子行、不删 OSS 对象。
     *
     * <p>为什么不再显式删翻译/变体/材质/图片：30 天内要能**完整恢复**。删了子行，
     * 恢复出来就是一个没有翻译、没有规格、没有图的空壳。真正的物理清除由
     * {@code ProductPurgeService} 在 30 天后执行（先收集 OSS key、再删行）。
     *
     * <p>幂等：已删除的记录重复调用直接返回，不重复写审计日志。
     */
    @Transactional
    public void deleteProduct(Long id) {
        Product product = productRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("产品", "id", id));
        if (product.getDeletedAt() != null) {
            return;
        }
        product.setDeletedAt(java.time.LocalDateTime.now());
        logService.logAfterCommit("DELETE", "PRODUCT", id, null, "软删除产品 (ID: " + id + ")");
    }

    @Transactional
    public BatchDeleteResponse batchDeleteProducts(List<Long> ids) {
        if (ids == null || ids.isEmpty()) {
            throw new BusinessException("请选择要删除的产品");
        }
        if (ids.size() > MAX_BATCH_DELETE_IDS) {
            throw new BusinessException("单次批量删除最多 " + MAX_BATCH_DELETE_IDS + " 个产品");
        }
        List<Long> requested = ids.stream().filter(Objects::nonNull).distinct().toList();
        if (requested.isEmpty()) {
            throw new BusinessException("请选择要删除的产品");
        }
        List<Product> products = productRepository.findAllById(requested);
        java.time.LocalDateTime now = java.time.LocalDateTime.now();
        int affected = 0;
        Set<Long> foundIds = new HashSet<>();
        for (Product product : products) {
            foundIds.add(product.getId());
            if (product.getDeletedAt() == null) {
                product.setDeletedAt(now);
                affected++;
            }
        }
        // 不存在的 id 不再静默跳过：回传给调用方，避免「点了 10 个只删了 6 个却显示成功」。
        List<Long> missingIds = requested.stream().filter(id -> !foundIds.contains(id)).toList();
        logService.logAfterCommit("DELETE", "PRODUCT", null, null,
                "批量软删除产品 (" + affected + "/" + requested.size() + " 个，缺失 "
                        + missingIds.size() + " 个)");
        return new BatchDeleteResponse(affected, missingIds);
    }

    /**
     * 从回收站恢复（V22）。恢复后立刻对访客可见（若 status 仍是「正常」）。
     *
     * <p>⚠️ V24 之后活跃唯一约束在生成列 {@code active_company_code} 上：若该编码下已有
     * **新建的**未删除产品，恢复会让两行的生成列都等于同一编码 → 撞唯一键。
     * 所以这里必须提前校验并给出可读的业务错误，而不是让数据库抛 500。
     */
    @Transactional
    public void restoreProduct(Long id) {
        Product product = productRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("产品", "id", id));
        if (product.getDeletedAt() == null) {
            return;
        }
        if (productRepository.existsByCompanyCode(product.getCompanyCode())) {
            throw new BusinessException("编码 " + product.getCompanyCode()
                    + " 已被另一个未删除的产品占用，请先处理后再恢复");
        }
        product.setDeletedAt(null);
        logService.logAfterCommit("RESTORE", "PRODUCT", id, null, "恢复产品 (ID: " + id + ")");
    }

    /**
     * **立即物理清除**（回收站里的「彻底删除」）。唯一会真正丢数据 + 删 OSS 对象的入口。
     * {@link ProductPurgeService} 的定时清理也走这里，不另写一套删除。
     *
     * <p>顺序不能反：**先**把 OSS key 收集好、并读完其它产品仍在用的路径，**再**删 DB 行——
     * 行删掉之后就取不到 {@code product_images.image_path} 了。其它产品是否仍引用，
     * 用与删除相同的 {@link #toObjectKey} 比较（含已软删除、尚未清除的产品：它们 30 天内还要恢复）。
     *
     * <p>复制产品与原产品共用 OSS 对象（只复制路径，不做真拷贝）。某个 key 规范化后仍出现在
     * 其它产品的 {@code product_images} 里，或 {@code files.file_path} 按同一规则收成同一 key，
     * 就跳过该对象。两边同时 purge 时各自都能看见对方，于是都跳过——最坏留下孤儿对象，
     * 不会把还在用的图删掉。文件库同理：产品图上传会留一条 {@code files} 行，相对键
     * {@code videos/}、{@code files/document/} 若写进图片路径，绝对 URL 的本桶校验挡不住，
     * 不查 {@code file_path} 就会把文件库仍在用的对象删掉。对不上本桶 host 的 URL 两边都不参与：
     * 既不拿去删，也不算「还被引用」。
     *
     * <p>子行（翻译/变体/材质/表面处理/图片）靠 V24 起的 {@code ON DELETE CASCADE} 跟随；
     * 为兼容测试环境的 H2（{@code ddl-auto} 不生成 CASCADE），仍显式删除，保证 prod/test 一致。
     */
    @Transactional
    public void purgeProduct(Long id) {
        Product product = productRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("产品", "id", id));
        if (product.getDeletedAt() == null) {
            throw new BusinessException("只能彻底清除回收站中的产品，请先删除");
        }
        List<String> keys = collectImageObjectKeys(id);
        // 删行之前读。不依赖批量删除是否已 flush；本产品自己的行由查询排除，不算「仍被引用」。
        // 没有可删的键时不扫产品图，也不扫 files。
        Set<String> referencedByOthers = keys.isEmpty() ? Set.of() : objectKeysReferencedByOthers(id);
        Set<String> referencedByFiles = keys.isEmpty() ? Set.of() : objectKeysReferencedByFiles();

        translationRepository.deleteByProductId(id);
        productVariantRepository.deleteByProductId(id);
        productMaterialRepository.deleteByProductId(id);
        productFinishRepository.deleteByProductId(id);
        productImageRepository.deleteByProductId(id);
        productRepository.deleteById(id);

        List<String> skipped = new ArrayList<>();
        for (String key : new LinkedHashSet<>(keys)) {
            if (referencedByOthers.contains(key) || referencedByFiles.contains(key)) {
                skipped.add(key);
                continue;
            }
            ossCleanupService.afterCommitDelete(key);
        }
        if (!skipped.isEmpty()) {
            log.info("彻底清除产品 id={} 时，{} 个 OSS 对象仍被其它产品的 product_images 或 files.file_path 引用，已跳过删除：{}",
                    id, skipped.size(), skipped);
        }
        logService.logAfterCommit("PURGE", "PRODUCT", id, product.getCompanyCode(),
                "彻底清除产品：" + product.getCompanyCode() + " (ID: " + id + ")");
    }

    /**
     * 其它产品 {@code product_images} 里出现过的本桶对象键。
     * 路径原样取出后走 {@link #toObjectKey}，与即将删除的 key 同一套规则；外链不会变成「仍被引用」。
     */
    private Set<String> objectKeysReferencedByOthers(Long productId) {
        return objectKeysOf(productImageRepository.findImagePathsByProductIdNot(productId));
    }

    /**
     * {@code files.file_path} 里出现过的本桶对象键。与 {@link #objectKeysReferencedByOthers} 同一套
     * {@link #toObjectKey}：文件库存相对键、产品图存本桶 URL（或反过来）必须对上同一个对象。
     * 外链即使路径逐字相同，也不算文件库还在用公共桶里的对象。
     */
    private Set<String> objectKeysReferencedByFiles() {
        return objectKeysOf(fileRepository.findAllFilePaths());
    }

    private Set<String> objectKeysOf(List<String> paths) {
        Set<String> referenced = new HashSet<>();
        for (String path : paths) {
            String key = toObjectKey(path);
            if (key != null) {
                referenced.add(key);
            }
        }
        return referenced;
    }

    /**
     * 请求里的图片地址。{@code imagePaths} 用 getter：只传 {@code imagePath} 时列表是从它合成的。
     * 封面字段单独再查一次，因为它可以和列表不是同一条。
     */
    private void requireWritableImages(String imagePath, List<String> imagePaths) {
        PublicProductImageRef.requireAccepted(imagePath, ossBucketName, ossEndpoint);
        if (imagePaths == null) {
            return;
        }
        for (String path : imagePaths) {
            PublicProductImageRef.requireAccepted(path, ossBucketName, ossEndpoint);
        }
    }

    /**
     * 收集产品图片里属于公共桶的对象键（本桶 URL 与相对路径）。
     *
     * <p><b>V22 起从 {@code product_images} 取，不再读旧列</b>。此前读 {@code image_path} /
     * {@code image_paths}，而应用层已改为只写新表 ⇒ 继续读旧列会**永远收集到空集**，
     * 物理清除后 OSS 对象全部残留（持续计费且无人发现）。
     *
     * <p>⚠️ 必须在删除 DB 行**之前**调用——行删了就取不到 image_path 了。
     */
    private List<String> collectImageObjectKeys(Long productId) {
        List<String> keys = new ArrayList<>();
        for (ProductImage image : productImageRepository
                .findByProductIdOrderByIsCoverDescSortOrderAsc(productId)) {
            addObjectKey(keys, image.getImagePath());
        }
        return keys;
    }

    private void addObjectKey(List<String> keys, String reference) {
        String key = toObjectKey(reference);
        if (key != null) {
            keys.add(key);
        }
    }

    /**
     * 把 {@code product_images.image_path} 收成公共桶对象键。没有本桶对象则返回 null。
     *
     * <p>删除与「是否仍被引用」必须走同一函数，否则同一对象的 URL 和相对路径会被当成两个键。
     */
    private String toObjectKey(String reference) {
        return toPublicBucketObjectKey(reference, ossBucketName, ossEndpoint);
    }

    /**
     * 只承认两类路径是公共桶对象：
     *
     * <ul>
     *   <li>没有 host 的相对键（历史数据，以及复制产品原样抄过来的路径——复制不做 OSS 真拷贝）；</li>
     *   <li>host 正好是配置的公共桶虚拟主机 {@code {bucket}.{endpoint}} 的 http(s) URL。
     *       查询串和 fragment 不是对象键（图片处理参数不能把同一个对象拆成两个键）。</li>
     * </ul>
     *
     * <p>以前只要看见 {@code ://} 就剥掉 scheme 和 host。于是外链
     * {@code https://example.com/images/avatar/} 后面接一条真实 key，会到公共桶删掉同名对象；
     * 反过来，一条无关 URL 只要路径相同，就会让真图看起来「仍被引用」而删不掉。
     * host 对不上（别的桶、别的域名、CDN、占位符桶名）就当这条路径不存在。
     */
    public static String toPublicBucketObjectKey(String reference, String bucketName, String endpoint) {
        if (reference == null || reference.isBlank()) {
            return null;
        }
        String ref = reference.trim();
        if (!hasHost(ref)) {
            return ref;
        }
        final URI uri;
        try {
            uri = new URI(ref);
        } catch (URISyntaxException ex) {
            return null;
        }
        String scheme = uri.getScheme();
        if (scheme != null && !scheme.equalsIgnoreCase("http") && !scheme.equalsIgnoreCase("https")) {
            return null;
        }
        String host = uri.getHost();
        String expected = publicBucketHost(bucketName, endpoint);
        if (host == null || expected == null || !stripTrailingDot(host).equalsIgnoreCase(expected)) {
            return null;
        }
        String path = uri.getPath();
        if (path == null || path.isBlank() || "/".equals(path)) {
            return null;
        }
        String key = path.charAt(0) == '/' ? path.substring(1) : path;
        return key.isEmpty() ? null : key;
    }

    private static boolean hasHost(String ref) {
        return ref.startsWith("//") || ref.indexOf("://") >= 0;
    }

    /**
     * 配置里的公共桶 host。桶名或 endpoint 是空的、未解析的 {@code ${...}}、或 {@code your-} 占位符时返回 null
     * ——这时候认不出「本桶」，绝对 URL 一律不当成对象键（相对键仍按原样）。
     */
    static String publicBucketHost(String bucketName, String endpoint) {
        String bucket = bucketName == null ? "" : bucketName.trim();
        String host = endpointHost(endpoint);
        if (!AliOssUtil.isUsableValue(bucket) || !AliOssUtil.isUsableValue(host)) {
            return null;
        }
        return bucket + "." + host;
    }

    private static String endpointHost(String endpoint) {
        if (endpoint == null) {
            return "";
        }
        String value = endpoint.trim();
        int scheme = value.indexOf("://");
        if (scheme >= 0) {
            value = value.substring(scheme + 3);
        }
        int slash = value.indexOf('/');
        if (slash >= 0) {
            value = value.substring(0, slash);
        }
        int colon = value.lastIndexOf(':');
        if (colon > 0 && value.substring(colon + 1).chars().allMatch(Character::isDigit)) {
            value = value.substring(0, colon);
        }
        return stripTrailingDot(value);
    }

    private static String stripTrailingDot(String host) {
        if (host.endsWith(".")) {
            return host.substring(0, host.length() - 1);
        }
        return host;
    }

    /**
     * CSV 导出。事务边界与抽取前同位（读路径唯一的 {@code @Transactional(readOnly = true)}）：
     * 方法体已搬到 {@link ProductQueryService#exportProductsCsv}，这里只保留入口与事务注解。
     */
    @Transactional(readOnly = true)
    public void exportProductsCsv(java.io.OutputStream outputStream, String search, String category) throws java.io.IOException {
        productQueryService.exportProductsCsv(outputStream, search, category);
    }

    /**
     * 带响应头回调的导出：首块查询成功后才调用 {@code responsePreparer} 写响应头/BOM，
     * 避免查询异常时响应已提交、错误无法回传（见 {@link ProductQueryService.CsvResponsePreparer}）。
     */
    @Transactional(readOnly = true)
    public void exportProductsCsv(java.io.OutputStream outputStream, String search, String category,
                                  ProductQueryService.CsvResponsePreparer responsePreparer) throws java.io.IOException {
        productQueryService.exportProductsCsv(outputStream, search, category, responsePreparer);
    }

    /**
     * 带完整筛选维度的导出（KV-26）：{@code search} / 材质 / 系列 / 类目 同时生效，
     * 与后台列表同一口径。旧重载保留给既有调用方（等价于两个维度都为 null）。
     */
    @Transactional(readOnly = true)
    public void exportProductsCsv(java.io.OutputStream outputStream, String search, String category,
                                  Long seriesId, Long categoryId,
                                  ProductQueryService.CsvResponsePreparer responsePreparer) throws java.io.IOException {
        productQueryService.exportProductsCsv(outputStream, search, category, seriesId, categoryId,
                responsePreparer);
    }
}
