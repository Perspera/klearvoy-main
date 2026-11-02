package com.klearvoy.service;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.common.StableSort;
import com.klearvoy.entity.Material;
import com.klearvoy.entity.Product;
import com.klearvoy.entity.ProductMaterial;
import com.klearvoy.entity.ProductTranslation;
import com.klearvoy.repository.MaterialRepository;
import com.klearvoy.repository.ProductMaterialRepository;
import com.klearvoy.repository.ProductRepository;
import com.klearvoy.repository.ProductTranslationRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.test.context.TestPropertySource;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 守卫：**单维材质筛选与多维材质筛选必须返回同一批产品**。
 *
 * <p><b>锁的是什么缺陷</b>：V22 之前两条路径读的数据源不同——
 * {@code findPublishedByMaterial} 读 {@code products.material}（单值遗留列，只存"排序第一"的材质码），
 * {@code searchByMultiFilters} 读 {@code product_materials}（多对多全量）。
 * 复合材质产品（如 铝合金 + 不锈钢）用第二种材质筛选时，前者**查不到**、后者能查到，
 * 运营看到的是"筛选条里有的产品，点进去列表里没有"。
 *
 * <p><b>为什么必须真库</b>：这是 JPQL 行为差异，Mockito mock 不执行 SQL，测不出来。
 *
 * <p><b>防空转下限</b>：同时断言「单维命中」与「两条路径结果集相等」。
 * 只留后者的话，两边都返回空集也能通过——那正是最坏情况（材质筛选整体失效）下的假绿。
 */
@SpringBootTest
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_matfilter;MODE=MySQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.flyway.enabled=false",
        "spring.sql.init.mode=never",
        "aliyun.oss.bucket-name=test-bucket",
        "aliyun.oss.access-key-id=test-key",
        "aliyun.oss.access-key-secret=test-secret"
})
class ProductMaterialFilterConsistencyTest {

    @Autowired private ProductRepository productRepository;
    @Autowired private ProductMaterialRepository productMaterialRepository;
    @Autowired private ProductTranslationRepository productTranslationRepository;
    @Autowired private MaterialRepository materialRepository;

    @Test
    @DisplayName("复合材质产品：单维筛选与多维筛选必须同时命中，且结果集一致")
    void compositeMaterialProductHitByBothPaths() {
        Material al = ensureMaterial("ITF-AL");
        Material ss = ensureMaterial("ITF-SS");

        // A：铝合金 + 不锈钢（复合，SS 是第二个材质 —— 旧列存不下的那个）
        // B：只有铝合金（单材质，两条路径都该命中）
        Product a = ensureProduct("ITF-A", List.of(al, ss));
        Product b = ensureProduct("ITF-B", List.of(al));

        Pageable page = PageRequest.of(0, 200, StableSort.descending("createdAt"));

        Set<Long> bySingle = productRepository.findByMaterial("ITF-SS", page)
                .getContent().stream().map(Product::getId).collect(Collectors.toSet());
        Set<Long> byMulti = productRepository.searchByMultiFilters(
                        null, null, null, null, List.of("ITF-SS"), null, null, null, null, page)
                .getContent().stream().map(Product::getId).collect(Collectors.toSet());

        // 先断言"确实查得到"——否则下面那条 assertEquals 在两边都空时也会通过
        assertTrue(bySingle.contains(a.getId()),
                "单维筛选漏了复合材质产品（SS 不是它的第一个材质）—— 口径又回到读遗留列了");
        assertTrue(byMulti.contains(a.getId()),
                "多维筛选漏了复合材质产品 —— product_materials 关联行没建或被过滤掉了");
        assertEquals(bySingle, byMulti,
                "两条路径结果集不一致：单维 " + bySingle + " vs 多维 " + byMulti);

        // 反向断言：单材质的 B 不该被 SS 命中（防"筛选条件整体失效后全命中"的假绿）
        assertTrue(!bySingle.contains(b.getId()), "B 只有铝合金，不该被 SS 命中");
    }

