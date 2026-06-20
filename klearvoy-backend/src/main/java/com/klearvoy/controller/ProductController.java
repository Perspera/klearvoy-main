
package com.klearvoy.controller;

import com.klearvoy.dto.request.ProductCreateRequest;
import com.klearvoy.dto.request.ProductUpdateRequest;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.ProductResponse;
import com.klearvoy.service.ProductService;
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
    
    @GetMapping
    public ResponseEntity<ApiResponse<Page<ProductResponse>>> getAllProducts(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(defaultValue = "createdAt") String sortBy,
            @RequestParam(defaultValue = "desc") String sortDir,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String category) {

        Sort sort = sortDir.equalsIgnoreCase("asc")
                ? Sort.by(sortBy).ascending()
                : Sort.by(sortBy).descending();
        Pageable pageable = PageRequest.of(page, size, sort);

        Page<ProductResponse> response;
        if (search != null && !search.isEmpty()) {
            response = productService.searchProducts(search, pageable);
        } else if (category != null && !category.isEmpty() && !category.equals("all")) {
            response = productService.getProductsByMaterial(category, pageable);
        } else {
            response = productService.getAllProducts(pageable);
        }
        return ResponseEntity.ok(ApiResponse.success("查询成功", response));
    }
    
    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<ProductResponse>> getProductById(@PathVariable Long id) {
        ProductResponse response = productService.getProductById(id);
        return ResponseEntity.ok(ApiResponse.success("查询成功", response));
    }

    @PostMapping("/{id}/copy")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<ProductResponse>> copyProduct(@PathVariable Long id) {
        ProductResponse response = productService.copyProduct(id);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success("复制成功", response));
    }
    
    @GetMapping("/code/{companyCode}")
    public ResponseEntity<ApiResponse<ProductResponse>> getProductByCompanyCode(@PathVariable String companyCode) {
        ProductResponse response = productService.getProductByCompanyCode(companyCode);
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
    
    @GetMapping("/search")
    public ResponseEntity<ApiResponse<Page<ProductResponse>>> searchProducts(
            @RequestParam String keyword,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size) {
        
        Pageable pageable = PageRequest.of(page, size, Sort.by("createdAt").descending());
        Page<ProductResponse> response = productService.searchProducts(keyword, pageable);
        return ResponseEntity.ok(ApiResponse.success("查询成功", response));
    }
    
    @GetMapping("/material/{material}")
    public ResponseEntity<ApiResponse<Page<ProductResponse>>> getProductsByMaterial(
            @PathVariable String material,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size) {
        
        Pageable pageable = PageRequest.of(page, size, Sort.by("createdAt").descending());
        Page<ProductResponse> response = productService.getProductsByMaterial(material, pageable);
        return ResponseEntity.ok(ApiResponse.success("查询成功", response));
    }
    
    @GetMapping("/status/{status}")
    public ResponseEntity<ApiResponse<Page<ProductResponse>>> getProductsByStatus(
            @PathVariable String status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size) {
        
        Pageable pageable = PageRequest.of(page, size, Sort.by("createdAt").descending());
        Page<ProductResponse> response = productService.getProductsByStatus(status, pageable);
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
    public void exportProducts(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String category,
            HttpServletResponse response) throws IOException {

        response.setContentType("text/csv; charset=UTF-8");
        response.setHeader(HttpHeaders.CONTENT_DISPOSITION,
                "attachment; filename=products.csv");
        // BOM for Excel to correctly recognize UTF-8
        response.getOutputStream().write(0xEF);
        response.getOutputStream().write(0xBB);
        response.getOutputStream().write(0xBF);

        productService.exportProductsCsv(response.getOutputStream(), search, category);
    }
}
