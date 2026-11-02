/**
 * 公开列表翻页。单页大小与后端 {@code QueryGuard.MAX_SIZE} 对齐。
 *
 * 再把 size 调大也没用：后端会把它夹回 500，多出来的行不会出现在这一页里，
 * 而且接口不会报错。要拿全量只能按这个上限翻页。
 */
export const QUERY_GUARD_MAX_SIZE = 500;

/** 防空转：后端若每页都返回满页，没有这个上限就会一直请求下去。 */
export const MAX_PUBLIC_LIST_PAGES = 40;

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

type PagedContent<T> = { content?: T[] | null };

/**
 * 系列落地页的产品列表：`GET /api/products?seriesId=`。
 *
 * 页码和页大小走 {@link collectPublicPages}，不把未收敛的 size 发给后端。
 */
export async function loadSeriesProducts<T>(
  seriesId: number,
  fetchJson: (path: string) => Promise<PagedContent<T> | null>,
): Promise<T[]> {
  return collectPublicPages(async (page, size) => {
    const data = await fetchJson(
      `/api/products?seriesId=${seriesId}&page=${page}&size=${size}`,
    );
    return Array.isArray(data?.content) ? data.content : null;
  });
}
