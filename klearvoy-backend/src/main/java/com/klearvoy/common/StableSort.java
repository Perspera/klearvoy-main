package com.klearvoy.common;

import org.springframework.data.domain.Sort;

/**
 * 列表排序收敛（OP-95）：分页排序**必须带唯一兜底键**。
 *
 * <p><b>缺陷形态</b>：只按业务键排序时，键值并列的记录其相对顺序由**数据库执行计划**决定——
 * 同一份数据在 {@code size=500} 与 {@code size=12} 下并列顺序可以不同，于是页边界漂移：
 * 翻页时同一行被两页都返回（重复），另一行一页都不返回（漏行）。真实库实测：15 条公开产品里
 * 10 条 {@code created_at} 完全相同（同一批 seed 写入同一个字面值），{@code page=0} 与
 * {@code page=1} 的并集只有 14/15、id 14 重复、id 16 漏行。
 *
 * <p><b>为什么 {@code id} 就够</b>：它是主键，**唯一且单调**。作为**最后**一个 order 之后，
 * 任意分页大小下"第 k 条"都唯一确定 → 页边界稳定。方向随主键（{@code asc} 配 {@code id asc}、
 * {@code desc} 配 {@code id desc}），使"最新在前"这类语义在并列内部也保持 id 单调。
 *
 * <p><b>别用"概率低"当理由</b>：顺序是否确定只取决于**有没有唯一兜底键**，与并列概率无关。
 * 而且本仓有两张表的精度比想象中粗——{@code users.created_at} 与 {@code files.created_at} 在
 * DDL 里是 **秒级** {@code datetime}（不是 {@code datetime(6)}），同秒批量写入即并列；
 * {@code AuthService} 里那句"同一微秒内创建的并列概率可忽略"就是照这个错误前提写的。
 *
 * <p><b>唯一实现点</b>：全仓所有分页排序都经本类构造（公开产品列表 + 管理端用户/案例/联系表单/
 * 文件/新闻/操作日志列表）。禁止在业务代码里裸写 {@code Sort.by(...)} 进 {@code PageRequest.of}——
 * 口径守卫见 {@code PaginationSortConventionTest}（它会扫源码，发现裸 {@code Sort.by} 即变红）。
 */
public final class StableSort {

    /** 兜底键：主键，唯一且单调。改它等于放弃全序，故有守卫钉住。 */
    public static final String TIE_BREAKER = "id";

    private StableSort() {
    }

    /** {@code field} 在前、{@code id} 在后的全序排序，两个键方向一致。 */
    public static Sort by(String field, Sort.Direction direction) {
        // 兜底键必须**恰好出现一次**且在最后。调用方自己就按 id 排序时若再追加一次，会得到
        // `order by id desc, id desc`——SQL 语义无害，但"兜底键恰好一次"这条口径会失去意义，
        // 生成的 SQL 也读不出意图，故在此收敛掉。
        if (TIE_BREAKER.equals(field)) {
            return Sort.by(direction, TIE_BREAKER);
        }
        return Sort.by(direction, field, TIE_BREAKER);
    }

    /** 最常用形态：{@code field} 倒序 + {@code id} 倒序（后台列表一律"最新在前"）。 */
    public static Sort descending(String field) {
        return by(field, Sort.Direction.DESC);
    }
}
