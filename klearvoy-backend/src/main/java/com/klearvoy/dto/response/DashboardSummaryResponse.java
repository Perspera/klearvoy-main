package com.klearvoy.dto.response;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

/**
 * KV-20：仪表盘聚合响应。总数与近 6 个月趋势都来自服务端 count，不再让浏览器拉明细抽样。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class DashboardSummaryResponse {

    private long products;
    private long contacts;
    private long users;
    private long series;

    private long productsThisMonth;
    private long contactsThisMonth;
    private long usersThisMonth;

    private List<DashboardMonthPoint> trend;

    /** 单月三点；月份用 {@code yyyy-MM}，展示文案由前端本地化。 */
    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class DashboardMonthPoint {
        private String month;
        private long products;
        private long contacts;
        private long users;
    }
}
