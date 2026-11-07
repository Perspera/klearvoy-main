package com.klearvoy.controller;

import com.klearvoy.common.ProductSearchScope;
import com.klearvoy.common.QueryGuard;
import com.klearvoy.common.ReviewStatus;
import com.klearvoy.common.StableSort;
import com.klearvoy.dto.request.ProductCreateRequest;
import com.klearvoy.dto.request.ProductMultiFilterRequest;
import com.klearvoy.dto.request.ProductUpdateRequest;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.BatchDeleteResponse;
import com.klearvoy.dto.response.DictTranslationResponse;
import com.klearvoy.dto.response.ProductCategoryResponse;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.dto.response.ProductCategoryTranslationResponse;
import com.klearvoy.dto.response.ProductFinishResponse;
import com.klearvoy.dto.response.ProductMaterialResponse;
import com.klearvoy.dto.response.ProductResponse;
import com.klearvoy.dto.response.ProductStyleResponse;
import com.klearvoy.dto.response.ProductStyleTranslationResponse;
import com.klearvoy.dto.response.ProductTranslationResponse;
import com.klearvoy.dto.response.ProductVariantResponse;
import com.klearvoy.dto.response.SeriesTranslationResponse;
import com.klearvoy.dto.response.SurfaceFinishTranslationResponse;
import com.klearvoy.entity.User;
import com.klearvoy.security.QuotaService;
import com.klearvoy.service.ProductQueryService;
import com.klearvoy.service.ProductService;
import com.klearvoy.util.Csv;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;
import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 产品接口。公开只读端点对外隐藏内部字段（status/creator/remark/version、供应商型号
 * {@code shtModel}、变体的 {@code needsReview}/{@code version}、嵌套类目/风格的
 * {@code version}，以及材质/表面处理的导入原词 {@code sourceToken}，置 null 且 NON_NULL
 * 序列化 → 不出现在 JSON）；管理端使用 /api/products/admin/** 读取完整字段。
 * 字典接口本身的 version 不在这里处理。
 *
 * <p><b>T03 多维筛选</b>：{@code GET /api/products}（与 {@code /admin/list}）支持 类目 / 风格系列 /
 * 结构系列 / 材质 / 表面处理 / 安装方式 / 尺寸区间 七个维度组合筛选（AND）。多值参数
 * （{@code materialCodes} / {@code finishCodes} / {@code installCodes}）支持逗号分隔或重复参数
 * （Spring 的 {@code List<String>} 绑定两种都认）。旧的 {@code category}（= 材质 code 精确匹配）
 * 与 {@code seriesId} 保持向后兼容；一旦出现任一**新**维度，整组条件交给多维查询（EXISTS 子查询）。
 *
 * <p>关键字与每个多值参数有上限（{@link com.klearvoy.common.ProductQueryLimits}），超限 400。
 * 公开列表里，非空 {@code search} 和真正会进查询的多值 code 共用既有 IP 限流；只翻页，或只按
 * 类目 / 系列 / 尺寸浏览，不计数。
 */
@RestController
@RequestMapping("/api/products")
@RequiredArgsConstructor
public class ProductController {

