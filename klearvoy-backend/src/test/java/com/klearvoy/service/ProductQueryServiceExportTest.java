package com.klearvoy.service;

import com.klearvoy.common.ProductQueryLimits;
import com.klearvoy.common.QueryGuard;
import com.klearvoy.entity.Product;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.repository.ProductCategoryTranslationRepository;
import com.klearvoy.repository.ProductFinishRepository;
import com.klearvoy.repository.ProductImageRepository;
import com.klearvoy.repository.ProductMaterialRepository;
import com.klearvoy.repository.ProductRepository;
import com.klearvoy.repository.ProductStyleTranslationRepository;
import com.klearvoy.repository.ProductTranslationRepository;
import com.klearvoy.repository.ProductVariantRepository;
import com.klearvoy.repository.SeriesTranslationRepository;
import com.klearvoy.repository.SurfaceFinishTranslationRepository;
import com.klearvoy.service.translation.ProductTranslationStore;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;

import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.List;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

/**
 * 产品 CSV 导出：分块取数、行数上限与**触顶不静默**。
 *
 * <p><b>为什么要单独测这几条</b>：导出是"取全量 + 无上限"的唯一读路径，改动的价值全在边界上——
 * 恰好等于上限、超出上限、空结果。这些边界一旦回归，表现是"运营拿到一份缺行的对账表却以为它是全的"，
 * 比抛异常危险得多，故逐条钉住。
 *
 * <p>断言的是**写出的字节**（而非内部调用），因为运营真正看到的就是这个文件内容。
 */
@ExtendWith(MockitoExtension.class)
class ProductQueryServiceExportTest {

    @Mock
    private ProductRepository productRepository;

    @Mock
    private ProductTranslationRepository translationRepository;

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
    private ProductCategoryTranslationRepository productCategoryTranslationRepository;

    @Mock
    private ProductStyleTranslationRepository productStyleTranslationRepository;

    @Mock
    private SurfaceFinishTranslationRepository surfaceFinishTranslationRepository;

    @Mock
    private DictLookupService dictLookupService;

    private ProductQueryService service() {
        ProductTranslationStore store = new ProductTranslationStore(productRepository, translationRepository);
        return new ProductQueryService(productRepository, store, seriesTranslationRepository,
                productMaterialRepository, productFinishRepository, productVariantRepository,
                productImageRepository, productCategoryTranslationRepository,
                productStyleTranslationRepository, surfaceFinishTranslationRepository,
                dictLookupService);
    }

    /** 造一页产品：编号连续，便于在输出里数行。 */
    private static List<Product> products(int from, int count) {
        List<Product> list = new ArrayList<>();
        for (int i = 0; i < count; i++) {
            Product p = new Product();
            p.setId((long) (from + i));
            p.setCompanyCode("KV-" + (from + i));
            list.add(p);
        }
        return list;
    }

    /** 让仓储按页号返回预先切好的块，末尾返回空页（模拟 Spring Data 的分页语义）。 */
    private void stubPages(List<List<Product>> pages, long total) {
        when(productRepository.findAdminActive(any(Pageable.class))).thenAnswer(invocation -> {
            Pageable pageable = invocation.getArgument(0);
            int index = pageable.getPageNumber();
            List<Product> content = index < pages.size() ? pages.get(index) : List.of();
            return new PageImpl<>(content, pageable, total);
        });
    }

    private static List<String> lines(String csv) {
        return List.of(csv.split("\\R")).stream().filter(s -> !s.isEmpty()).toList();
    }

