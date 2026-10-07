/**
 * `/cases` 服务端查询的纯函数：URL 参数 ↔ 后端 API 参数 ↔ 站内链接。
 *
 * 为什么要单独一个模块：`app/cases/page.tsx` 是服务端组件，负责"把 URL 翻译成后端请求"，
 * 而这段翻译里有几条**错了也不报错**的口径（页码越界、筛选地址不唯一、分页 size 与后端不一致）。
 * 抽成纯函数就能用单测钉死，而不是靠读服务端组件去发现。范式与 `lib/products-query.ts` 相同。
 *
 * 三条硬口径：
 * 1. 页码 URL **1 起**、后端 **0 起**，转换只在 `buildCasesApiPath`（全链路唯一）；
 * 2. 行业用**代码**（语言无关、可外链），**不在这里校验是否在清单内** —— 清单外的代码由后端
 *    返回空列表，而不是被前端静默改成"不筛"（后者会让脏 URL 看起来像没筛过）；
 * 3. 每页条数集中定义，分页组件 / 页码换算 / 后端请求三处必须同值。
 *
 * 本模块不 import 任何服务端专用模块（`next/headers` 等），客户端组件也可安全引用其中的常量。
 */

import { firstParam, parsePageParam } from './pagination';

/**
 * 列表页每页条数。取 12：与网格列数对齐（`lg` 起两列，12 是两列与三列都能整除的最小公约数）。
 * **集中定义**：分页组件、页码换算、后端请求三处必须同值 —— 散成字面量后，
 * 改了 size 忘改页码换算就会出现"翻页跳过一段"这种静默漏数据。
 */
export const CASES_PAGE_SIZE = 12;

/** `/cases` 的 URL 参数解析结果。 */
export interface CaseQuery {
  /** 页码（**1 起**；URL 缺省/非法时为 1）。 */
  page: number;
  /** 行业代码；未给为 null。 */
  sector: string | null;
}

/** 从 Next 的 `searchParams` 解析出类型化的查询。 */
export function parseCaseQuery(params: Record<string, string | string[] | undefined>): CaseQuery {
  return {
    page: parsePageParam(params.page),
    sector: (firstParam(params.sector) ?? '').trim() || null,
  };
}

/**
 * 拼 `/api/public/cases` 请求路径（**服务端**用 `fetchApi` 发；本函数只产路径，不发请求）。
 *
 * `page` 收的是**1 起**的页码；后端 Spring `Pageable` 是 0 起，故这里减 1 ——
 * **全链路唯一**的 0/1 转换点。非法页码兜底成第 1 页。
 */
export function buildCasesApiPath(input: { page: number; sector?: string | null }): string {
  const params = new URLSearchParams();
  const pageIndex = Number.isFinite(input.page) ? Math.max(0, Math.floor(input.page) - 1) : 0;
  params.set('page', String(pageIndex));
  params.set('size', String(CASES_PAGE_SIZE));
  const sector = (input.sector ?? '').trim();
  if (sector) params.set('sector', sector);
  return `/api/public/cases?${params.toString()}`;
}

/**
 * 拼站内链接（筛选 chip 与翻页链接共用，**唯一**的地址构造点）。
 *
 * **第 1 页省略 `page`**：否则同一状态会有 `/cases` 与 `/cases?page=1` 两个地址，
 * canonical 与"后退"都会变得不确定（与 `productsFilterPath` 同一条口径）。
 * 传 `page: null` 表示"回到第 1 页"（换筛选时用）。
 */
export function casesFilterPath(filter: { sector?: string | null; page?: number | null } = {}): string {
  const params = new URLSearchParams();
  const sector = (filter.sector ?? '').trim();
  if (sector) params.set('sector', sector);
  if (typeof filter.page === 'number' && Number.isFinite(filter.page) && filter.page > 1) {
    params.set('page', String(Math.floor(filter.page)));
  }
  const qs = params.toString();
  return qs ? `/cases?${qs}` : '/cases';
}
