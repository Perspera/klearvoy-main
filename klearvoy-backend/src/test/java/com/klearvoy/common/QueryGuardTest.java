package com.klearvoy.common;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** OP-44：分页参数收敛的单元测试。 */
public class QueryGuardTest {

    @Test
    @DisplayName("size 上限收敛：超大值截断、0/负数回退 1、上限本身保持")
    void size_clamped() {
        assertEquals(500, QueryGuard.size(1_000_000));
        assertEquals(1, QueryGuard.size(0));
        assertEquals(1, QueryGuard.size(-5));
        assertEquals(20, QueryGuard.size(20));
        assertEquals(QueryGuard.MAX_SIZE, QueryGuard.size(QueryGuard.MAX_SIZE));
    }

    @Test
    @DisplayName("page 上限收敛：极大页号夹到 MAX_PAGE，边界值保持，负数仍为 0")
    void page_clamped() {
        assertEquals(0, QueryGuard.page(-1));
        assertEquals(0, QueryGuard.page(Integer.MIN_VALUE));
        assertEquals(0, QueryGuard.page(0));
        assertEquals(3, QueryGuard.page(3));
        // 低于上限的越界页（相对总页数）不在这里收，仍原样交给 PageRequest。
        assertEquals(99, QueryGuard.page(99));
        assertEquals(QueryGuard.MAX_PAGE - 1, QueryGuard.page(QueryGuard.MAX_PAGE - 1));
        assertEquals(QueryGuard.MAX_PAGE, QueryGuard.page(QueryGuard.MAX_PAGE));
        assertEquals(QueryGuard.MAX_PAGE, QueryGuard.page(QueryGuard.MAX_PAGE + 1));
        assertEquals(QueryGuard.MAX_PAGE, QueryGuard.page(Integer.MAX_VALUE));
    }

    @Test
    @DisplayName("offset 上限：page 与 size 都拉满时等于 MAX_OFFSET，且放得进 int")
    void offset_clamped() {
        Pageable atCap = PageRequest.of(QueryGuard.page(QueryGuard.MAX_PAGE), QueryGuard.size(QueryGuard.MAX_SIZE));
        assertEquals(QueryGuard.MAX_OFFSET, atCap.getOffset(), "边界刚好：两上限相乘就是允许的最大 offset");

        Pageable huge = PageRequest.of(QueryGuard.page(Integer.MAX_VALUE), QueryGuard.size(Integer.MAX_VALUE));
        assertEquals(QueryGuard.MAX_PAGE, huge.getPageNumber());
        assertEquals(QueryGuard.MAX_SIZE, huge.getPageSize());
        assertEquals(QueryGuard.MAX_OFFSET, huge.getOffset(), "极大 page × 极大 size 不得越过 MAX_OFFSET");

        long justUnder = (long) QueryGuard.page(QueryGuard.MAX_PAGE - 1) * QueryGuard.size(QueryGuard.MAX_SIZE);
        assertEquals(QueryGuard.MAX_OFFSET - QueryGuard.MAX_SIZE, justUnder);

        // 不夹的话，page=Integer.MAX_VALUE 且 size 取单页上限时 offset 超出 int，
        // PageableUtils.getOffsetAsInteger 会抛 InvalidDataAccessApiUsageException。
        assertTrue((long) Integer.MAX_VALUE * QueryGuard.MAX_SIZE > Integer.MAX_VALUE);
        assertTrue(QueryGuard.MAX_OFFSET > 0);
        assertTrue(QueryGuard.MAX_OFFSET <= Integer.MAX_VALUE);
    }
}
