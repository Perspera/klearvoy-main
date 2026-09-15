
package com.klearvoy.controller;

import com.klearvoy.common.QueryGuard;
import com.klearvoy.dto.request.ProductCreateRequest;
import com.klearvoy.dto.request.ProductUpdateRequest;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.ProductResponse;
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

        Page<ProductResponse> response = queryProducts(page, size, sortBy, sortDir, search, category, seriesId);
        stripInternal(response);
        return ResponseEntity.ok(ApiResponse.success("查询成功", response));
    }

    /** 公开：产品详情（对外隐藏内部字段）。 */
    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<ProductResponse>> getProductById(@PathVariable Long id) {
        ProductResponse response = productService.getProductById(id);
        stripInternal(response);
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
        stripInternal(response);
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

        Pageable pageable = PageRequest.of(page, size, Sort.by("createdAt").descending());
        Page<ProductResponse> response = productService.searchProducts(keyword, pageable);
        stripInternal(response);
        return ResponseEntity.ok(ApiResponse.success("查询成功", response));
    }

    /** 公开：按材质筛选（对外隐藏内部字段）。 */
    @GetMapping("/material/{material}")
    public ResponseEntity<ApiResponse<Page<ProductResponse>>> getProductsByMaterial(
            @PathVariable String material,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size) {

        Pageable pageable = PageRequest.of(page, size, Sort.by("createdAt").descending());
        Page<ProductResponse> response = productService.getProductsByMaterial(material, pageable);
        stripInternal(response);
        return ResponseEntity.ok(ApiResponse.success("查询成功", response));
    }

    /** 公开：按状态筛选（对外隐藏内部字段）。 */
    @GetMapping("/status/{status}")
    public ResponseEntity<ApiResponse<Page<ProductResponse>>> getProductsByStatus(
            @PathVariable String status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size) {

        Pageable pageable = PageRequest.of(page, size, Sort.by("createdAt").descending());
        Page<ProductResponse> response = productService.getProductsByStatus(status, pageable);
        stripInternal(response);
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

        Page<ProductResponse> response = queryProducts(page, size, sortBy, sortDir, search, category, seriesId);
        return ResponseEntity.ok(ApiResponse.success("查询成功", response));
    }

    /** 管理端：产品详情（含 status/creator/remark）。 */
    @GetMapping("/admin/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<ProductResponse>> getProductAdminById(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.success("查询成功", productService.getProductById(id)));
    }

    // ==================== Helpers ====================

    /** OP-44：sortBy 白名单——此前 Sort.by(sortBy) 直接透传，非法字段抛 PropertyReferenceException 落 500，且可按 password/remark 等内部字段名探测排序。非法值回退 createdAt。 */
    private static final Set<String> SORTABLE_FIELDS =
            Set.of("createdAt", "updatedAt", "nameCn", "nameEn", "companyCode");

    private Page<ProductResponse> queryProducts(int page, int size, String sortBy, String sortDir,
                                                String search, String category, Long seriesId) {
        String sortField = SORTABLE_FIELDS.contains(sortBy) ? sortBy : "createdAt";
        Sort sort = sortDir.equalsIgnoreCase("asc")
                ? Sort.by(sortField).ascending()
                : Sort.by(sortField).descending();
        Pageable pageable = PageRequest.of(QueryGuard.page(page), QueryGuard.size(size), sort);

        if (search != null && !search.isEmpty()) {
            return productService.searchProducts(search, pageable);
        }
        if (category != null && !category.isEmpty() && !category.equals("all")) {
            return productService.getProductsByMaterial(category, pageable);
        }
        // OP-71：详情页"相关产品"走 seriesId 分页查询，不再拉全量 500 条后内存过滤。
        if (seriesId != null) {
            return productService.getProductsBySeriesId(seriesId, pageable);
        }
        return productService.getAllProducts(pageable);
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
}
