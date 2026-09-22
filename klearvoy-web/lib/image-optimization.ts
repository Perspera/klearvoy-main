/**
 * OP-67 的图片优化单一开关与判断函数。
 *
 * **为什么要有这个模块**：远程产品图 / 案例图现在**一律**走 `unoptimized`（Next 原样拉原图、
 * 不做尺寸/格式重编码），首屏 LCP 有优化空间。但"要不要开优化"这个结论**必须等预发环境的
 * 受控 A/B**——Next 抓远程图的超时是**硬编码 7s、不可配**的（`next.config.ts` 改不动它），
 * OSS 偶发慢于 7s 时，"开启优化"反而比"直连原图"更慢。也就是说本机读到的绝对时间在这里
 * **不可用**，只能靠预发对照。
 *
 * **为什么要收敛成一个开关**：在此之前，"远程图就跳过优化"这个判断散落在 4 个文件、共 5 个
 * 调用点里，各写一遍 `src.startsWith('http')`。手写 4 处的问题不是啰嗦——做 A/B 时得同时改
 * 4 个地方，**漏改一处就会让对照组与实验组混在一起，结论失真**。所以这里把它收敛成
 * "一个开关 + 一个判断函数"：要做 A/B，只改 `UNOPTIMIZE_REMOTE_IMAGES` 这一处即可。
 *
 * **为什么默认仍是 `true`**：默认值必须与收敛前**逐字等价**——即远程图仍走 `unoptimized`。
 * 这不是"已选定的最优策略"，而是"尚未有受控测量时的现状"；等预发 A/B 出结论后再决定是否翻转。
 *
 * 本模块是常量 + 纯函数，无副作用，可被客户端组件与服务端组件共用。
 */

/** OP-67 的单一开关：远程图（OSS）是否跳过 Next 图片优化。改这一处即可做 A/B。 */
export const UNOPTIMIZE_REMOTE_IMAGES = true;

/**
 * 远程图（`http` / `https` 开头）判断。本地 `/assets` 图返回 `false`。
 *
 * `undefined` / `null` / `''` 一律返回 `false`——`ProductShowcase` 此前用 `(group.image || '')`
 * 手动防的正是这一档空值，收敛后由本函数统一兜底，调用点不必再自己写 `|| ''`。
 */
export function isRemoteImage(src?: string | null): boolean {
  return typeof src === 'string' && src.startsWith('http');
}

/**
 * 该图是否应传 `unoptimized={true}`。
 *
 * = 开关打开 && 是远程图。开关关闭时恒为 `false`（即所有图都交给 Next 优化）。
 */
export function unoptimizeImage(src?: string | null): boolean {
  return UNOPTIMIZE_REMOTE_IMAGES && isRemoteImage(src);
}
