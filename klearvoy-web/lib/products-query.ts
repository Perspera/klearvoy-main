/**
 * `/products` 服务端查询的**纯函数**：URL 参数 ↔ 后端 API 参数的解析与拼装。
 *
 * 为什么要单独一个模块：`app/products/page.tsx` 是服务端组件，负责"把 URL 翻译成后端请求"，
 * 而这段翻译里有几条**错了也不报错**的口径（页码越界、排序字段不在白名单、系列 slug 要解析成
 * seriesId、类目/风格系列用 code 要解析成 id、材质/表面处理/安装方式必须用代码、尺寸区间要收敛）。
 * 把它们抽成纯函数，就能用单测钉死，而不是靠读服务端组件去发现。
 *
 * 五条硬口径：
 * 1. **排序只能用白名单字段**（`createdAt` / `companyCode`）：名称在翻译表里，排不了；
 *    且后端 `SORTABLE_FIELDS` 之外的值会回退，前端传一个"看起来合理"的字段只会静默错序。
 * 2. **结构系列 URL 用 slug**（兼容旧的中文名），后端只认 `seriesId` → 必须解析（见 `resolveSeriesId`）。
 * 3. **类目/风格系列 URL 用 code**（语言无关、可读、可外链），后端只认 `categoryId`/`styleId`
 *    → 必须解析（见 `resolveDictId`）。
 * 4. **材质/表面处理/安装方式用 code 且**支持多值（URL 里逗号分隔或重复参数）→ 用 `parseCodeList`
 *    解析、`filterKnownCodes` 校验，发往后端时展开成**重复参数**（设计 §8.5）。
 * 5. **页码 URL 1 起、后端 0 起**，转换**只在 `buildProductsApiPath`**（全链路唯一）。
 *
 * 本模块不 import 任何服务端专用模块（`next/headers` 等），客户端组件也可安全引用其中的常量
 * （`PRODUCTS_PAGE_SIZE` / `PRODUCT_SORT_OPTIONS`）。
 */

import { findSeriesByKey, type SeriesItem } from './catalog';

/**
 * 列表页每页条数。
 *
 * 取 12：与网格列数对齐（`lg` 起两列、移动端一列，12 是两列与三列都能整除的最小公约数），
 * 避免最后一页只剩一两张卡。**集中定义**：分页组件、页码换算、后端请求三处必须同值——
 * 散成字面量后，改了 size 忘改页码换算就会出现"翻页跳过一段"这种静默漏数据。
 */
export const PRODUCTS_PAGE_SIZE = 12;

/** 排序项：`value` 是 URL 里的键（稳定、语言无关），`sortBy`/`sortDir` 是后端白名单字段。 */
export interface ProductSortOption {
  value: string;
  sortBy: 'createdAt' | 'updatedAt' | 'companyCode';
  sortDir: 'asc' | 'desc';
}

/**
 * 排序白名单——**只能给"最新"与"编码"两类**。
 *
 * 刻意**不做"按名称排序"**：名称已迁到 `product_translations`（一行一语言），
 * 后端 `SORTABLE_FIELDS` 里没有、也不该有 `name`——加它会让排序落到不存在的属性上，
 * 要么 500、要么静默错序。这一组必须与后端 `ProductController#SORTABLE_FIELDS` 对齐。
 */
export const PRODUCT_SORT_OPTIONS: readonly ProductSortOption[] = [
  { value: 'newest', sortBy: 'createdAt', sortDir: 'desc' },
  { value: 'code', sortBy: 'companyCode', sortDir: 'asc' },
];

/** 默认排序项（URL 里 `?sort=` 缺省时用它）。 */
export const DEFAULT_PRODUCT_SORT = PRODUCT_SORT_OPTIONS[0].value;

/** URL 里的排序键 → 排序项；非法/缺失一律回默认（与后端"非法值回退 createdAt"同取向）。 */
export function resolveProductSort(value: string | null | undefined): ProductSortOption {
  return PRODUCT_SORT_OPTIONS.find((option) => option.value === value) ?? PRODUCT_SORT_OPTIONS[0];
}

