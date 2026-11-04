/**
 * 服务端取数的唯一入口。
 *
 * 为什么需要它：生产环境让**浏览器**走相对路径 `/api`（Nginx 同域反代，见
 * `docs/handbook/部署手顺.md` §7.1：`.env.production` 里 `NEXT_PUBLIC_API_URL=`
 * 留空，"IP/域名随便换都不用重构建"）。这对浏览器是正确的，但**服务端 `fetch()` 不接受相对 URL** ——
 * 实测 `fetch('/api/public/news')` 直接抛 `TypeError: Failed to parse URL from /api/public/news`。
 * 于是在"空 base"的生产构建下，/products、/products/[id]、/cases、/news 四个路由的**服务端取数全部失败**
 * （列表渲染错误态、详情页走 `notFound()`）。
 *
 * 修法：把两侧分开 —— 浏览器继续用相对路径（`lib/api.ts`，不动），服务端用绝对地址（本模块）。
 * 解析顺序：
 *   1. `INTERNAL_API_BASE`：服务端专用（没有 `NEXT_PUBLIC_` 前缀 → 不会被内联进客户端 bundle）；
 *   2. `NEXT_PUBLIC_API_URL`：本地开发是 `http://localhost:8080`，保留这条以维持现状；
 *   3. 兜底 `http://127.0.0.1:8080`：与部署手顺里 Nginx 的 `proxy_pass http://127.0.0.1:8080;`
 *      一致（后端与前端同机）。**若后端不在本机，必须显式设置 `INTERNAL_API_BASE`。**
 */

/** 兜底地址：Nginx 反代后端的地址（后端与前端同机时可直接用）。 */
const FALLBACK_BASE = 'http://127.0.0.1:8080';

/** 服务端取数超时（毫秒）。取数是"整页能不能出来"的前置，宁可失败也别把请求挂住。 */
export const SERVER_FETCH_TIMEOUT_MS = 10_000;

let warnedAboutFallback = false;

function normalize(value: string | undefined | null): string {
  return (value ?? '').trim().replace(/\/+$/, '');
}

/** 服务端用的 API 基地址（不含尾部斜杠）。 */
export function serverApiBase(): string {
  // 被客户端组件误引入时：浏览器端的正确做法是**相对路径**，这里退回相对路径并报错，
  // 既避免把内网地址打到浏览器上，又能让问题立刻可见（而不是静默去请求 127.0.0.1）。
  if (typeof window !== 'undefined') {
    console.error('[server-api] 本模块只能在服务端组件里使用；浏览器端请走 lib/api.ts 的相对路径。');
    return '';
  }

  const internal = normalize(process.env.INTERNAL_API_BASE);
  if (internal) return internal;

  const publicBase = normalize(process.env.NEXT_PUBLIC_API_URL);
  if (publicBase) return publicBase;

  // 只在生产环境提示一次：dev 下这是正常路径（.env.local 里 NEXT_PUBLIC_API_URL 是绝对地址）。
  if (process.env.NODE_ENV === 'production' && !warnedAboutFallback) {
    warnedAboutFallback = true;
    console.warn(
      `[server-api] 未设置 INTERNAL_API_BASE，且 NEXT_PUBLIC_API_URL 为空，服务端取数回落到 ${FALLBACK_BASE}。` +
        '若后端不在本机，请设置 INTERNAL_API_BASE。'
    );
  }

  return FALLBACK_BASE;
}

/** 拼服务端请求 URL；`path` 带不带前导斜杠都可以。 */
export function serverApiUrl(path: string): string {
  const suffix = path.startsWith('/') ? path : `/${path}`;
  return `${serverApiBase()}${suffix}`;
}

export interface ServerFetchInit extends Omit<RequestInit, 'headers' | 'cache'> {
  headers?: Record<string, string>;
  /** 默认 `no-store`（后台改内容前台立即生效）；确实需要别的缓存策略时必须显式传入。 */
  cache?: RequestCache;
  /**
   * Next.js 数据缓存。传入正数 `revalidate`（秒）或 `false`（长期缓存）时，
   * **不再**默认补 `cache: 'no-store'`。
   *
   * 两者一起出现时 Next 会把它们都丢掉，fetch 退回不缓存，路由段上的
   * `export const revalidate` 也随之失效。sitemap 这种允许滞后一小时的读走这里。
   */
  next?: {
    revalidate?: number | false;
    tags?: string[];
  };
}

/**
 * 正数 `revalidate` 或 `false`（长期缓存）才会启用数据缓存。
 * `0` 与缺省仍是「不要缓存」，继续走默认 `no-store`。
 */
function hasTimedRevalidate(next: { revalidate?: number | false } | undefined): boolean {
  const revalidate = next?.revalidate;
  return revalidate === false || (typeof revalidate === 'number' && revalidate > 0);
}

/**
 * 服务端 fetch：统一补上绝对地址、`Content-Type` 与超时。
 * 默认 `cache: 'no-store'`；调用方传入会启用数据缓存的 `next.revalidate` 时不再补，
 * 否则 no-store 会盖掉重新验证。超时被转换成一条能读懂的错误，交给调用方的 catch
 * （各页会落到"错误态 + 重试"）。
 */
export async function fetchApi(path: string, init: ServerFetchInit = {}): Promise<Response> {
  const { headers, signal, cache, next, ...rest } = init;
  const timeoutSignal = signal ?? AbortSignal.timeout(SERVER_FETCH_TIMEOUT_MS);
  const resolvedCache = cache ?? (hasTimedRevalidate(next) ? undefined : 'no-store');
  // `next` 不在 DOM 的 `RequestInit` 上（Next 运行时才认）。先收成变量再传给 fetch，
  // 避免对象字面量的多余属性检查把这个字段删掉。
  const requestInit: RequestInit & { next?: NonNullable<ServerFetchInit['next']> } = {
    ...rest,
    headers: { 'Content-Type': 'application/json', ...headers },
    signal: timeoutSignal,
  };
  if (next) requestInit.next = next;
  if (resolvedCache) requestInit.cache = resolvedCache;
  try {
    return await fetch(serverApiUrl(path), requestInit);
  } catch (err) {
    // 只把"我们自己加的"超时翻译成人话；调用方自带 signal 的取消原样抛出。
    if (!signal && err instanceof Error && err.name === 'TimeoutError') {
      throw new Error(`服务端取数超时（${SERVER_FETCH_TIMEOUT_MS / 1000}s）：${path}`);
    }
    throw err;
  }
}
