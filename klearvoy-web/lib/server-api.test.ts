import { afterEach, describe, expect, it, vi } from 'vitest';
import { SERVER_FETCH_TIMEOUT_MS, fetchApi, serverApiBase, serverApiUrl } from './server-api';

/**
 * 服务端取数地址解析（本轮回归）。
 *
 * 守的是这条**真实事故**：生产构建里 `NEXT_PUBLIC_API_URL` 为空（相对路径给浏览器用），
 * 而服务端 `fetch()` 不接受相对 URL —— 四个动态路由的 SSR 全部失效。
 * 所以这里逐条钉住解析优先级与归一化，避免以后有人"顺手"改动它。
 */

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('serverApiBase（解析优先级）', () => {
  it('INTERNAL_API_BASE 优先于 NEXT_PUBLIC_API_URL', () => {
    vi.stubEnv('INTERNAL_API_BASE', 'http://10.0.0.5:8080');
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://www.klearvoy.com/api');
    expect(serverApiBase()).toBe('http://10.0.0.5:8080');
  });

  it('没有 INTERNAL_API_BASE 时用 NEXT_PUBLIC_API_URL（本地开发保持现状）', () => {
    vi.stubEnv('INTERNAL_API_BASE', '');
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://localhost:8080');
    expect(serverApiBase()).toBe('http://localhost:8080');
  });

  it('两者都为空/空白时回落到 127.0.0.1:8080（而不是空串 → 相对 URL 直接抛错）', () => {
    vi.stubEnv('INTERNAL_API_BASE', '');
    vi.stubEnv('NEXT_PUBLIC_API_URL', '');
    expect(serverApiBase()).toBe('http://127.0.0.1:8080');

    vi.stubEnv('INTERNAL_API_BASE', '   ');
    vi.stubEnv('NEXT_PUBLIC_API_URL', '  ');
    expect(serverApiBase()).toBe('http://127.0.0.1:8080');
  });

  it('绝不返回空串（空串正是"Failed to parse URL"的成因）', () => {
    vi.stubEnv('INTERNAL_API_BASE', '');
    vi.stubEnv('NEXT_PUBLIC_API_URL', '');
    expect(serverApiBase()).not.toBe('');
  });

  it('去掉尾部斜杠与首尾空白', () => {
    vi.stubEnv('INTERNAL_API_BASE', '  http://10.0.0.5:8080///  ');
    expect(serverApiBase()).toBe('http://10.0.0.5:8080');
  });
});

describe('serverApiUrl（拼接）', () => {
  it('path 带前导斜杠时不变形', () => {
    vi.stubEnv('INTERNAL_API_BASE', 'http://10.0.0.5:8080');
    expect(serverApiUrl('/api/public/news')).toBe('http://10.0.0.5:8080/api/public/news');
  });

  it('path 不带前导斜杠时补上（避免拼出 hostapi/...）', () => {
    vi.stubEnv('INTERNAL_API_BASE', 'http://10.0.0.5:8080');
    expect(serverApiUrl('api/products?page=0&size=500')).toBe('http://10.0.0.5:8080/api/products?page=0&size=500');
  });

  it('base 带尾斜杠与 path 带前导斜杠不会拼出双斜杠', () => {
    vi.stubEnv('INTERNAL_API_BASE', 'http://10.0.0.5:8080/');
    expect(serverApiUrl('/api/series')).toBe('http://10.0.0.5:8080/api/series');
  });
});

describe('误用在浏览器端时的行为', () => {
  it('退回相对路径（而不是把内网地址打到浏览器上），并报错提示', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('window', {});
    vi.stubEnv('INTERNAL_API_BASE', 'http://10.0.0.5:8080');
    expect(serverApiBase()).toBe('');
    expect(spy).toHaveBeenCalled();
  });
});

describe('超时常量', () => {
  it('是一个合理的正整数（页面取数不能无限期挂着）', () => {
    expect(SERVER_FETCH_TIMEOUT_MS).toBeGreaterThan(0);
    expect(Number.isInteger(SERVER_FETCH_TIMEOUT_MS)).toBe(true);
  });
});

describe('fetchApi 缓存', () => {
  type FetchInit = { cache?: string; next?: { revalidate?: number }; headers?: Record<string, string> };

  function stubFetch() {
    const fetchMock = vi.fn<(input: string, init?: FetchInit) => Promise<Response>>();
    fetchMock.mockResolvedValue(new Response('{}'));
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('INTERNAL_API_BASE', 'http://10.0.0.5:8080');
    return fetchMock;
  }

  function requestInit(fetchMock: ReturnType<typeof stubFetch>): FetchInit {
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const init = fetchMock.mock.calls[0]?.[1];
    expect(init).toBeDefined();
    if (!init) throw new Error('fetch 缺少 init');
    return init;
  }

  it('默认 cache 是 no-store（后台改内容前台立即生效）', async () => {
    const fetchMock = stubFetch();
    await fetchApi('/api/products?page=0&size=1');
    const init = requestInit(fetchMock);
    expect(init.cache).toBe('no-store');
    expect(init.next).toBeUndefined();
    expect(init.headers).toMatchObject({ 'Content-Type': 'application/json' });
  });

  it('传入 next.revalidate 时不再默认 no-store，否则 Next 会把两个值都丢掉', async () => {
    const fetchMock = stubFetch();
    await fetchApi('/api/series', { next: { revalidate: 3600 } });
    const init = requestInit(fetchMock);
    expect(init.cache).toBeUndefined();
    expect(init.next).toEqual({ revalidate: 3600 });
  });

  it('显式传入的 cache 原样交给 fetch', async () => {
    const fetchMock = stubFetch();
    await fetchApi('/api/series', { cache: 'force-cache' });
    const init = requestInit(fetchMock);
    expect(init.cache).toBe('force-cache');
  });
});
