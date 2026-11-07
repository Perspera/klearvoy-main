/**
 * 公开列表翻页。单页大小与后端 {@code QueryGuard.MAX_SIZE} 对齐。
 *
 * 再把 size 调大也没用：后端会把它夹回 500，多出来的行不会出现在这一页里，
 * 而且接口不会报错。要拿全量只能按这个上限翻页。
 */
export const QUERY_GUARD_MAX_SIZE = 500;

/**
 * 防空转：后端若每页都返回满页，没有这个上限就会一直请求下去。
 *
 * 页号是 0 起，这里最多请求到 199。必须低于后端 `QueryGuard.MAX_PAGE`（当前 10000）：
 * 超过之后多出来的请求会被夹成同一页，循环会把那一页再拼进去。
 *
 * KV-22：40 页 × 500 = 2 万条的上限对 sitemap 太近，提高到 200 页（10 万条）；
 * 仍是有界循环，触顶行为与之前一致（只取前 10 万条）。
 */
export const MAX_PUBLIC_LIST_PAGES = 200;

/**
 * 按 QueryGuard 单页上限把公开列表取完。
 *
 * `loadPage` 收到的 `size` 恒为 {@link QUERY_GUARD_MAX_SIZE}。返回 `null`、
 * 非数组或空数组表示这一页没有更多数据（请求失败也走这条，调用方自己决定怎么降级）。
 */
export async function collectPublicPages<T>(
  loadPage: (page: number, size: number) => Promise<readonly T[] | null | undefined>,
): Promise<T[]> {
  const out: T[] = [];
  for (let page = 0; page < MAX_PUBLIC_LIST_PAGES; page += 1) {
    const content = await loadPage(page, QUERY_GUARD_MAX_SIZE);
    if (!content || content.length === 0) break;
    out.push(...content);
    if (content.length < QUERY_GUARD_MAX_SIZE) break;
  }
  return out;
}
