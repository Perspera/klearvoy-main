package com.klearvoy.service;

import com.klearvoy.common.StableSort;
import com.klearvoy.entity.Product;
import com.klearvoy.repository.ProductRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.test.context.TestPropertySource;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 清理任务的游标查询（P3）：真实库验证 {@link ProductRepository#findDeletedIdsBefore}。
 *
 * <p><b>为什么不用 mock</b>：单元测试只能证明"服务层的游标在推进"，证明不了 JPQL 本身——
 * 谓词写错（如漏 {@code deletedAt IS NOT NULL}）、排序被 Pageable 覆盖、或游标条件退化成
 * offset，mock 全都看不出来。这里用真实 H2 跑一遍"取一批 → 删掉 → 再取下一批"，
 * 断言后一批**不跳过**任何行。
 */
@SpringBootTest
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_purge_cursor;MODE=MySQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.flyway.enabled=false",
        "spring.sql.init.mode=never",
        "aliyun.oss.bucket-name=test-bucket",
        "aliyun.oss.endpoint=oss-cn-guangzhou.aliyuncs.com",
        "aliyun.oss.access-key-id=test-key",
        "aliyun.oss.access-key-secret=test-secret"
})
class ProductPurgeCursorQueryIntegrationTest {

    private static final int BATCH = 2;

    @Autowired
    private ProductRepository productRepository;

    @Test
    @DisplayName("按 id 游标取批：删掉上一批后，下一批既不跳行也不重复")
    void cursorQuery_doesNotSkipAfterDeletion() {
        LocalDateTime cutoff = LocalDateTime.now().minusDays(30);
        List<Long> expected = new ArrayList<>();
        for (int i = 0; i < 5; i++) {
            expected.add(saveDeletedProduct("IT-CURSOR-" + i, cutoff.minusDays(1)));
        }
        expected.sort(Long::compareTo);

        List<Long> collected = new ArrayList<>();
        long lastId = 0L;
        while (true) {
            List<Long> batch = productRepository.findDeletedIdsBefore(cutoff, lastId,
                    PageRequest.of(0, BATCH, StableSort.by("id", Sort.Direction.ASC)));
            if (batch.isEmpty()) {
                break;
            }
            // 模拟清理：把这一批真的删掉——offset 翻页在这里就会跳过剩下的行。
            batch.forEach(productRepository::deleteById);
            assertEquals(batch.stream().sorted().toList(), batch, "批内必须按 id 升序，游标才有意义");
            collected.addAll(batch);
            lastId = batch.get(batch.size() - 1);
        }

        assertEquals(expected, collected, "5 行必须全部被取到，且顺序不因中间删除而漂移");
        assertTrue(productRepository.findAll().stream().noneMatch(p -> expected.contains(p.getId())),
                "已处理的记录不应残留");
    }

    private Long saveDeletedProduct(String code, LocalDateTime deletedAt) {
        Product product = new Product();
        product.setCompanyCode(code);
        product.setInstallationMethod("screw");
        product.setMaterial("");
        product.setCreator("it-purge-cursor");
        product.setStatus(Product.STATUS_PUBLISHED);
        product.setVersion(0L);
        product.setDeletedAt(deletedAt);
        return productRepository.save(product).getId();
    }
}
