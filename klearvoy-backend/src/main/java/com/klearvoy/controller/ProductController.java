
package com.klearvoy.controller;

import com.klearvoy.common.ProductSearchScope;
import com.klearvoy.common.QueryGuard;
import com.klearvoy.common.ReviewStatus;
import com.klearvoy.common.StableSort;
import com.klearvoy.dto.request.ProductCreateRequest;
import com.klearvoy.dto.request.ProductUpdateRequest;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.ProductResponse;
import com.klearvoy.dto.response.ProductTranslationResponse;
import com.klearvoy.dto.response.SeriesTranslationResponse;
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
import org.springframework.web.bind.annotation.*;

import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 产品接口。公开只读端点对外隐藏内部字段（status/creator/remark，置 null 且
 * NON_NULL 序列化 → 不出现在 JSON）；管理端使用 /api/products/admin/** 读取完整字段。
 */
@RestController
@RequestMapping("/api/products")
@RequiredArgsConstructor
public class ProductController {

    private final ProductService productService;

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<ProductResponse>> createProduct(@Valid @RequestBody ProductCreateRequest request) {
        ProductResponse response = productService.createProduct(request);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("产品创建成功", response));
    }

    /** 公开：产品列表（对外隐藏内部字段）。 */
    @GetMapping
    public ResponseEntity<ApiResponse<Page<ProductResponse>>> getAllProducts(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(defaultValue = "createdAt") String sortBy,
            @RequestParam(defaultValue = "desc") String sortDir,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) Long seriesId) {

        Page<ProductResponse> response = queryProducts(page, size, sortBy, sortDir, search, category, seriesId,
                ProductSearchScope.PUBLIC);
        hideInternalForPublic(response);
        return ResponseEntity.ok(ApiResponse.success("查询成功", response));
    }

    /** 公开：产品详情（对外隐藏内部字段）。 */
    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<ProductResponse>> getProductById(@PathVariable Long id) {
        ProductResponse response = productService.getProductById(id);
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

    /** 公开：按公司编码查询（对外隐藏内部字段）。 */
    @GetMapping("/code/{companyCode}")
    public ResponseEntity<ApiResponse<ProductResponse>> getProductByCompanyCode(@PathVariable String companyCode) {
        ProductResponse response = productService.getProductByCompanyCode(companyCode);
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

        Pageable pageable = PageRequest.of(page, size, stableSort("createdAt", "desc"));
        Page<ProductResponse> response = productService.searchProducts(keyword, pageable, ProductSearchScope.PUBLIC);
        hideInternalForPublic(response);
        return ResponseEntity.ok(ApiResponse.success("查询成功", response));
    }

    /** 公开：按材质筛选（对外隐藏内部字段）。 */
    @GetMapping("/material/{material}")
    public ResponseEntity<ApiResponse<Page<ProductResponse>>> getProductsByMaterial(
            @PathVariable String material,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size) {

        Pageable pageable = PageRequest.of(page, size, stableSort("createdAt", "desc"));
        Page<ProductResponse> response = productService.getProductsByMaterial(material, pageable);
        hideInternalForPublic(response);
        return ResponseEntity.ok(ApiResponse.success("查询成功", response));
    }

    /** 公开：按状态筛选（对外隐藏内部字段）。 */
    @GetMapping("/status/{status}")
    public ResponseEntity<ApiResponse<Page<ProductResponse>>> getProductsByStatus(
            @PathVariable String status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size) {

        Pageable pageable = PageRequest.of(page, size, stableSort("createdAt", "desc"));
        Page<ProductResponse> response = productService.getProductsByStatus(status, pageable);
        hideInternalForPublic(response);
        return ResponseEntity.ok(ApiResponse.success("查询成功", response));
    }

    @GetMapping("/check-code/{companyCode}")
    public ResponseEntity<ApiResponse<Boolean>> checkCompanyCodeExists(@PathVariable String companyCode) {
        boolean exists = productService.checkCompanyCodeExists(companyCode);
        return ResponseEntity.ok(ApiResponse.success("查询成功", exists));
    }

    @DeleteMapping("/batch")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Void>> batchDeleteProducts(@RequestBody Map<String, List<Long>> body) {
        List<Long> ids = body.get("ids");
        productService.batchDeleteProducts(ids);
        return ResponseEntity.ok(ApiResponse.success("批量删除成功", null));
    }

    @GetMapping("/export")
    @PreAuthorize("hasRole('ADMIN')")
    public void exportProducts(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String category,
            HttpServletResponse response) throws IOException {

        response.setContentType("text/csv; charset=UTF-8");
        response.setHeader(HttpHeaders.CONTENT_DISPOSITION,
                "attachment; filename=products.csv");
        // OP-46：BOM 收敛到 Csv.writeUtf8Bom（原两处各手写三个字节）
        Csv.writeUtf8Bom(response.getOutputStream());

        productService.exportProductsCsv(response.getOutputStream(), search, category);
    }

    // ==================== 管理端读取（返回完整内部字段） ====================

    /** 管理端：产品分页列表（含 status/creator/remark）。 */
    @GetMapping("/admin/list")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Page<ProductResponse>>> listAllAdmin(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(defaultValue = "createdAt") String sortBy,
            @RequestParam(defaultValue = "desc") String sortDir,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) Long seriesId) {

        Page<ProductResponse> response = queryProducts(page, size, sortBy, sortDir, search, category, seriesId,
                ProductSearchScope.ADMIN);
        return ResponseEntity.ok(ApiResponse.success("查询成功", response));
    }

    /** 管理端：产品详情（含 status/creator/remark）。 */
    @GetMapping("/admin/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<ProductResponse>> getProductAdminById(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.success("查询成功", productService.getProductById(id)));
    }

    // ==================== Helpers ====================

    /**
     * OP-44：sortBy 白名单——此前 Sort.by(sortBy) 直接透传，非法字段抛 PropertyReferenceException 落 500，
     * 且可按 password/remark 等内部字段名探测排序。非法值回退 createdAt。
     *
     * <p>多语言改造后 {@code nameCn}/{@code nameEn} 不再是 {@code products} 的列（已迁到
     * {@code product_translations}），保留在排序白名单里会指向不存在的属性 → 排序落 500，故移除。
     */
    private static final Set<String> SORTABLE_FIELDS =
            Set.of("createdAt", "updatedAt", "companyCode");

    /**
     * 构造**稳定**的排序：白名单字段（非法值回退 {@code createdAt}）+ **唯一兜底键 {@code id}**。
     *
     * <p><b>缺陷溯源（本批引入的分页回归）</b>：此前排序只按单个业务键（如 {@code createdAt}）。
     * 真实库中 {@code createdAt} 大量并列（实测 15 条公开产品里有 10 条 {@code createdAt} 完全相同），
     * 而**并列部分的相对顺序由数据库执行计划决定**——同一份数据，{@code size=500} 时并列顺序是
     * {@code 7,8,15,9,16,10,…}，{@code size=12} 时却变成 {@code 7,8,9,10,…14,15}。两者不一致 →
     * **页边界漂移** → 同一条产品被两页都返回（重复）、另一条一页都不返回（漏行）。
     *
     * <p><b>为什么加 {@code id} 就够</b>：{@code id} 是主键，**唯一且单调**。把它作为**最后**一个
     * 排序键，等于给每条并列记录一个确定的全序位置 → 任意分页大小下"第 k 条"都唯一确定 →
     * 页边界稳定、翻页不重不漏。方向与主键一致（{@code asc} 配 {@code id asc}、{@code desc} 配
     * {@code id desc}），使"最新在前"这类语义在并列内部也保持 id 的单调性。
     *
     * <p><b>本方法只负责"产品字段白名单"</b>：公开列表（{@link #getAllProducts}）、管理端列表
     * （{@link #listAllAdmin}）与三个遗留公开端点（search / material / status）都只调用本方法，
     * 于是产品接口这一面没有旁路。
     *
     * <p><b>兜底键的追加规则不在本类</b>：已收敛到 {@link StableSort}——它是**全仓**唯一实现点，
     * 管理端其余列表（用户 / 案例 / 联系表单 / 文件 / 新闻 / 操作日志）共用同一处规则。
     * 产品这里只是在它之上多一层字段白名单（{@link #SORTABLE_FIELDS}），
     * 白名单过滤后仍交给 {@code StableSort} 决定"主键在前、id 在后"的形状。
     */
    private static Sort stableSort(String sortBy, String sortDir) {
        String sortField = SORTABLE_FIELDS.contains(sortBy) ? sortBy : "createdAt";
        boolean ascending = "asc".equalsIgnoreCase(sortDir);
        return StableSort.by(sortField, ascending ? Sort.Direction.ASC : Sort.Direction.DESC);
    }

    /**
     * 公开列表与管理端列表**共用的查询编排**：排序白名单 + 分页收敛 + 按参数分流。
     *
     * <p><b>分流规则（B5）</b>：{@code search} / {@code category} / {@code seriesId} 是三个
     * **可叠加**的维度（AND）。两个及以上同时出现时必须走同一条查询
     * （{@link ProductService#searchProducts(String, String, Long, Pageable, ProductSearchScope)}），
     * 否则后出现的维度会**静默盖掉**前一个——前端列表页的 series AND material 叠加筛选就是
     * 这么退化的。单维度仍走各自的专用查询（零行为变更），全空回全量。
     *
     * <p><b>scope 由调用方按端点公开性决定</b>：公开端点 {@link #getAllProducts} 传
     * {@link ProductSearchScope#PUBLIC}，管理端 {@link #listAllAdmin} 传
     * {@link ProductSearchScope#ADMIN}。它只影响"关键字搜索查不查 draft"。
     *
     * <p><b>最危险的错法</b>：公开端点误传 {@link ProductSearchScope#ADMIN} → draft 译文变成
     * 公开结果集的**存在性探针**（访客能用只存在于草稿里的词搜出产品）。正因如此本参数用枚举
     * 而非 boolean，让每个调用点都必须把 PUBLIC/ADMIN 显式写出来（见 {@code ProductSearchScope}）。
     */
    private Page<ProductResponse> queryProducts(int page, int size, String sortBy, String sortDir,
                                                String search, String category, Long seriesId,
                                                ProductSearchScope scope) {
        // 排序内联成 stableSort(...)：口径守卫（PaginationSortConventionTest）按字面扫描
        // PageRequest.of 的第三个实参，先赋给局部变量会让"这个分页排序到底稳不稳"需要数据流分析才看得出。
        Pageable pageable = PageRequest.of(QueryGuard.page(page), QueryGuard.size(size),
                stableSort(sortBy, sortDir));

        boolean hasSearch = search != null && !search.isEmpty();
        boolean hasCategory = category != null && !category.isEmpty() && !category.equals("all");
        boolean hasSeries = seriesId != null;
        int dimensions = (hasSearch ? 1 : 0) + (hasCategory ? 1 : 0) + (hasSeries ? 1 : 0);

        // 组合（两个及以上维度）必须走同一条查询：三者 AND 生效，谁也盖不掉谁。
        if (dimensions >= 2) {
            return productService.searchProducts(search, category, seriesId, pageable, scope);
        }
        if (hasSearch) {
            return productService.searchProducts(search, pageable, scope);
        }
        if (hasCategory) {
            return productService.getProductsByMaterial(category, pageable);
        }
        // OP-71：详情页"相关产品"走 seriesId 分页查询，不再拉全量 500 条后内存过滤。
        if (hasSeries) {
            return productService.getProductsBySeriesId(seriesId, pageable);
        }
        return productService.getAllProducts(pageable);
    }

    /**
     * 公开读接口统一收口：隐藏内部字段（status/creator/remark/version）+ 只保留已校对翻译。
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
     *
     * <p>与 {@link #stripUnreviewedTranslations(ProductResponse)} 同一口径，作用于
     * {@code ProductResponse.seriesTranslations}——V9 起系列名称同样有 draft/reviewed 之分，
     * 公开读不得把未校对的系列名展示给访客。管理端不调用本方法（草稿要能编辑）。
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
}
