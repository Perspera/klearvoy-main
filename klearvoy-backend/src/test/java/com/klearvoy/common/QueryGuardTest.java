package com.klearvoy.common;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** OP-44：分页参数收敛的单元测试。 */
public class QueryGuardTest {

    @Test
    @DisplayName("size 上限收敛：超大值截断、0/负数回退 1")
    void size_clamped() {
        assertEquals(500, QueryGuard.size(1_000_000));
        assertEquals(1, QueryGuard.size(0));
        assertEquals(1, QueryGuard.size(-5));
        assertEquals(20, QueryGuard.size(20));
    }

    @Test
    @DisplayName("page 负数收敛为 0")
    void page_clamped() {
        assertEquals(0, QueryGuard.page(-1));
        assertEquals(3, QueryGuard.page(3));
    }
}
