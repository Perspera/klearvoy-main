package com.klearvoy.common;

/**
 * 分页参数收敛（OP-44）：所有列表接口的 page/size 此前直接透传给 PageRequest——
 * size=1000000 可一次拉全表（公开接口尤甚），负数 page 抛异常落 500。
 * 调用方一律 {@code PageRequest.of(QueryGuard.page(page), QueryGuard.size(size), sort)}。
 */
public final class QueryGuard {

    /** 单页上限：前端实际最大页大小为 500（产品列表历史取数），上限放宽到 500。 */
    public static final int MAX_SIZE = 500;

    private QueryGuard() {
    }

    public static int page(int page) {
        return Math.max(page, 0);
    }

    public static int size(int size) {
        return Math.min(Math.max(size, 1), MAX_SIZE);
    }
}
