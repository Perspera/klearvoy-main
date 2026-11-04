package com.klearvoy.common;

/**
 * 分页参数收敛（OP-44）：所有列表接口的 page/size 此前直接透传给 PageRequest——
 * size=1000000 可一次拉全表（公开接口尤甚），负数 page 抛异常落 500。
 * 调用方一律 {@code PageRequest.of(QueryGuard.page(page), QueryGuard.size(size), sort)}。
 *
 * <p>page 不能只夹负数。Spring Data 的 offset 是 {@code (long) page * size}，
 * {@code PageableUtils.getOffsetAsInteger} 在它超过 {@link Integer#MAX_VALUE} 时抛
 * {@code InvalidDataAccessApiUsageException}（对外 500）：{@code page=Integer.MAX_VALUE}
 * 且 size 大于 1 就会走到这里。即便不溢出，也是一次没有业务意义的深分页。上限与
 * {@link #size(int)} 同一口径——超出夹紧，不改成 4xx。
 * <b>不</b>按本次结果的总页数夹：低于上限的越界页仍回空列表并回显请求页号，前端靠
 * {@code totalPages} 自己纠正。
 */
public final class QueryGuard {

    /** 单页上限：前端实际最大页大小为 500（产品列表历史取数），上限放宽到 500。 */
    public static final int MAX_SIZE = 500;

    /**
     * 页号上限（0 起，含本数）。
     *
     * <p>不取 {@code Integer.MAX_VALUE / MAX_SIZE}：那一档仍允许 offset 接近 21 亿行，
     * 数据库照样被一次请求拖住。10000 页在公开列表（每页 12 条）上是 12 万条，在后台
     * 日志（每页 20 条）上是 20 万条，都高于当前数据量；sitemap / 首页目录的全量翻页
     * 最多 40 页（0 起，停在 39），碰不到这里。再往上没有人会一页页点到。
     */
    public static final int MAX_PAGE = 10_000;

    /**
     * page 与 size 都顶满时的 offset（{@code MAX_PAGE * MAX_SIZE}）。
     *
     * <p>必须放得进 int，否则 {@code getOffsetAsInteger} 接不住。用 {@link Math#multiplyExact}
     * 是为了把「两个上限一乘就溢出」变成类初始化失败，而不是一个悄悄变成负数的常量。
     */
    public static final int MAX_OFFSET = Math.multiplyExact(MAX_PAGE, MAX_SIZE);

    private QueryGuard() {
    }

    public static int page(int page) {
        return Math.min(Math.max(page, 0), MAX_PAGE);
    }

    public static int size(int size) {
        return Math.min(Math.max(size, 1), MAX_SIZE);
    }
}
