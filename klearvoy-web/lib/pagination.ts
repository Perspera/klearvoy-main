/**
 * 分页 URL 参数的**共享**解析口径。
 *
 * 为什么抽出来：`/products`、`/cases`、`/news` 三个公开列表页都从 URL 的 `?page=` 取页码，
 * 口径必须**完全一致**（1 起、非法收敛到 1、数组取首个）——三处各写一份必然漂移，
 * 而漂移的表现是"某个页面的第 2 页跳到别处"这种静默错误。
 *
 * 本模块不 import 任何服务端专用模块，客户端组件可安全引用。
 */

/** Next 的 searchParams 里单个键可能是数组（`?page=1&page=2`）——取首个，其余忽略。 */
export function firstParam(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

/**
 * `?page=` → **1 起**的页码（人读的页码；缺省/非法一律收敛到第 1 页）。
 *
 * URL 里用 1 起：`?page=2` 就是第二页（与访客直觉一致），第 1 页省略成裸路径。
 * 只有**发往后端时**才转成 Spring `Pageable` 的 0 起 index —— 转换点全链路只有一处
 * （各页的 `build*ApiPath`），避免 0/1 混用导致"翻页跳一段"这种静默漏数据。
 *
 * 非法（非数字、非正数、空串）一律收敛到 1：分页参数是外部输入，直接 `parseInt` 得到 `NaN`
 * 会让 `PageRequest.of(NaN, …)` 抛错（后端 500）。这里"坏了当第一页"而不是"报错"，
 * 与后端 `QueryGuard.page` 同取向。
 *
 * ⚠️ **小数按 `parseInt` 截断**（`?page=2.5` → 第 2 页），**不是**收敛到 1 ——
 * 原注释写成"小数也收敛到 1"是错的（2026-10-07 实测更正），行为一直是截断。
 */
export function parsePageParam(value: string | string[] | undefined): number {
  const raw = firstParam(value);
  if (raw === null) return 1;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return 1;
  return parsed;
}