/** Next 的 searchParams 里单个键可能是数组（`?page=1&page=2`）——取首个，其余忽略。 */
function firstParam(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

/**
 * `?page=` → **1 起**的页码（人读的页码；缺省/非法一律收敛到第 1 页）。
 *
 * URL 里用 1 起：`?page=2` 就是第二页（与访客直觉一致），第 1 页省略成裸 `/products`。
 * 只有**发往后端时**才转成 Spring `Pageable` 的 0 起 index（见 `buildProductsApiPath`）——
 * 转换点全链路只有这一处，避免 0/1 混用导致"翻页跳一段"这种静默漏数据。
 *
 * 非法（非数字、非正数、小数）一律收敛到 1：分页参数是外部输入，直接 `parseInt` 得到 `NaN`
 * 会让 `PageRequest.of(NaN, …)` 抛错（后端 500）。这里"坏了当第一页"而不是"报错"，
 * 与后端 `QueryGuard.page` 同取向。
 */
export function parsePageParam(value: string | string[] | undefined): number {
  const raw = firstParam(value);
  if (raw === null) return 1;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return 1;
  return parsed;
}

/**
 * 多值代码参数解析：**逗号分隔与重复参数两种写法都认**（设计 §8.5）。
 *
 * - 重复参数：Next 把 `?material=AL&material=ST` 解析成 `['AL','ST']`；
 * - 逗号分隔：`?material=AL,ST` 解析成 `'AL,ST'`，这里按 `,` 拆开。
 *
 * 逐项 trim、丢弃空项、**按首次出现去重**（保持顺序）。空结果 = 该维度不筛。
 * 去重很重要：脏 URL（`?material=AL,AL`）若不去重，会拼出重复的后端参数，
 * 虽然语义等价但会让"同一状态产出的 URL"不唯一。
 */
export function parseCodeList(value: string | string[] | undefined): string[] {
  const raw = Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];
  const out: string[] = [];
  for (const item of raw) {
    for (const part of String(item).split(',')) {
      const code = part.trim();
      if (code !== '' && !out.includes(code)) out.push(code);
    }
  }
  return out;
}

/**
 * 尺寸区间端点（`sizeMin` / `sizeMax`，单位 mm）→ 非负有限数，否则 `null`。
 *
 * 用 `Number()`（不是 `parseInt`）以保留小数（`14.5` 这种厚度/宽度在源数据里真实存在）。
 * 非数字 / 负数 / 空串 → `null` = 该端点不生效（而不是 400）。
 */
export function parseSizeParam(value: string | string[] | undefined): number | null {
  const raw = firstParam(value);
  if (raw === null || raw.trim() === '') return null;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
}

/** `/products` 的 URL 参数解析结果（服务端组件用它决定后端请求）。 */
export interface ProductQuery {
  /** 页码（**1 起**；URL 缺省/非法时为 1）。发往后端时由 `buildProductsApiPath` 转成 0 起 index。 */
  page: number;
  /** 关键字（已 trim，可能为空串 = 不筛）。 */
  search: string;
  /** 结构系列 URL 键（slug 或旧中文名）；未给为 null。 */
  seriesSlug: string | null;
  /** 类目代码（如 `HANDLE`）；未给为 null。 */
  categoryCode: string | null;
  /** 风格系列代码（如 `MODERN_MINIMAL`）；未给为 null。 */
  styleCode: string | null;
  /** 材质代码列表（多值）；空数组 = 不筛。 */
  materialCodes: string[];
  /** 表面处理/颜色代码列表（多值）；空数组 = 不筛。 */
  finishCodes: string[];
  /** 安装方式代码列表（多值）；空数组 = 不筛。 */
  installCodes: string[];
  /** 尺寸下界（mm）；未给为 null。 */
  sizeMin: number | null;
  /** 尺寸上界（mm）；未给为 null。 */
  sizeMax: number | null;
  /** 已解析的排序项。 */
  sort: ProductSortOption;
}

/** 从 Next 的 `searchParams` 解析出类型化的查询（各字段都做了"坏输入收敛到默认"）。 */
export function parseProductQuery(
  params: Record<string, string | string[] | undefined>
): ProductQuery {
  const search = (firstParam(params.search) ?? '').trim();
  const seriesSlug = (firstParam(params.series) ?? '').trim() || null;
  const categoryCode = (firstParam(params.category) ?? '').trim() || null;
  const styleCode = (firstParam(params.style) ?? '').trim() || null;
  return {
    page: parsePageParam(params.page),
    search,
    seriesSlug,
    categoryCode,
    styleCode,
    materialCodes: parseCodeList(params.material),
    finishCodes: parseCodeList(params.finish),
    installCodes: parseCodeList(params.install),
    sizeMin: parseSizeParam(params.sizeMin),
    sizeMax: parseSizeParam(params.sizeMax),
    sort: resolveProductSort(firstParam(params.sort)),
  };
}

/**
 * 系列 URL 键 → 后端 `seriesId`。
 *
 * URL 用 **slug**（各语言一致，旧链接可能是中文系列名），后端只认 `seriesId`——所以列表页
 * 必须查一次系列字典把它解析出来。匹配口径复用 `findSeriesByKey`（与系列落地页
 * `/series/<key>` **同一处**），否则会出现"系列页点得进去、列表页筛不出来"。
 *
 * 解析不到（脏 URL / 已删系列）返回 `null` = 不按系列筛（显示全量），而不是传一个不存在的 id
 * 得到空列表——与旧客户端"初值必须命中真实数据才采用"的取向一致，老链接不会突然变空。
 */
