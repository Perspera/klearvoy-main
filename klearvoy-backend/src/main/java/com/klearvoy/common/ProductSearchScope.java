package com.klearvoy.common;

/**
 * 产品搜索的**可见范围**（不是权限）。
 *
 * <p>背景：同一套"关键字搜索"被三种消费方共用，但公开与管理端的口径**恰好相反**，故必须拆成两条：
 * <ul>
 *   <li>{@link #PUBLIC}：公开搜索（{@code GET /api/products?search=}、
 *       {@code GET /api/products/search}）必须**只命中已校对（reviewed）译文**——
 *       draft（机翻待校对）对前台视同不存在，不能当"存在性探针"。</li>
 *   <li>{@link #ADMIN}：管理端搜索（{@code GET /api/products/admin/list?search=}）与 CSV 导出
 *       （{@code GET /api/products/export}，ADMIN）必须**能命中 draft 译文**——运营的复核流程是
 *       "机翻生成 draft → 在后台搜到该条 → 校对"，若只命中 reviewed，运营用 draft 译名搜不到
 *       刚生成的产品，功能就把自己的复核流程堵死了。</li>
 * </ul>
 *
 * <p><b>为什么用枚举而不是 boolean</b>：布尔参数在调用点读作
 * {@code searchProducts(kw, pageable, true)}，从签名看不出 {@code true} 是"含草稿"还是别的含义；
 * 枚举强制调用点**显式表态**，且日后新增范围时编译期就能找出所有需要处理的调用点。
 *
 * <p><b>本枚举不承担鉴权</b>：谁能调用管理端端点由 {@code SecurityConfig} 决定
 * （{@code /api/products/admin/**} 需 ADMIN）。本枚举只决定"查到什么"，不决定"谁可以查"。
 * 把两者混为一谈，会让"公开端点误传 {@link #ADMIN}"退化成一个**静默的越权泄漏**——
 * 因此每个调用点都必须按端点公开性显式写出 scope。
 */
public enum ProductSearchScope {

    /** 公开可见范围：只命中已校对（reviewed）译文。 */
    PUBLIC,

    /** 管理/运营可见范围：同时命中 draft 译文（后台列表、CSV 导出）。 */
    ADMIN
}