    private final ProductService productService;
    /** 只读查询直连：写路径走 {@link ProductService}，读路径不再绕一层纯转发。 */
    private final ProductQueryService productQueryService;
    private final QuotaService quotaService;

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<ProductResponse>> createProduct(@Valid @RequestBody ProductCreateRequest request) {
        ProductResponse response = productService.createProduct(request);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("产品创建成功", response));
    }

    /** 公开：产品列表（对外隐藏内部字段 + 只回已校对译文）。 */
    @GetMapping
    public ResponseEntity<ApiResponse<Page<ProductResponse>>> getAllProducts(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(defaultValue = "createdAt") String sortBy,
            @RequestParam(defaultValue = "desc") String sortDir,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) Long categoryId,
            @RequestParam(required = false) Long styleId,
            @RequestParam(required = false) Long seriesId,
            @RequestParam(required = false) List<String> materialCodes,
            @RequestParam(required = false) List<String> finishCodes,
            @RequestParam(required = false) List<String> installCodes,
            @RequestParam(required = false) BigDecimal sizeMin,
            @RequestParam(required = false) BigDecimal sizeMax) {

        Page<ProductResponse> response = queryProducts(page, size, sortBy, sortDir, search, category,
                categoryId, styleId, seriesId, materialCodes, finishCodes, installCodes, sizeMin, sizeMax,
                null, ProductSearchScope.PUBLIC);
        hideInternalForPublic(response);
        return ResponseEntity.ok(ApiResponse.success("查询成功", response));
    }

    /**
     * 公开：产品详情。只回可公开列出的记录（未删且 status=正常），其余 404。
     * 命中之后仍 {@link #hideInternalForPublic}——那是字段口径，不是可见性本身。
     */
    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<ProductResponse>> getProductById(@PathVariable Long id) {
        ProductResponse response = productQueryService.getPublishedProductById(id);
        hideInternalForPublic(response);
        return ResponseEntity.ok(ApiResponse.success("查询成功", response));
    }

    @PostMapping("/{id}/copy")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<ProductResponse>> copyProduct(@PathVariable Long id) {
        ProductResponse response = productService.copyProduct(id);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("复制成功", response));
    }

    /** 公开：按公司编码查询。可见性与 {@link #getProductById} 相同，命中后同样隐藏内部字段。 */
    @GetMapping("/code/{companyCode}")
    public ResponseEntity<ApiResponse<ProductResponse>> getProductByCompanyCode(@PathVariable String companyCode) {
        ProductResponse response = productQueryService.getPublishedProductByCompanyCode(companyCode);
        hideInternalForPublic(response);
        return ResponseEntity.ok(ApiResponse.success("查询成功", response));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<ProductResponse>> updateProduct(
            @PathVariable Long id,
            @Valid @RequestBody ProductUpdateRequest request) {
        ProductResponse response = productService.updateProduct(id, request);
        return ResponseEntity.ok(ApiResponse.success("产品更新成功", response));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Void>> deleteProduct(@PathVariable Long id) {
        productService.deleteProduct(id);
        return ResponseEntity.ok(ApiResponse.success("产品删除成功", null));
    }

    /** 公开：关键字搜索（对外隐藏内部字段）。 */
    @GetMapping("/search")
    public ResponseEntity<ApiResponse<Page<ProductResponse>>> searchProducts(
            @RequestParam String keyword,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size) {

        Pageable pageable = PageRequest.of(QueryGuard.page(page), QueryGuard.size(size),
                stableSort("createdAt", "desc"));
        Page<ProductResponse> response = productQueryService.searchProducts(keyword, pageable, ProductSearchScope.PUBLIC);
        hideInternalForPublic(response);
        return ResponseEntity.ok(ApiResponse.success("查询成功", response));
    }

    /**
     * 公开：按材质筛选（对外隐藏内部字段）。
     *
     * <p>⚠️ 遗留端点（等价于 {@code ?category=<material>} 单维度分支）：它**必须**与
     * {@link #getAllProducts} 同口径传 {@link ProductSearchScope#PUBLIC}，否则这里就成了
     * 绕过发布态的旁路 —— 访客把材质填进 URL 就能列出已停用的产品。
     */
    @GetMapping("/material/{material}")
    public ResponseEntity<ApiResponse<Page<ProductResponse>>> getProductsByMaterial(
            @PathVariable String material,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size) {

        Pageable pageable = PageRequest.of(QueryGuard.page(page), QueryGuard.size(size),
                stableSort("createdAt", "desc"));
        Page<ProductResponse> response = productQueryService.getProductsByMaterial(material, pageable,
                ProductSearchScope.PUBLIC);
        hideInternalForPublic(response);
        return ResponseEntity.ok(ApiResponse.success("查询成功", response));
    }

    /**
     * 管理端查重：该编码是否已被<b>任一未删除</b>产品占用（含停产 / 测试中）。
     *
     * <p>只给后台创建/编辑表单做失焦提示。不是公开存在性查询——停产 / 测试中的编码
     * 对访客不可见，这里若匿名可达，true/false 就是一条绕过发布态的探针。
     * 服务端创建仍会再查一次 {@code existsByCompanyCode}，本端点不是唯一闸门。
     */
    @GetMapping("/check-code/{companyCode}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Boolean>> checkCompanyCodeExists(@PathVariable String companyCode) {
        boolean exists = productQueryService.checkCompanyCodeExists(companyCode);
        return ResponseEntity.ok(ApiResponse.success("查询成功", exists));
    }

    @DeleteMapping("/batch")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<BatchDeleteResponse>> batchDeleteProducts(
            @RequestBody Map<String, List<Long>> body) {
        List<Long> ids = body.get("ids");
        BatchDeleteResponse result = productService.batchDeleteProducts(ids);
        return ResponseEntity.ok(ApiResponse.success("批量删除成功", result));
    }

    @GetMapping("/export")
    @PreAuthorize("hasRole('ADMIN')")
    public void exportProducts(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) Long seriesId,
            @RequestParam(required = false) Long categoryId,
            HttpServletResponse response,
            Authentication authentication) throws IOException {

        // R-05 配额。**必须放在任何 response 写入之前**：本方法直接操作 HttpServletResponse，
        // setContentType / 写 BOM 之后响应即已提交，此时再抛异常只会得到
        // "Cannot call sendError() after the response has been committed"——429 根本发不出去，
        // 客户端收到的是一个被截断的 CSV。放在第一行是唯一正确的位置。
        quotaService.checkExportQuota(currentUserId(authentication));

        // 响应头与 BOM 由服务层在**首块查询成功之后**回调写入：查库失败时响应尚未提交，
        // 异常仍能转成 4xx/5xx（否则客户端只会拿到一份截断 CSV）。
        productService.exportProductsCsv(response.getOutputStream(), search, category,
                seriesId, categoryId, out -> {
            response.setContentType("text/csv; charset=UTF-8");
            response.setHeader(HttpHeaders.CONTENT_DISPOSITION,
                    "attachment; filename=products.csv");
            // OP-46：BOM 收敛到 Csv.writeUtf8Bom（原两处各手写三个字节）
            Csv.writeUtf8Bom(out);
        });
    }

    // ==================== 管理端读取（返回完整内部字段） ====================

    /** 管理端：产品分页列表（含 status/creator/remark，含 draft 译文）。 */
    @GetMapping("/admin/list")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Page<ProductResponse>>> listAllAdmin(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "createdAt") String sortBy,
            @RequestParam(defaultValue = "desc") String sortDir,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) Long categoryId,
            @RequestParam(required = false) Long styleId,
            @RequestParam(required = false) Long seriesId,
            @RequestParam(required = false) List<String> materialCodes,
            @RequestParam(required = false) List<String> finishCodes,
            @RequestParam(required = false) List<String> installCodes,
            @RequestParam(required = false) BigDecimal sizeMin,
            @RequestParam(required = false) BigDecimal sizeMax,
            @RequestParam(required = false) String status) {

        Page<ProductResponse> response = queryProducts(page, size, sortBy, sortDir, search, category,
                categoryId, styleId, seriesId, materialCodes, finishCodes, installCodes, sizeMin, sizeMax,
                status, ProductSearchScope.ADMIN);
        return ResponseEntity.ok(ApiResponse.success("查询成功", response));
    }

    /** 管理端：产品详情（含 status/creator/remark）。已软删除的记录同样可读，供回收站确认。 */
    @GetMapping("/admin/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<ProductResponse>> getProductAdminById(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.success("查询成功", productQueryService.getProductForAdmin(id)));
    }

    /**
     * 管理端：**回收站**列表（V22）。只看已软删除的记录，按删除时间倒序。
     *
     * <p>与 {@code /admin/list} 分开是刻意的：主列表排除已删记录（运营不会被"看不见的行"干扰），
     * 回收站是唯一能看到它们的地方。合在一起会让运营误对已删产品做编辑。
     */
    @GetMapping("/admin/deleted")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Page<ProductResponse>>> listDeletedAdmin(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        Pageable pageable = PageRequest.of(QueryGuard.page(page), QueryGuard.size(size),
                StableSort.descending("deletedAt"));
        return ResponseEntity.ok(ApiResponse.success("查询成功",
                productQueryService.getDeletedProducts(pageable)));
    }

    /** 管理端：从回收站恢复（V22）。 */
    @PostMapping("/admin/{id}/restore")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Void>> restoreProduct(@PathVariable Long id) {
        productService.restoreProduct(id);
        return ResponseEntity.ok(ApiResponse.success("产品已恢复", null));
    }

    /**
     * 管理端：**彻底清除**（V22）。唯一会真正删数据 + 删 OSS 对象的入口。
     *
     * <p>要求 {@code ?confirm=true} 是刻意的二次确认：这个动作不可撤销，
     * 一次误点就是整条产品线（含 9 种语言译文、规格、图片对象）永久消失。
     */
    @DeleteMapping("/admin/{id}/purge")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Void>> purgeProduct(
            @PathVariable Long id,
            @RequestParam(defaultValue = "false") boolean confirm) {
        if (!confirm) {
            throw new BusinessException("彻底清除不可撤销，请传 confirm=true 确认");
        }
        productService.purgeProduct(id);
        return ResponseEntity.ok(ApiResponse.success("产品已彻底清除", null));
    }

    // ==================== Helpers ====================

    /**
     * sortBy 白名单——此前 Sort.by(sortBy) 直接透传，非法字段抛 PropertyReferenceException 落 500，
     * 且可按 password/remark 等内部字段名探测排序。非法值回退 createdAt。
     */
    private static final Set<String> SORTABLE_FIELDS =
            Set.of("createdAt", "updatedAt", "companyCode");

    /**
     * 构造**稳定**的排序：白名单字段（非法值回退 {@code createdAt}）+ **唯一兜底键 {@code id}**。
     * 兜底键追加规则收敛在 {@link StableSort}（全仓唯一实现点）。
     */
    private static Sort stableSort(String sortBy, String sortDir) {
        String sortField = SORTABLE_FIELDS.contains(sortBy) ? sortBy : "createdAt";
        boolean ascending = "asc".equalsIgnoreCase(sortDir);
        return StableSort.by(sortField, ascending ? Sort.Direction.ASC : Sort.Direction.DESC);
    }

    /**
     * 公开列表与管理端列表**共用的查询编排**：排序白名单 + 分页收敛 + 按参数分流。
     *
     * <p><b>分流规则</b>：
     * <ol>
     *   <li>出现任一**新**维度（{@code categoryId}/{@code styleId}/多值 code/尺寸区间）→ 走多维查询
     *       （{@code ProductService#searchProducts(ProductMultiFilterRequest, ...)}），七个维度 AND 生效。
     *       此路径下旧的 {@code category}（材质 code 精确匹配）不参与——新维度以 M2M 语义为准。</li>
     *   <li>否则保持既有行为：{@code search}/{@code category}/{@code seriesId} 两个及以上 → 组合查询
     *       （{@code searchByFilters}）；单维度 → 各自专用查询；全空 → 全量。</li>
     * </ol>
     *
     * <p><b>scope 由调用方按端点公开性决定</b>：公开端点 {@link #getAllProducts} 传
     * {@link ProductSearchScope#PUBLIC}，管理端 {@link #listAllAdmin} 传
     * {@link ProductSearchScope#ADMIN}。它影响**两件事**——① 关键字/组合/多维搜索查不查 draft
     * 译文；② 记录级可见范围（PUBLIC 只含 {@code status = '正常'}，ADMIN 全量，含停用/测试中）。
     *
     * <p>⚠️ 因此 {@code scope} 必须传给**每一条**分支：三个 {@code searchProducts} 重载与
     * {@code getProductsByMaterial} / {@code getProductsBySeriesId} / {@code getAllProducts}
     * 全部要带 scope。漏传任何一个都会让那条分支变成绕过发布态的旁路（或让运营看不见停用品）。
     */
    private Page<ProductResponse> queryProducts(int page, int size, String sortBy, String sortDir,
                                                String search, String category, Long categoryId, Long styleId,
                                                Long seriesId, List<String> materialCodes, List<String> finishCodes,
                                                List<String> installCodes, BigDecimal sizeMin, BigDecimal sizeMax,
                                                String status, ProductSearchScope scope) {
        // 排序内联成 stableSort(...)：口径守卫（PaginationSortConventionTest）按字面扫描
        // PageRequest.of 的第三个实参，先赋给局部变量会让"这个分页排序到底稳不稳"需要数据流分析才看得出。
        Pageable pageable = PageRequest.of(QueryGuard.page(page), QueryGuard.size(size),
                stableSort(sortBy, sortDir));

        // 新维度优先：只要出现一个，就走多维查询（EXISTS 子查询，分页留在 DB）。
        if (hasNewDimensions(categoryId, styleId, materialCodes, finishCodes, installCodes, sizeMin, sizeMax, status)) {
            ProductMultiFilterRequest filter = new ProductMultiFilterRequest();
            filter.setSearch(search);
            filter.setCategoryId(categoryId);
            filter.setStyleId(styleId);
            filter.setSeriesId(seriesId);
            filter.setMaterialCodes(materialCodes);
            filter.setFinishCodes(finishCodes);
            filter.setInstallCodes(installCodes);
            filter.setSizeMin(sizeMin);
            filter.setSizeMax(sizeMax);
            filter.setStatus(status);
            return productQueryService.searchProducts(filter, pageable, scope);
        }

        boolean hasSearch = search != null && !search.isEmpty();
        boolean hasCategory = category != null && !category.isEmpty() && !category.equals("all");
        boolean hasSeries = seriesId != null;
        int dimensions = (hasSearch ? 1 : 0) + (hasCategory ? 1 : 0) + (hasSeries ? 1 : 0);

        // 组合（两个及以上维度）必须走同一条查询：三者 AND 生效，谁也盖不掉谁。
        if (dimensions >= 2) {
            return productQueryService.searchProducts(search, category, seriesId, pageable, scope);
        }
        if (hasSearch) {
            return productQueryService.searchProducts(search, pageable, scope);
        }
        if (hasCategory) {
            return productQueryService.getProductsByMaterial(category, pageable, scope);
        }
        // OP-71：详情页"相关产品"走 seriesId 分页查询，不再拉全量 500 条后内存过滤。
        if (hasSeries) {
            return productQueryService.getProductsBySeriesId(seriesId, pageable, scope);
        }
        return productQueryService.getAllProducts(pageable, scope);
    }

    /** 是否出现任一"新"维度（非空即算；多值参数只要有一个非空白元素即算）。 */
    private static boolean hasNewDimensions(Long categoryId, Long styleId, List<String> materialCodes,
                                            List<String> finishCodes, List<String> installCodes,
                                            BigDecimal sizeMin, BigDecimal sizeMax, String status) {
        return categoryId != null || styleId != null
                || hasValues(materialCodes) || hasValues(finishCodes) || hasValues(installCodes)
                || sizeMin != null || sizeMax != null
                || (status != null && !status.isBlank() && !"all".equals(status));
    }

    private static boolean hasValues(List<String> values) {
        return values != null && values.stream().anyMatch(v -> v != null && !v.isBlank());
    }

    /**
     * 公开读接口统一收口：隐藏内部字段（status/creator/remark/version、供应商型号
     * {@code shtModel}、变体 {@code needsReview}/{@code version}、嵌套类目/风格的
     * {@code version}、材质/表面处理的 {@code sourceToken}）+ 只保留已校对译文。
     * 管理端不调用本方法——内部字段与草稿翻译都要可见可编辑。
     */
    private void hideInternalForPublic(Page<ProductResponse> page) {
        page.getContent().forEach(this::hideInternalForPublic);
    }

    private void hideInternalForPublic(ProductResponse response) {
        stripInternal(response);
        stripUnreviewedTranslations(response);
        // 反规范化的系列译文同样要过 reviewed 过滤：它是 draft 机翻时，公开读不得泄漏，
        // 否则"未校对内容不上前台"这条不变量会从 seriesTranslations 这条侧路被绕过。
        stripUnreviewedSeriesTranslations(response);
        // 类目 / 风格系列 / 材质 / 表面处理的内嵌译文同样过 reviewed 过滤（同一口径）。
        stripUnreviewedCategory(response);
        stripUnreviewedStyle(response);
        stripUnreviewedMaterials(response);
        stripUnreviewedFinishes(response);
    }

    /** 公开读接口：隐藏内部字段（置 null，配合 NON_NULL 序列化后不出现在 JSON）。 */
    private void stripInternal(Page<ProductResponse> page) {
        page.getContent().forEach(this::stripInternal);
    }

    private void stripInternal(ProductResponse response) {
        response.setStatus(null);
        response.setCreator(null);
        response.setRemark(null);
        response.setVersion(null);
        // 供应商型号是内部对账字段，公开读与 status 同一口径抹掉。
        response.setShtModel(null);
        stripVariantInternals(response);
        stripNestedTaxonomyVersions(response);
        stripRelationSourceTokens(response);
    }

    /**
     * 材质 / 表面处理上的导入原词只给管理端复核。
     * 公开读置 null，配合字段级 NON_NULL 后键不出现。
     */
    private void stripRelationSourceTokens(ProductResponse response) {
        if (response.getMaterials() != null) {
            for (ProductMaterialResponse material : response.getMaterials()) {
                if (material != null) {
                    material.setSourceToken(null);
                }
            }
        }
        if (response.getFinishes() != null) {
            for (ProductFinishResponse finish : response.getFinishes()) {
                if (finish != null) {
                    finish.setSourceToken(null);
                }
            }
        }
    }

    /**
     * 嵌在产品里的类目 / 风格乐观锁只给管理端。
     * 公开读置 null，配合字段级 NON_NULL 后键不出现。字典列表本身不走这里。
     */
    private void stripNestedTaxonomyVersions(ProductResponse response) {
        if (response.getCategory() != null) {
            response.getCategory().setVersion(null);
        }
        if (response.getStyle() != null) {
            response.getStyle().setVersion(null);
        }
    }

    /** 变体上的复核标记和乐观锁版本只给管理端；公开读置 null 后不出现在 JSON。 */
    private void stripVariantInternals(ProductResponse response) {
        if (response.getVariants() == null) {
            return;
        }
        for (ProductVariantResponse variant : response.getVariants()) {
            if (variant == null) {
                continue;
            }
            variant.setNeedsReview(null);
            variant.setVersion(null);
        }
    }

    /**
     * 公开读接口：只保留 {@code review_status='reviewed'} 的翻译行。
     *
     * <p>机翻产出的 {@code draft} 行对前台视为"不存在"——过滤掉后前端走回退链
     * （目标语言 → en → zh），而不是把未校对的机翻直接展示给访客。
     * 管理端不调用本方法：草稿行仍要能被看到、被编辑、被标记为已校对。
     */
    private void stripUnreviewedTranslations(Page<ProductResponse> page) {
        page.getContent().forEach(this::stripUnreviewedTranslations);
    }

    private void stripUnreviewedTranslations(ProductResponse response) {
        Map<String, ProductTranslationResponse> translations = response.getTranslations();
        if (translations == null || translations.isEmpty()) {
            return;
        }
        Map<String, ProductTranslationResponse> reviewed = new LinkedHashMap<>();
        for (Map.Entry<String, ProductTranslationResponse> entry : translations.entrySet()) {
            ProductTranslationResponse value = entry.getValue();
            if (value != null && ReviewStatus.REVIEWED.value().equals(value.getReviewStatus())) {
                reviewed.put(entry.getKey(), value);
            }
        }
        response.setTranslations(reviewed);
    }

    /**
     * 公开读接口：只保留反规范化系列译文里 {@code review_status='reviewed'} 的行。
     * 管理端不调用本方法（草稿要能编辑）。
     */
    private void stripUnreviewedSeriesTranslations(ProductResponse response) {
        Map<String, SeriesTranslationResponse> seriesTranslations = response.getSeriesTranslations();
        if (seriesTranslations == null || seriesTranslations.isEmpty()) {
            return;
        }
        Map<String, SeriesTranslationResponse> reviewed = new LinkedHashMap<>();
        for (Map.Entry<String, SeriesTranslationResponse> entry : seriesTranslations.entrySet()) {
            SeriesTranslationResponse value = entry.getValue();
            if (value != null && ReviewStatus.REVIEWED.value().equals(value.getReviewStatus())) {
                reviewed.put(entry.getKey(), value);
            }
        }
        response.setSeriesTranslations(reviewed);
    }

    private void stripUnreviewedCategory(ProductResponse response) {
        ProductCategoryResponse category = response.getCategory();
        if (category == null || category.getTranslations() == null) {
            return;
        }
        Map<String, ProductCategoryTranslationResponse> reviewed = new LinkedHashMap<>();
        for (Map.Entry<String, ProductCategoryTranslationResponse> entry : category.getTranslations().entrySet()) {
            ProductCategoryTranslationResponse value = entry.getValue();
            if (value != null && ReviewStatus.REVIEWED.value().equals(value.getReviewStatus())) {
                reviewed.put(entry.getKey(), value);
            }
        }
        category.setTranslations(reviewed);
    }

    private void stripUnreviewedStyle(ProductResponse response) {
        ProductStyleResponse style = response.getStyle();
        if (style == null || style.getTranslations() == null) {
            return;
        }
        Map<String, ProductStyleTranslationResponse> reviewed = new LinkedHashMap<>();
        for (Map.Entry<String, ProductStyleTranslationResponse> entry : style.getTranslations().entrySet()) {
            ProductStyleTranslationResponse value = entry.getValue();
            if (value != null && ReviewStatus.REVIEWED.value().equals(value.getReviewStatus())) {
                reviewed.put(entry.getKey(), value);
            }
        }
        style.setTranslations(reviewed);
    }

    private void stripUnreviewedMaterials(ProductResponse response) {
        List<ProductMaterialResponse> materials = response.getMaterials();
        if (materials == null || materials.isEmpty()) {
            return;
        }
        for (ProductMaterialResponse material : materials) {
            material.setTranslations(stripUnreviewedDict(material.getTranslations()));
        }
    }

    private void stripUnreviewedFinishes(ProductResponse response) {
        List<ProductFinishResponse> finishes = response.getFinishes();
        if (finishes == null || finishes.isEmpty()) {
            return;
        }
        for (ProductFinishResponse finish : finishes) {
            finish.setTranslations(stripUnreviewedFinishTranslations(finish.getTranslations()));
        }
    }

    private Map<String, DictTranslationResponse> stripUnreviewedDict(Map<String, DictTranslationResponse> translations) {
        if (translations == null || translations.isEmpty()) {
            return translations;
        }
        Map<String, DictTranslationResponse> reviewed = new LinkedHashMap<>();
        for (Map.Entry<String, DictTranslationResponse> entry : translations.entrySet()) {
            DictTranslationResponse value = entry.getValue();
            if (value != null && ReviewStatus.REVIEWED.value().equals(value.getReviewStatus())) {
                reviewed.put(entry.getKey(), value);
            }
        }
        return reviewed;
    }

    private Map<String, SurfaceFinishTranslationResponse> stripUnreviewedFinishTranslations(
            Map<String, SurfaceFinishTranslationResponse> translations) {
        if (translations == null || translations.isEmpty()) {
            return translations;
        }
        Map<String, SurfaceFinishTranslationResponse> reviewed = new LinkedHashMap<>();
        for (Map.Entry<String, SurfaceFinishTranslationResponse> entry : translations.entrySet()) {
            SurfaceFinishTranslationResponse value = entry.getValue();
            if (value != null && ReviewStatus.REVIEWED.value().equals(value.getReviewStatus())) {
                reviewed.put(entry.getKey(), value);
            }
        }
        return reviewed;
    }

    /**
     * 当前调用者 id，取不到返回 {@code null}。
     *
     * <p>只认 {@link Authentication} 的 {@code User} 主体；{@code @WithMockUser} 给的是字符串
     * principal，直接强转会 {@code ClassCastException}，故用 {@code instanceof} 模式匹配。
     * 取不到时配额层会放行（配额是成本控制，不是授权——授权已由 {@code @PreAuthorize} 判过）。
     */
    private static Long currentUserId(Authentication authentication) {
        return authentication != null && authentication.getPrincipal() instanceof User user
                ? user.getId()
                : null;
    }
}