    /**
     * 公开列表「关键字 + 材质」的两条入口，数据形状与 V22 之后的写入一致：
     * {@code products.material} 恒为空串，材质只在 {@code product_materials}。
     *
     * <p>若组合查询仍写 {@code p.material = :material}，空串列会把结果滤成空集；
     * 单维材质走关联表，看起来又是好的。
     */
    @Test
    @DisplayName("关键字+材质：遗留列为空时，两条组合入口都只命中同时满足的产品")
    void keywordAndMaterialTogetherHitsRelationTable() {
        Material steel = ensureMaterial("ITF-KMSS");
        Material alum = ensureMaterial("ITF-KMAL");
        String token = "KwMatTok";

        // 名称含关键字 + 钢。公司编码不含关键字，逼搜索走译文 EXISTS。
        Product hit = ensureNamedProduct("ITF-KM1", token + " hinge", List.of(steel));
        // 名称含关键字，但材质是铝：组合筛选必须排除。
        Product keywordOnly = ensureNamedProduct("ITF-KM2", token + " other", List.of(alum));
        // 材质是钢，名称不含关键字：组合筛选必须排除。
        Product materialOnly = ensureNamedProduct("ITF-KM3", "plain hinge", List.of(steel));

        Pageable page = PageRequest.of(0, 200, StableSort.descending("createdAt"));

        Set<Long> byKeyword = ids(productRepository.searchByKeyword(token, page));
        Set<Long> byMaterial = ids(productRepository.findPublishedByMaterial("ITF-KMSS", page));
        Set<Long> byMulti = ids(productRepository.searchByMultiFilters(
                token, null, null, null, List.of("ITF-KMSS"), null, null, null, null, page));
        Set<Long> byLegacyCombo = ids(productRepository.searchByFilters(token, "ITF-KMSS", null, page));
        Set<Long> byAdminCombo = ids(productRepository.searchByFiltersIncludingDrafts(token, "ITF-KMSS", null, page));

        assertTrue(byKeyword.contains(hit.getId()) && byKeyword.contains(keywordOnly.getId()),
                "单独关键字应命中名称含词的两条，实际 " + byKeyword);
        assertTrue(!byKeyword.contains(materialOnly.getId()),
                "单独关键字不应命中名称不含词的产品，实际 " + byKeyword);

        assertTrue(byMaterial.contains(hit.getId()) && byMaterial.contains(materialOnly.getId()),
                "单独材质应命中钢的两条，实际 " + byMaterial);
        assertTrue(!byMaterial.contains(keywordOnly.getId()),
                "单独材质不应命中只有铝的产品，实际 " + byMaterial);

        assertEquals(Set.of(hit.getId()), byMulti,
                "公开列表 search+materialCodes 应只返回同时满足的产品，实际 " + byMulti);
        assertEquals(Set.of(hit.getId()), byLegacyCombo,
                "公开列表 search+category 应只返回同时满足的产品（不能再读空的遗留列），实际 " + byLegacyCombo);
        assertEquals(Set.of(hit.getId()), byAdminCombo,
                "管理端同一条组合查询也必须走关联表，实际 " + byAdminCombo);
    }

    private static Set<Long> ids(Page<Product> page) {
        return page.getContent().stream().map(Product::getId).collect(Collectors.toSet());
    }

    /** 与 {@link #ensureProduct} 相同，但补一条已校对的中文名称（关键字走译文 EXISTS）。 */
    private Product ensureNamedProduct(String code, String zhName, List<Material> materials) {
        Product saved = ensureProduct(code, materials);
        boolean hasZh = productTranslationRepository.findByProductId(saved.getId()).stream()
                .anyMatch(t -> "zh".equals(t.getLang()));
        if (!hasZh) {
            ProductTranslation translation = new ProductTranslation();
            translation.setProduct(saved);
            translation.setLang("zh");
            translation.setName(zhName);
            translation.setReviewStatus(ReviewStatus.REVIEWED);
            productTranslationRepository.save(translation);
        }
        return saved;
    }

    private Material ensureMaterial(String code) {
        return materialRepository.findByCode(code).orElseGet(() -> {
            Material m = new Material();
            m.setCode(code);
            m.setName(code);
            return materialRepository.save(m);
        });
    }

    private Product ensureProduct(String code, List<Material> materials) {
        return productRepository.findByCompanyCode(code).orElseGet(() -> {
            Product p = new Product();
            p.setCompanyCode(code);
            p.setInstallationMethod("screw");
            // 遗留列写空串（NOT NULL 占位）：本用例要证明的正是"查询不依赖它"
            p.setMaterial("");
            p.setSubtype("");
            p.setStatus(Product.STATUS_PUBLISHED);
            p.setCreator("guard-matfilter");
            p.setVersion(0L);
            p.setCreatedAt(LocalDateTime.now());
            p.setUpdatedAt(LocalDateTime.now());
            Product saved = productRepository.save(p);

            int order = 0;
            for (Material m : materials) {
                ProductMaterial row = new ProductMaterial();
                row.setProduct(saved);
                row.setMaterial(m);
                row.setSortOrder(order++);
                productMaterialRepository.save(row);
            }
            return saved;
        });
    }
}
