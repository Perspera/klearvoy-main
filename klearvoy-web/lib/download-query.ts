/**
 * `/download` 的 URL 查询纯函数：URL ↔ 筛选状态 ↔ 站内链接。
 *
 * 为什么单独一个模块：DownloadClient 此前用 useState 管分类与搜索，是四个列表页里
 * 唯一筛选不入 URL 的——刷新丢失、后退不撤销、链接不可分享，与 products/cases/news
 * 的「URL 是唯一状态源」口径背离。抽成纯函数后，非法 category 归一与地址构造都能单测钉死。
 *
 * 注意这里**没有后端 API 路径**：download 资源是前端静态数组（`DownloadClient` 的 `resources`），
 * 统一的是状态载体，不是数据来源。也正因为如此，`parseDownloadQuery` 只做白名单归一，
 * 不做"代码是否存在"的后端校验——白名单外的 category 收敛为 all（显示全部），
 * 而不是把脏 URL 当成"某个分类"渲染一个空列表。
 *
 * 本模块不 import 任何 Next 服务端专用模块，客户端组件可安全引用。
 */

import { firstParam } from './pagination';

/** 有资料的类别。'all' 不是资料类别，只是筛选态，因此不在这张白名单里。 */
export const DOWNLOAD_CATEGORIES = ['catalog', 'specsheet', 'guide', 'brochure', 'video'] as const;
export type ResourceCategory = (typeof DOWNLOAD_CATEGORIES)[number];

/** 筛选值的合法集合：'all' 表示不过滤。 */
export type DownloadCategoryFilter = ResourceCategory | 'all';

/** `/download` 的 URL 参数解析结果。 */
export interface DownloadQuery {
  /** 当前分类；缺省/非法为 'all'。 */
  category: DownloadCategoryFilter;
  /** 搜索词（已 trim）；缺省为空串。 */
  q: string;
}

/** URL 值是否是一个合法资料类别（语言无关，可外链）。 */
export function isDownloadCategory(value: string): value is ResourceCategory {
  return (DOWNLOAD_CATEGORIES as readonly string[]).includes(value);
}

/** 从 Next 的 `searchParams` 解析出类型化的查询。 */
export function parseDownloadQuery(params: Record<string, string | string[] | undefined>): DownloadQuery {
  const rawCategory = (firstParam(params.category) ?? '').trim();
  return {
    category: isDownloadCategory(rawCategory) ? rawCategory : 'all',
    q: (firstParam(params.q) ?? '').trim(),
  };
}

/**
 * 拼站内链接（分类 chip 与「查看全部」共用，唯一的地址构造点）。
 *
 * 第 1 页口径同 cases/products：默认态省略参数，保持 `/download` 与
 * `/download?category=all&q=` 不产生两个等价地址（canonical 与后退都会不确定）。
 */
export function downloadFilterPath(filter: { category?: DownloadCategoryFilter | null; q?: string | null } = {}): string {
  const params = new URLSearchParams();
  const category = (filter.category ?? '').trim();
  if (isDownloadCategory(category)) params.set('category', category);
  const q = (filter.q ?? '').trim();
  if (q) params.set('q', q);
  const qs = params.toString();
  return qs ? `/download?${qs}` : '/download';
}