    @Test
    @DisplayName("分块取数：每块不超过 QueryGuard.MAX_SIZE，且不会把整表一次读进内存")
    void readsInChunksOfQueryGuardMaxSize() throws Exception {
        // 3 块 x 500 行 —— 若仍是"整表一次取"，第一块就不会是 500。
        stubPages(List.of(products(1, 500), products(501, 500), products(1001, 500)), 1500);

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        service().exportProductsCsv(out, null, null);

        ArgumentCaptor<Pageable> captor = ArgumentCaptor.forClass(Pageable.class);
        org.mockito.Mockito.verify(productRepository, org.mockito.Mockito.atLeastOnce())
                .findAdminActive(captor.capture());
        for (Pageable pageable : captor.getAllValues()) {
            assertEquals(QueryGuard.MAX_SIZE, pageable.getPageSize(),
                    "导出分块必须与列表读路径同一上限");
            assertTrue(pageable.getSort().getOrderFor("id") != null,
                    "分块排序必须带 id 兜底键，否则翻页会重复/漏行");
        }
        // 表头 + 1500 行数据，没有截断提示。
        assertEquals(1501, lines(out.toString(UTF_8)).size());
    }

    @Test
    @DisplayName("恰好等于上限：不追加截断提示（total 与写出行数相等）")
    void exactlyAtLimitIsNotTruncated() throws Exception {
        List<List<Product>> pages = new ArrayList<>();
        for (int i = 0; i < 10; i++) {
            pages.add(products(i * 500 + 1, 500));
        }
        stubPages(pages, ProductQueryService.CSV_EXPORT_MAX_ROWS);

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        service().exportProductsCsv(out, null, null);

        List<String> lines = lines(out.toString(UTF_8));
        assertEquals(1 + ProductQueryService.CSV_EXPORT_MAX_ROWS, lines.size());
        assertFalse(out.toString(UTF_8).contains("已截断"), "行数没超上限就不该出现截断提示");
    }

    @Test
    @DisplayName("超出上限：截断到上限，并在文件末尾留下可见提示（不能静默少行）")
    void truncatesAndSaysSoInTheFile() throws Exception {
        List<List<Product>> pages = new ArrayList<>();
        for (int i = 0; i < 24; i++) {
            pages.add(products(i * 500 + 1, 500));
        }
        long total = 12000; // 20 页数据，导 5000 行
        stubPages(pages, total);

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        service().exportProductsCsv(out, null, null);
        String csv = out.toString(UTF_8);

        List<String> lines = lines(csv);
        // 表头 + 5000 行 + 1 行提示
        assertEquals(1 + ProductQueryService.CSV_EXPORT_MAX_ROWS + 1, lines.size());
        String last = lines.get(lines.size() - 1);
        assertTrue(last.startsWith("# 已截断"), "最后一行必须是截断提示，实际：" + last);
        assertTrue(last.contains(String.valueOf(total)), "提示里要写清筛选结果的真实总行数");
        // 提示行是单字段行：不含半角逗号，不会被读成一条产品记录。
        assertFalse(last.contains(","), "截断提示行不能含有半角逗号");
    }

    @Test
    @DisplayName("触顶判断用首页带回来的真实总行数，因此不需要额外的 count 查询")
    void usesTotalElementsFromFirstPage() throws Exception {
        stubPages(List.of(products(1, 500)), 700);

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        service().exportProductsCsv(out, null, null);

        // 只有一页数据（500 行），total=700 说明还有 200 行没导出 -> 必须提示。
        assertTrue(out.toString(UTF_8).contains("已截断"));
        // 首页是满块（500 = 分块大小），故还会再取一次下一页来确认到底了；总行数来自首页的
        // totalElements，没有额外的 count 查询（那会是一次多余的往返）。
        org.mockito.Mockito.verify(productRepository, org.mockito.Mockito.times(2))
                .findAdminActive(any(Pageable.class));
    }

