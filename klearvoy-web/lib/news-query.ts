/**
 * `/news` 服务端查询的纯函数：URL 参数 ↔ 后端 API 参数 ↔ 站内链接。
 *
 * 与 `lib/cases-query.ts` / `lib/products-query.ts` 同范式（抽纯函数 → 单测钉住口径）。
 * 三条硬口径同前：页码 1 起只在 `buildNewsApiPath` 转换、分类用代码不做前端校验、
 * 每页条数集中定义。
 */

import { firstParam, parsePageParam } from './pagination';

/**
 * 列表页每页条数。取 12：与网格列数对齐（`lg` 起两列）。
 * ⚠️ 与 `/cases` 同值，但**各自独立定义** —— 新闻页有精选位、案例页没有，
 * 将来调其中一个不该被另一个绑住。
 */
export const NEWS_PAGE_SIZE = 12;

/** `/news` 的 URL 参数解析结果。 */
export interface NewsQuery {
  /** 页码（**1 起**；URL 缺省/非法时为 1）。 */
  page: number;
  /** 分类代码；未给为 null。 */
  category: string | null;
}

/** 从 Next 的 `searchParams` 解析出类型化的查询。 */
export function parseNewsQuery(params: Record<string, string | string[] | undefined>): NewsQuery {
  return {
    page: parsePageParam(params.page),
    category: (firstParam(params.category) ?? '').trim() || null,
  };
}

/**
 * 拼 `/api/public/news` 请求路径（**服务端**用 `fetchApi` 发；本函数只产路径，不发请求）。
 *
 * `page` 收的是**1 起**的页码；后端 Spring `Pageable` 是 0 起，故这里减 1 ——
 * **全链路唯一**的 0/1 转换点。
 */
export function buildNewsApiPath(input: { page: number; category?: string | null }): string {
  const params = new URLSearchParams();
  const pageIndex = Number.isFinite(input.page) ? Math.max(0, Math.floor(input.page) - 1) : 0;
  params.set('page', String(pageIndex));
  params.set('size', String(NEWS_PAGE_SIZE));
  const category = (input.category ?? '').trim();
  if (category) params.set('category', category);
  return `/api/public/news?${params.toString()}`;
}

/**
 * 拼站内链接（筛选 chip 与翻页链接共用，**唯一**的地址构造点）。
 * 第 1 页省略 `page`（与 `/cases`、`/products` 同口径）。
 */
export function newsFilterPath(filter: { category?: string | null; page?: number | null } = {}): string {
  const params = new URLSearchParams();
  const category = (filter.category ?? '').trim();
  if (category) params.set('category', category);
  if (typeof filter.page === 'number' && Number.isFinite(filter.page) && filter.page > 1) {
    params.set('page', String(Math.floor(filter.page)));
  }
  const qs = params.toString();
  return qs ? `/news?${qs}` : '/news';
}
