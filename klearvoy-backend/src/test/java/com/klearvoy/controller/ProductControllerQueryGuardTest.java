package com.klearvoy.controller;

import com.klearvoy.common.ProductSearchScope;
import com.klearvoy.common.QueryGuard;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.ProductResponse;
import com.klearvoy.security.QuotaService;
import com.klearvoy.service.ProductQueryService;
import com.klearvoy.service.ProductService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 公开搜索与按材质查询必须与主列表同一口径收敛 page/size。
 *
 * <p>这两条路径自己构造 {@code PageRequest}，不经过 {@code queryProducts}。漏掉
 * {@code QueryGuard} 时，{@code size=1000000} 会一次拉全表，{@code page=-1} 会在
 * {@code PageRequest.of} 抛异常、对外落 500。
 */
@ExtendWith(MockitoExtension.class)
class ProductControllerQueryGuardTest {

    @Mock
    private ProductService productService;

    @Mock
    private ProductQueryService productQueryService;

    @Mock
    private QuotaService quotaService;

    @InjectMocks
    private ProductController controller;

    @Test
    @DisplayName("GET /api/products/search：size=1000000 落到 500，page=-1 落到 0")
    void searchProducts_clampsOversizedPageAndSize() {
        when(productQueryService.searchProducts(eq("kw"), any(Pageable.class), eq(ProductSearchScope.PUBLIC)))
                .thenAnswer(inv -> new PageImpl<>(List.of(), inv.getArgument(1), 0));

        ResponseEntity<ApiResponse<Page<ProductResponse>>> response =
                controller.searchProducts("kw", -1, 1_000_000);

        assertClamped(captureSearch());
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(0, response.getBody().getData().getNumber());
        assertEquals(500, response.getBody().getData().getSize());
    }

    @Test
    @DisplayName("GET /api/products（sitemap 产品列表）：size=1000000 落到 500，page=-1 落到 0")
    void getAllProducts_clampsOversizedPageAndSize() {
        when(productQueryService.getAllProducts(any(Pageable.class), eq(ProductSearchScope.PUBLIC)))
                .thenAnswer(inv -> new PageImpl<>(List.of(), inv.getArgument(0), 0));

        ResponseEntity<ApiResponse<Page<ProductResponse>>> response = controller.getAllProducts(
                -1, 1_000_000, "createdAt", "desc",
                null, null, null, null, null, null, null, null, null, null);

        ArgumentCaptor<Pageable> captor = ArgumentCaptor.forClass(Pageable.class);
        verify(productQueryService).getAllProducts(captor.capture(), eq(ProductSearchScope.PUBLIC));
        assertClamped(captor.getValue());
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(0, response.getBody().getData().getNumber());
        assertEquals(500, response.getBody().getData().getSize());
    }

    @Test
    @DisplayName("GET /api/products?seriesId=（系列页）：size=1000000 落到 500，page=-1 落到 0")
    void getProductsBySeries_clampsOversizedPageAndSize() {
        when(productQueryService.getProductsBySeriesId(eq(7L), any(Pageable.class), eq(ProductSearchScope.PUBLIC)))
                .thenAnswer(inv -> new PageImpl<>(List.of(), inv.getArgument(1), 0));

        ResponseEntity<ApiResponse<Page<ProductResponse>>> response = controller.getAllProducts(
                -1, 1_000_000, "createdAt", "desc",
                null, null, null, null, 7L, null, null, null, null, null);

        ArgumentCaptor<Pageable> captor = ArgumentCaptor.forClass(Pageable.class);
        verify(productQueryService).getProductsBySeriesId(eq(7L), captor.capture(), eq(ProductSearchScope.PUBLIC));
        assertClamped(captor.getValue());
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(0, response.getBody().getData().getNumber());
        assertEquals(500, response.getBody().getData().getSize());
    }

    @Test
    @DisplayName("GET /api/products?seriesId=：正常页码与页大小原样生效，总数不缩成当前页")
    void getProductsBySeries_keepsNormalPageAndSize() {
        when(productQueryService.getProductsBySeriesId(eq(7L), any(Pageable.class), eq(ProductSearchScope.PUBLIC)))
                .thenAnswer(inv -> new PageImpl<>(List.of(), inv.getArgument(1), 25));

        ResponseEntity<ApiResponse<Page<ProductResponse>>> response = controller.getAllProducts(
                1, 20, "createdAt", "desc",
                null, null, null, null, 7L, null, null, null, null, null);

        ArgumentCaptor<Pageable> captor = ArgumentCaptor.forClass(Pageable.class);
        verify(productQueryService).getProductsBySeriesId(eq(7L), captor.capture(), eq(ProductSearchScope.PUBLIC));
        assertEquals(1, captor.getValue().getPageNumber());
        assertEquals(20, captor.getValue().getPageSize());
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(1, response.getBody().getData().getNumber());
        assertEquals(20, response.getBody().getData().getSize());
        assertEquals(25, response.getBody().getData().getTotalElements());
    }

