import { fetchApi } from '@/lib/server-api';

/**
 * 导航要不要把案例 / 新闻收起来，只看公开列表有没有条目。
 *
 * 返回值：
 * - `true` / `false`：接口明确给了总数或当前页内容；
 * - `null`：认不出的载荷。调用方应**照常展示**链接，避免接口抖动时把有内容的栏目藏掉。
 */
export function publishedFromPage(data: unknown): boolean | null {
  if (!data || typeof data !== 'object') return null;
  const page = data as { totalElements?: unknown; content?: unknown };
  if (typeof page.totalElements === 'number' && Number.isFinite(page.totalElements)) {
    return page.totalElements > 0;
  }
  if (Array.isArray(page.content)) return page.content.length > 0;
  return null;
}

/**
 * 公开列表是否至少有一条。失败、超时、非 2xx 都当作「有」（不藏链接）。
 *
 * 超时单独收短：这个探测挂在根布局上，后端没起来时不能按取数默认的 10 秒把每个页面拖住。
 * 60 秒再验证：空栏目不会在同一分钟里被发布很多次，也不必每次导航都打一次列表。
 */
export async function sectionHasPublished(path: string): Promise<boolean> {
  try {
    const res = await fetchApi(path, {
      signal: AbortSignal.timeout(800),
      next: { revalidate: 60 },
    });
    if (!res.ok) return true;
    const json = (await res.json()) as { success?: boolean; data?: unknown };
    if (!json?.success) return true;
    const known = publishedFromPage(json.data);
    return known === null ? true : known;
  } catch {
    return true;
  }
}
