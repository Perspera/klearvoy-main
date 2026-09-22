package com.klearvoy.controller;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.Sort;

import java.lang.reflect.Method;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

/**
 * 分页稳定性的**确定性守卫**：直接断言 {@link ProductController#stableSort(String, String)}
 * 产出的 {@link Sort} 形状。
 *
 * <p><b>为什么要有这条</b>：本批引入的分页回归（{@code createdAt} 并列 + 排序无兜底键 →
 * 页边界漂移 → 翻页重复/漏行）**依赖数据库执行计划**——在 H2 上并列顺序可能恰好稳定，光靠
 * "跑一遍分页看结果"的端到端测试不一定报红。因此必须有一条**不依赖数据库**的断言：
 * 只要 {@code stableSort} 丢掉了兜底键 {@code id}（或被改成放在错误位置），本类一定失败。
 *
 * <p><b>为什么用反射</b>：{@code stableSort} 是私有静态方法（排序构造的**唯一**实现点，
 * 不外泄为公开 API）。守卫需要精确断言这一个方法的行为，故按签名反射调用；方法若被删除/改名，
 * 本类同样报红——这也是守卫的一部分。
 */
@DisplayName("ProductController#stableSort —— 排序必须带唯一兜底键 id（分页稳定性守卫）")
class ProductControllerSortTest {

    /** 按签名反射调用私有的 {@code stableSort}（守卫就是要盯住这一个方法）。 */
    private static Sort stableSort(String sortBy, String sortDir) {
        try {
            Method method = ProductController.class.getDeclaredMethod("stableSort", String.class, String.class);
            method.setAccessible(true);
            return (Sort) method.invoke(null, sortBy, sortDir);
        } catch (ReflectiveOperationException e) {
            throw new AssertionError(
                    "ProductController.stableSort(String,String) 应存在——分页稳定性依赖它，删掉/改名即回归", e);
        }
    }

    @Test
    @DisplayName("createdAt desc → orders 依次为 createdAt desc、id desc（兜底键在最后）")
    void descAppendsIdDescAsLastOrder() {
        Sort sort = stableSort("createdAt", "desc");
        List<Sort.Order> orders = sort.toList();

        assertEquals(2, orders.size(), "应恰好两个排序键：业务键 + 唯一兜底键 id，实际 " + orders);
        assertEquals("createdAt", orders.get(0).getProperty(), "第一个 order 应是业务键 createdAt");
        assertEquals(Sort.Direction.DESC, orders.get(0).getDirection());
        assertEquals("id", orders.get(1).getProperty(),
                "兜底键必须是**最后**一个 order（不是第一个、也不能被挤掉），实际 " + orders);
        assertEquals(Sort.Direction.DESC, orders.get(1).getDirection(),
                "desc 时兜底键方向应与业务键一致（id desc），实际 " + orders);
    }

    @Test
    @DisplayName("companyCode asc → orders 依次为 companyCode asc、id asc")
    void ascAppendsIdAscAsLastOrder() {
        Sort sort = stableSort("companyCode", "asc");
        List<Sort.Order> orders = sort.toList();

        assertEquals(2, orders.size(), "应恰好两个排序键：业务键 + 唯一兜底键 id，实际 " + orders);
        assertEquals("companyCode", orders.get(0).getProperty());
        assertEquals(Sort.Direction.ASC, orders.get(0).getDirection());
        assertEquals("id", orders.get(1).getProperty(), "兜底键必须是最后一个 order，实际 " + orders);
        assertEquals(Sort.Direction.ASC, orders.get(1).getDirection(),
                "asc 时兜底键方向应与业务键一致（id asc），实际 " + orders);
    }

    @Test
    @DisplayName("非法字段 password → 回退 createdAt，且**仍带** id 兜底（回退路径最容易漏兜底键）")
    void illegalFieldFallsBackToCreatedAtAndStillCarriesIdTiebreaker() {
        Sort sort = stableSort("password", "desc");
        List<Sort.Order> orders = sort.toList();

        assertNotNull(orders);
        assertEquals("createdAt", orders.get(0).getProperty(), "非法字段应回退成 createdAt，实际 " + orders);
        assertEquals(2, orders.size(), "回退路径也必须带兜底键 id——只回退不加 id 就是分页回归的复发点");
        assertEquals("id", orders.get(1).getProperty(), "回退路径的兜底键必须在最后，实际 " + orders);
    }

    @Test
    @DisplayName("兜底键 id 只出现一次且恒为最后——防止被误写成前置键或重复追加")
    void idTiebreakerAppearsExactlyOnceAndLast() {
        for (String dir : new String[] {"asc", "desc"}) {
            Sort sort = stableSort("updatedAt", dir);
            List<Sort.Order> orders = sort.toList();

            long idOrders = orders.stream().filter(o -> "id".equals(o.getProperty())).count();
            assertEquals(1, idOrders, "兜底键 id 应恰好出现一次（dir=" + dir + "），实际 " + orders);
            assertEquals("id", orders.get(orders.size() - 1).getProperty(),
                    "兜底键 id 必须恒为最后一个 order（dir=" + dir + "），实际 " + orders);
        }
    }
}