export function resolveSeriesId(series: readonly SeriesItem[], seriesSlug: string | null): number | null {
  if (!seriesSlug) return null;
  const found = findSeriesByKey(series, seriesSlug);
  return found ? found.id : null;
}

/**
 * 类目/风格系列代码 → 后端 id（`categoryId` / `styleId`）。
 *
 * URL 用 **code**（语言无关业务键），后端只认 id——与 `resolveSeriesId` 同范式。
 * 解析不到返回 `null` = 不按该维度筛（脏 URL 不产生空列表）。**不做大小写归一**：
 * 代码是外部可见的标识，静默把 `handle` 认成 `HANDLE` 会掩盖"链接拼错了"。
 */
export function resolveDictId(
  dict: readonly { id: number; code: string }[],
  code: string | null
): number | null {
  if (!code) return null;
  const found = dict.find((entry) => entry.code === code);
  return found ? found.id : null;
}

/**
 * 只保留**字典里真实存在**的代码（多值维度用）。
 *
 * 与 `resolveSeriesId` / `resolveDictId` 同取向：脏 URL 里不存在的代码直接丢弃（显示全量），
 * 而不是原样发给后端得到一个空列表。保持传入顺序、去重。
 */
export function filterKnownCodes(
  dict: readonly { code: string }[],
  codes: readonly string[]
): string[] {
  const known = new Set(dict.map((entry) => entry.code));
  const out: string[] = [];
  for (const code of codes) {
    if (known.has(code) && !out.includes(code)) out.push(code);
  }
  return out;
}

/** `Number.isFinite` 的类型收窄（`null` / `undefined` / `NaN` 一律 false）。 */
function isFiniteNumber(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** 把多值维度按**重复参数**追加到 URLSearchParams（Spring `List<String>` 绑定）。 */
function appendMulti(params: URLSearchParams, name: string, values: readonly string[] | null | undefined): void {
  if (!values) return;
  for (const value of values) {
    const trimmed = value.trim();
    if (trimmed !== '') params.append(name, trimmed);
  }
}

/**
 * 拼 `/api/products` 请求路径（**服务端**用 `fetchApi` 发；本函数只产路径，不发请求）。
 *
 * `page` 收的是**1 起**的页码（与 `ProductQuery.page` 同口径）；后端 Spring `Pageable`
 * 是 0 起，故这里减 1 —— **全链路唯一**的 0/1 转换点。非法页码（NaN）兜底成第 1 页。
 *
 * 参数名与后端 `ProductController#getAllProducts` **逐字对齐**：
 * `search` / `categoryId` / `styleId` / `seriesId` / `materialCodes` / `finishCodes` /
 * `installCodes` / `sizeMin` / `sizeMax`（+ 分页与排序）。多值维度展开成重复参数。
 */
export function buildProductsApiPath(input: {
  page: number;
  search?: string | null;
  categoryId?: number | null;
  styleId?: number | null;
  seriesId?: number | null;
  materialCodes?: readonly string[] | null;
  finishCodes?: readonly string[] | null;
  installCodes?: readonly string[] | null;
  sizeMin?: number | null;
  sizeMax?: number | null;
  sortBy: string;
  sortDir: string;
}): string {
  const params = new URLSearchParams();
  const pageIndex = Number.isFinite(input.page) ? Math.max(0, Math.floor(input.page) - 1) : 0;
  params.set('page', String(pageIndex));
  params.set('size', String(PRODUCTS_PAGE_SIZE));

  const search = (input.search ?? '').trim();
  if (search) params.set('search', search);
  if (isFiniteNumber(input.categoryId)) params.set('categoryId', String(input.categoryId));
  if (isFiniteNumber(input.styleId)) params.set('styleId', String(input.styleId));
  if (isFiniteNumber(input.seriesId)) params.set('seriesId', String(input.seriesId));
  appendMulti(params, 'materialCodes', input.materialCodes);
  appendMulti(params, 'finishCodes', input.finishCodes);
  appendMulti(params, 'installCodes', input.installCodes);
  if (isFiniteNumber(input.sizeMin)) params.set('sizeMin', String(input.sizeMin));
  if (isFiniteNumber(input.sizeMax)) params.set('sizeMax', String(input.sizeMax));
  params.set('sortBy', input.sortBy);
  params.set('sortDir', input.sortDir);
  return `/api/products?${params.toString()}`;
}