    @Test
    @DisplayName("GET /api/products?seriesId=：越界页不抛 500，页号原样回显，总数仍是全量")
    void getProductsBySeries_outOfRangePageStaysEmpty() {
        when(productQueryService.getProductsBySeriesId(eq(7L), any(Pageable.class), eq(ProductSearchScope.PUBLIC)))
                .thenAnswer(inv -> new PageImpl<>(List.of(), inv.getArgument(1), 7));

        ResponseEntity<ApiResponse<Page<ProductResponse>>> response = controller.getAllProducts(
                99, 20, "createdAt", "desc",
                null, null, null, null, 7L, null, null, null, null, null);

        ArgumentCaptor<Pageable> captor = ArgumentCaptor.forClass(Pageable.class);
        verify(productQueryService).getProductsBySeriesId(eq(7L), captor.capture(), eq(ProductSearchScope.PUBLIC));
        assertEquals(99, captor.getValue().getPageNumber(), "越界页号不按总页数夹紧，也不该让 PageRequest 抛异常");
        assertEquals(20, captor.getValue().getPageSize());
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(99, response.getBody().getData().getNumber());
        assertEquals(0, response.getBody().getData().getContent().size());
        assertEquals(7, response.getBody().getData().getTotalElements());
    }

    @Test
    @DisplayName("GET /api/products/search：page=Integer.MAX_VALUE 落到 MAX_PAGE，offset 不溢出")
    void searchProducts_clampsHugePage() {
        when(productQueryService.searchProducts(eq("kw"), any(Pageable.class), eq(ProductSearchScope.PUBLIC)))
                .thenAnswer(inv -> new PageImpl<>(List.of(), inv.getArgument(1), 0));

        ResponseEntity<ApiResponse<Page<ProductResponse>>> response =
                controller.searchProducts("kw", Integer.MAX_VALUE, Integer.MAX_VALUE);

        Pageable pageable = captureSearch();
        assertEquals(QueryGuard.MAX_PAGE, pageable.getPageNumber());
        assertEquals(QueryGuard.MAX_SIZE, pageable.getPageSize());
        assertEquals(QueryGuard.MAX_OFFSET, pageable.getOffset());
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(QueryGuard.MAX_PAGE, response.getBody().getData().getNumber());
        assertEquals(QueryGuard.MAX_SIZE, response.getBody().getData().getSize());
    }

    @Test
    @DisplayName("GET /api/products/material/{material}：size=1000000 落到 500，page=-1 落到 0")
    void getProductsByMaterial_clampsOversizedPageAndSize() {
        when(productQueryService.getProductsByMaterial(eq("steel"), any(Pageable.class), eq(ProductSearchScope.PUBLIC)))
                .thenAnswer(inv -> new PageImpl<>(List.of(), inv.getArgument(1), 0));

        ResponseEntity<ApiResponse<Page<ProductResponse>>> response =
                controller.getProductsByMaterial("steel", -1, 1_000_000);

        ArgumentCaptor<Pageable> captor = ArgumentCaptor.forClass(Pageable.class);
        verify(productQueryService).getProductsByMaterial(eq("steel"), captor.capture(), eq(ProductSearchScope.PUBLIC));
        assertClamped(captor.getValue());
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(0, response.getBody().getData().getNumber());
        assertEquals(500, response.getBody().getData().getSize());
    }

    private Pageable captureSearch() {
        ArgumentCaptor<Pageable> captor = ArgumentCaptor.forClass(Pageable.class);
        verify(productQueryService).searchProducts(eq("kw"), captor.capture(), eq(ProductSearchScope.PUBLIC));
        return captor.getValue();
    }

    private static void assertClamped(Pageable pageable) {
        assertEquals(0, pageable.getPageNumber(), "page=-1 必须落到 0，不能透传给 PageRequest");
        assertEquals(500, pageable.getPageSize(), "size=1000000 必须落到 500");
    }
}
