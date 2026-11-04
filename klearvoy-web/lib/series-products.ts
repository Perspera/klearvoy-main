/**
 * `/series/<key>` 产品列表的纯函数：URL 页码 ↔ 后端 `GET /api/products?seriesId=`。
 *
 * 与 `/products`、`/cases`、`/news` 同一口径（页码 1 起只在这里转成 0 起、每页条数集中定义、
 * 第 1 页省略 `page`）。系列页此前按 QueryGuard 上限把各页拼成一份全量——件数能对上，
 * 但没有页码，也不读 `totalElements` / `totalPages`。单页一旦短于请求的 size（后端把过大
 * size 夹紧时就是这样），循环会停在第一截，后面的产品不再出现。
 *
 * 页大小不从 URL 读：和另外三个公开列表一样，调用方改不了 size，也就发不出 `size=1000000`。
 * 后端仍用 `QueryGuard` 再夹一次（负数页码落到 0，超过绝对上限的页号落到上限，size 落到 `[1, 500]`）。
 */

import { parsePageParam } from './pagination';

/**
 * 系列页每页条数。
 *
 * 取 12：与产品竖卡网格对齐（`lg` 起 3 列，12 能整除）。**不要**用 QueryGuard 的单页上限
 * 500——那是 sitemap / 目录这类全量读者的上限，不是一屏卡片的页大小。
 */
export const SERIES_PAGE_SIZE = 12;

/**
 * 拼 `GET /api/products?seriesId=`（服务端用 `fetchApi` 发；本函数只产路径）。
 *
 * `page` 收 **1 起**页码。后端 Spring `Pageable` 是 0 起，减 1 只发生在这里。
 * 非法页码（非数字、非正数、NaN）落到第 1 页，不把 NaN 发给后端。
 */
export function buildSeriesProductsApiPath(seriesId: number, page: number): string {
  const pageIndex = Number.isFinite(page) ? Math.max(0, Math.floor(page) - 1) : 0;
  const params = new URLSearchParams();
  params.set('seriesId', String(seriesId));
  params.set('page', String(pageIndex));
  params.set('size', String(SERIES_PAGE_SIZE));
  return `/api/products?${params.toString()}`;
}

/**
 * 系列页站内链接。第 1 页是裸路径，避免「同一页两个地址」。
 * `key` 是系列自己的 URL 键（slug 优先），这里负责编码。
 */
export function seriesPageHref(key: string, page: number): string {
  const base = `/series/${encodeURIComponent(key)}`;
  if (!Number.isFinite(page) || page <= 1) return base;
  return `${base}?page=${Math.floor(page)}`;
}

/**
 * 越过末页时纠正到的页码（1 起）。
 *
 * 后端不按总页数夹页号：低于绝对上限的越界请求返回空 `content`，`number` 回显请求值。
 * `totalPages === 0`（这个系列没有产品）不跳，否则空列表会把自己重定向走。
 * 未越界返回 null。
 */
export function seriesPageOverflowTarget(page: number, totalPages: number): number | null {
  if (!Number.isFinite(totalPages) || totalPages <= 0) return null;
  if (!Number.isFinite(page) || page <= totalPages) return null;
  return totalPages;
}

export { parsePageParam };
