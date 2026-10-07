package com.klearvoy.common;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.Sort;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * OP-95：稳定排序规则的**确定性**守卫。
 *
 * <p><b>为什么必须有一条不碰数据库的断言</b>：分页漂移（并列值 + 无兜底键 → 页边界漂移 →
 * 翻页重复 / 漏行）**依赖数据库执行计划**，端到端测试存在"恰好稳定"的假绿风险——把一批
 * 并列数据在 H2 上翻一遍，很可能就是稳的。本类直接断言 {@link StableSort} 产出的
 * {@link Sort} **形状**：兜底键被删掉、被改名、被挪到第一个 order、方向被写死，任一种都会
 * 让这里立刻变红，与执行计划无关。
 *
 * <p><b>为什么还要单独钉住 {@link StableSort#TIE_BREAKER} 的字面值</b>：它是"全序"的唯一来源，
 * 只有主键（唯一且单调）能担此任。哪天有人把它改成 {@code createdAt} 或 {@code companyCode}，
 * 排序就退化成"可能并列"，而"恰好两个 order""兜底键在最后"这些断言**依然会通过**——
 * 所以必须有一条专门盯字面值的断言。
 */
@DisplayName("StableSort —— 分页排序必须带唯一兜底键 id（确定性守卫）")
class StableSortTest {

    @Test
    @DisplayName("倒序：业务键在前、id 兜底在后，两者同为 DESC")
    void descendingAppendsIdDescAsLastOrder() {
        Sort sort = StableSort.descending("createdAt");
        List<Sort.Order> orders = sort.toList();

        assertEquals(2, orders.size(), "应恰好两个排序键：业务键 + 兜底键，实际 " + orders);
        assertEquals("createdAt", orders.get(0).getProperty(), "第一个 order 应是业务键，实际 " + orders);
        assertEquals(Sort.Direction.DESC, orders.get(0).getDirection());
        assertEquals(StableSort.TIE_BREAKER, orders.get(1).getProperty(),
                "兜底键必须是**最后**一个 order（不是第一个、也不能被挤掉），实际 " + orders);
        assertEquals(Sort.Direction.DESC, orders.get(1).getDirection(),
                "desc 时兜底键方向应与业务键一致，实际 " + orders);
    }

    @Test
    @DisplayName("正序：兜底键方向随主键，同为 ASC（不能把 id 写死成 DESC）")
    void ascendingKeepsTieBreakerAscending() {
        Sort sort = StableSort.by("updatedAt", Sort.Direction.ASC);
        List<Sort.Order> orders = sort.toList();

        assertEquals(2, orders.size(), "应恰好两个排序键，实际 " + orders);
        assertEquals("updatedAt", orders.get(0).getProperty());
        assertEquals(Sort.Direction.ASC, orders.get(0).getDirection());
        assertEquals(StableSort.TIE_BREAKER, orders.get(1).getProperty(), "实际 " + orders);
        assertEquals(Sort.Direction.ASC, orders.get(1).getDirection(),
                "兜底键方向必须随主键（asc 配 id asc）；写死 DESC 会让并列内部的单调性反掉，实际 " + orders);
    }

    @Test
    @DisplayName("兜底键恰好出现一次：调用方自己按 id 排序时也不产生 `id, id`")
    void tieBreakerAppearsExactlyOnceEvenWhenSortingById() {
        Sort sort = StableSort.by(StableSort.TIE_BREAKER, Sort.Direction.DESC);
        List<Sort.Order> orders = sort.toList();

        long idOrders = orders.stream()
                .filter(o -> StableSort.TIE_BREAKER.equals(o.getProperty()))
                .count();
        assertEquals(1, idOrders, "兜底键应恰好出现一次，实际 " + orders);
        assertEquals(1, orders.size(), "按 id 排序时不该再追加一个 id，实际 " + orders);
    }

    @Test
    @DisplayName("守卫自身有效：兜底键必须是主键列 id（换成非唯一列会静默退化）")
    void tieBreakerIsTheUniquePrimaryKeyColumn() {
        assertEquals("id", StableSort.TIE_BREAKER,
                "兜底键必须是主键 id——唯一且单调是「全序」的唯一来源；"
                        + "改成 createdAt / companyCode 之类会重新引入并列，"
                        + "而「恰好两个 order」「兜底键在最后」这些断言仍然会通过，所以这里单独钉住字面值");
    }

    // ---------- 多字段形态（公开列表的两段展示序） ----------

    @Test
    @DisplayName("多字段：业务键按传入顺序保留，兜底键方向随**最后一个**业务键")
    void multiFieldKeepsOrderAndFollowsLastKeyDirection() {
        Sort sort = StableSort.of(Sort.Order.asc("sortOrder"), Sort.Order.desc("createdAt"));
        List<Sort.Order> orders = sort.toList();

        assertEquals(3, orders.size(), "应为 两段业务键 + id 兜底，实际 " + orders);
        assertEquals("sortOrder", orders.get(0).getProperty(), "实际 " + orders);
        assertEquals(Sort.Direction.ASC, orders.get(0).getDirection(), "实际 " + orders);
        assertEquals("createdAt", orders.get(1).getProperty(), "实际 " + orders);
        assertEquals(Sort.Direction.DESC, orders.get(1).getDirection(), "实际 " + orders);
        assertEquals(StableSort.TIE_BREAKER, orders.get(2).getProperty(),
                "兜底键必须在**最后**，实际 " + orders);
        assertEquals(Sort.Direction.DESC, orders.get(2).getDirection(),
                "方向应随最后一个业务键（createdAt DESC → id DESC）；写死会让并列内部单调性反掉，实际 " + orders);
    }

    @Test
    @DisplayName("多字段：调用方已把 id 写进去时不重复追加（兜底键恰好一次）")
    void multiFieldDoesNotDuplicateTieBreaker() {
        Sort sort = StableSort.of(Sort.Order.asc("sortOrder"), Sort.Order.asc(StableSort.TIE_BREAKER));
        List<Sort.Order> orders = sort.toList();

        long idOrders = orders.stream()
                .filter(o -> StableSort.TIE_BREAKER.equals(o.getProperty()))
                .count();
        assertEquals(1, idOrders, "兜底键应恰好出现一次，实际 " + orders);
        assertEquals(2, orders.size(), "不该再追加一个 id，实际 " + orders);
    }

    @Test
    @DisplayName("多字段：一个排序键都不给时直接报错（防空转）")
    void multiFieldRejectsEmpty() {
        assertThrows(IllegalArgumentException.class, () -> StableSort.of(),
                "无排序键意味着顺序不确定，必须当场失败而不是产出 Sort.unsorted()");
    }
}