    @Test
    @DisplayName("后续分块失败：文件末尾补「导出中断」，不静默产出缺行 CSV（KV-34）")
    void chunkFailureWritesInterruptionMarker() throws Exception {
        when(productRepository.findAdminActive(any(Pageable.class))).thenAnswer(invocation -> {
            Pageable pageable = invocation.getArgument(0);
            if (pageable.getPageNumber() == 0) {
                return new PageImpl<>(products(1, 500), pageable, 1000);
            }
            throw new RuntimeException("db down");
        });

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        service().exportProductsCsv(out, null, null);

        String csv = out.toString(UTF_8);
        assertTrue(csv.contains("# 导出中断：已输出 500 行"), "缺行必须在文件里明说，实际末尾："
                + lines(csv).get(lines(csv).size() - 1));
        assertFalse(csv.contains("# 已截断"), "中断与触顶是两种结论，不能混用");
    }

    @Test
    @DisplayName("首块查询失败：不写字节、不写响应头——异常仍能回传，不产出截断 CSV")
    void queryFailureLeavesResponseUntouched() {
        when(productRepository.findAdminActive(any(Pageable.class)))
                .thenThrow(new RuntimeException("db down"));

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        boolean[] prepared = {false};

        assertThrows(RuntimeException.class,
                () -> service().exportProductsCsv(out, null, null, os -> prepared[0] = true));

        assertEquals(0, out.size(), "查询失败时不得写出任何字节（否则响应已提交）");
        assertFalse(prepared[0], "查询失败时不得写响应头/BOM");
    }

    @Test
    @DisplayName("空结果：只输出表头，不报错也不提示截断")
    void emptyResultWritesOnlyHeader() throws Exception {
        stubPages(List.of(), 0);

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        service().exportProductsCsv(out, null, null);

        List<String> lines = lines(out.toString(UTF_8));
        assertEquals(1, lines.size());
        assertEquals(ProductQueryService.CSV_HEADER, lines.get(0));
    }

    @Test
    @DisplayName("关键字搜索走含 draft 的管理口径（导出与后台列表同口径）")
    void keywordSearchUsesAdminScope() throws Exception {
        when(productRepository.searchByKeywordIncludingDrafts(anyString(), any(Pageable.class)))
                .thenReturn(new PageImpl<>(products(1, 3), PageRequest.of(0, 500), 3));

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        service().exportProductsCsv(out, "柜体", null);

        org.mockito.Mockito.verify(productRepository)
                .searchByKeywordIncludingDrafts(org.mockito.ArgumentMatchers.eq("柜体"), any(Pageable.class));
        assertEquals(4, lines(out.toString(UTF_8)).size());
    }

    @Test
    @DisplayName("搜索 + 材质 + 系列 + 类目同时生效（AND），不再因 search 非空丢弃材质")
    void combinedFiltersUseMultiFilterQuery() throws Exception {
        when(productRepository.searchByMultiFiltersIncludingDrafts(
                any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any(Pageable.class)))
                .thenReturn(new PageImpl<>(products(1, 1), PageRequest.of(0, 500), 1));

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        service().exportProductsCsv(out, "柜体", "SS", 7L, 3L);

        org.mockito.Mockito.verify(productRepository).searchByMultiFiltersIncludingDrafts(
                org.mockito.ArgumentMatchers.eq("柜体"),
                org.mockito.ArgumentMatchers.eq(3L),
                org.mockito.ArgumentMatchers.isNull(),
                org.mockito.ArgumentMatchers.eq(7L),
                org.mockito.ArgumentMatchers.eq(List.of("SS")),
                org.mockito.ArgumentMatchers.isNull(),
                org.mockito.ArgumentMatchers.isNull(),
                org.mockito.ArgumentMatchers.isNull(),
                org.mockito.ArgumentMatchers.isNull(),
                org.mockito.ArgumentMatchers.isNull(),
                any(Pageable.class));
        assertEquals(2, lines(out.toString(UTF_8)).size(), "表头 + 1 行数据");
    }

    @Test
    @DisplayName("搜索关键字超过 200 字：导出在写任何字节之前拒绝（KV-05）")
    void oversizedSearchRejectedBeforeWriting() {
        String keyword = "x".repeat(ProductQueryLimits.MAX_SEARCH_LENGTH + 1);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        boolean[] prepared = {false};

        BusinessException ex = assertThrows(BusinessException.class, () ->
                service().exportProductsCsv(out, keyword, null, os -> prepared[0] = true));

        assertTrue(ex.getMessage().contains("搜索关键字"), ex.getMessage());
        assertTrue(ex.getMessage().contains(String.valueOf(ProductQueryLimits.MAX_SEARCH_LENGTH)),
                ex.getMessage());
        assertEquals(0, out.size(), "超长关键字必须在写任何字节之前拒绝");
        assertFalse(prepared[0], "超长关键字拒绝时不得写响应头/BOM");
        org.mockito.Mockito.verify(productRepository, org.mockito.Mockito.never())
                .findAdminActive(any(Pageable.class));
        org.mockito.Mockito.verify(productRepository, org.mockito.Mockito.never())
                .searchByKeywordIncludingDrafts(anyString(), any(Pageable.class));
    }

    @Test
    @DisplayName("搜索关键字超过 200 字符：与列表同文案拒绝，且不查库、不写 BOM/CSV")
    void keywordOverLimitRejectedBeforeAnyBytes() {
        String tooLong = "k".repeat(ProductQueryLimits.MAX_SEARCH_LENGTH + 1);
        String padded = " ".repeat(ProductQueryLimits.MAX_SEARCH_LENGTH + 1);

        for (String search : List.of(tooLong, padded)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            boolean[] prepared = {false};

            BusinessException ex = assertThrows(BusinessException.class,
                    () -> service().exportProductsCsv(out, search, "STEEL", os -> prepared[0] = true));

            assertEquals("搜索关键字不能超过 " + ProductQueryLimits.MAX_SEARCH_LENGTH + " 个字符",
                    ex.getMessage());
            assertEquals(0, out.size(), "超长关键字不得写出任何字节");
            assertFalse(prepared[0], "超长关键字不得写响应头/BOM");
        }

        org.mockito.Mockito.verify(productRepository, org.mockito.Mockito.never())
                .searchByKeywordIncludingDrafts(anyString(), any(Pageable.class));
        org.mockito.Mockito.verify(productRepository, org.mockito.Mockito.never())
                .searchByMultiFiltersIncludingDrafts(
                        any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any(Pageable.class));
        org.mockito.Mockito.verify(productRepository, org.mockito.Mockito.never())
                .findByMaterial(anyString(), any(Pageable.class));
        org.mockito.Mockito.verify(productRepository, org.mockito.Mockito.never())
                .findAdminActive(any(Pageable.class));
    }

    @Test
    @DisplayName("搜索关键字恰好 200 字仍可导出")
    void searchAtLimitAccepted() throws Exception {
        String keyword = "x".repeat(ProductQueryLimits.MAX_SEARCH_LENGTH);
        when(productRepository.searchByKeywordIncludingDrafts(
                org.mockito.ArgumentMatchers.eq(keyword), any(Pageable.class)))
                .thenReturn(new PageImpl<>(products(1, 1), PageRequest.of(0, 500), 1));

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        service().exportProductsCsv(out, keyword, null);

        org.mockito.Mockito.verify(productRepository).searchByKeywordIncludingDrafts(
                org.mockito.ArgumentMatchers.eq(keyword), any(Pageable.class));
        assertEquals(2, lines(out.toString(UTF_8)).size(), "表头 + 1 行数据");
    }

    @Test
    @DisplayName("筛选参数 category=all 等同不筛选（历史口径不能改）")
    void categoryAllMeansNoFilter() throws Exception {
        stubPages(List.of(products(1, 2)), 2);

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        service().exportProductsCsv(out, null, "all");

        org.mockito.Mockito.verify(productRepository).findAdminActive(any(Pageable.class));
        org.mockito.Mockito.verify(productRepository, org.mockito.Mockito.never())
                .findByMaterial(anyString(), any(Pageable.class));
    }
}
