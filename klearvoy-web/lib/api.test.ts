// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ensureClientI18n } from '../i18n';
import en from '../i18n/locales/en';

/**
 * `lib/api.ts` 的传输层（本轮回归）。
 *
 * 这个文件（1066 行、全站唯一出口）此前**没有任何专门测试**：`api-contract.test.ts`
 * 只守「重新生成 == 入仓」的契约同步，`authMode.test.ts` 只测 28 行的模式判定。
 * 于是三条真正会伤到用户的链路全靠人眼：
 *
 * 1. **错误码 → 译文 → 后端 description → 兜底**的回落顺序（`handleResponse`）。
 *    这条链短一截，非中文界面就会漏出后端中文（`ErrorCode.getZh()`）。
 * 2. **开发跨端口模式的 Bearer 头**（`getHeaders`）。它是本机唯一能认证的通道，
 *    断了则所有本地请求 401。
 * 3. **`X-New-Token` 只在本地模式落 localStorage**（`handleResponse`）。生产同域
 *    由 httpOnly Cookie 续期；本地模式若漏写，用户会在 token 轮换后突然掉线。
 *
 * 这里用 `vi.stubEnv` 改 `NEXT_PUBLIC_API_URL` 来切换模式 —— `API_BASE_URL` 是
 * **模块加载时**读的常量，所以每例都要 `resetModules` 重新导入。
 */

const LOCAL_BASE = 'http://localhost:8080';

/** 重新导入 `lib/api.ts`，让它按当前 env 重新求值 `API_BASE_URL`。 */
async function loadApi() {
  vi.resetModules();
  return import('./api');
}

/** 造一个 fetch 返回值；`json()` 抛错代表响应体不是 JSON。 */
function jsonResponse(
  body: unknown,
  init: { ok?: boolean; status?: number; headers?: Record<string, string> } = {},
): Response {
  const { ok = true, status = ok ? 200 : 400, headers = {} } = init;
  return {
    ok,
    status,
    headers: new Headers(headers),
    json: async () => body,
  } as unknown as Response;
}

function brokenJsonResponse(init: { ok?: boolean; status?: number } = {}): Response {
  const { ok = true, status = ok ? 200 : 500 } = init;
  return {
    ok,
    status,
    headers: new Headers(),
    json: async () => {
      throw new SyntaxError('Unexpected token < in JSON');
    },
  } as unknown as Response;
}

beforeEach(() => {
  // 让 `translateErrorCode` 走真实语言包，而不是 i18next 未初始化时的键名回显。
  ensureClientI18n({ en: { translation: en } }, 'en');
  vi.stubEnv('NEXT_PUBLIC_API_URL', LOCAL_BASE);
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('开发跨端口模式：Bearer 头与 token 落盘', () => {
  it('有 authToken 时带 Authorization: Bearer', async () => {
    localStorage.setItem('authToken', 'tok-abc');
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ success: true, data: { id: 1 } }));
    vi.stubGlobal('fetch', fetchMock);

    const { apiClient } = await loadApi();
    await apiClient.getCurrentUser();

    const [, init] = fetchMock.mock.calls[0]!;
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok-abc');
  });

  it('没有 authToken 时不带 Authorization（而不是带 "Bearer null"）', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ success: true, data: null }));
    vi.stubGlobal('fetch', fetchMock);

    const { apiClient } = await loadApi();
    await apiClient.getCurrentUser();

    const [, init] = fetchMock.mock.calls[0]!;
    expect(init.headers).not.toHaveProperty('Authorization');
  });

  it('始终带 credentials: include（Cookie 认证与跨端口共用一条通道）', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ success: true, data: null }));
    vi.stubGlobal('fetch', fetchMock);

    const { apiClient } = await loadApi();
    await apiClient.getCurrentUser();

    const [, init] = fetchMock.mock.calls[0]!;
    expect(init.credentials).toBe('include');
  });

  it('X-New-Token 在本地模式写进 localStorage（否则续期后突然掉线）', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ success: true, data: null }, { headers: { 'X-New-Token': 'tok-new' } }));
    vi.stubGlobal('fetch', fetchMock);

    const { apiClient } = await loadApi();
    await apiClient.getCurrentUser();

    expect(localStorage.getItem('authToken')).toBe('tok-new');
  });
});

describe('生产同域模式：Cookie 认证，绝不碰 localStorage', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', '');
  });

  it('即使 localStorage 里有 authToken 也不发 Bearer（缩小 XSS 窃取面）', async () => {
    localStorage.setItem('authToken', 'should-not-be-used');
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ success: true, data: null }));
    vi.stubGlobal('fetch', fetchMock);

    const { apiClient } = await loadApi();
    await apiClient.getCurrentUser();

    const [, init] = fetchMock.mock.calls[0]!;
    expect(init.headers).not.toHaveProperty('Authorization');
  });

  it('X-New-Token 不落 localStorage（由服务端 Set-Cookie 续期）', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ success: true, data: null }, { headers: { 'X-New-Token': 'tok-new' } }));
    vi.stubGlobal('fetch', fetchMock);

    const { apiClient } = await loadApi();
    await apiClient.getCurrentUser();

    expect(localStorage.getItem('authToken')).toBeNull();
  });

  it('请求打到同域相对路径（不是别处的主机）', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ success: true, data: null }));
    vi.stubGlobal('fetch', fetchMock);

    const { apiClient } = await loadApi();
    await apiClient.getCurrentUser();

    expect(fetchMock.mock.calls[0]![0]).toBe('/api/auth/me');
  });
});

describe('handleResponse：错误信息回落链', () => {
  it('已知错误码用 i18n 译文（而不是把 code 或后端中文抛给用户）', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      jsonResponse({ message: 'INVALID_CREDENTIALS', description: '邮箱或密码错误' }, { ok: false, status: 401 }),
    ));

    const { apiClient } = await loadApi();
    await expect(apiClient.login({ email: 'a@b.c', password: 'x' })).rejects.toThrow(
      en.auth.errors.INVALID_CREDENTIALS,
    );
  });

  it('未知错误码回落到后端 description（上游 401/429 的自由文本靠这条）', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      jsonResponse({ message: 'SOME_UPSTREAM_CODE', description: '上游给的说明' }, { ok: false, status: 429 }),
    ));

    const { apiClient } = await loadApi();
    await expect(apiClient.getCurrentUser()).rejects.toThrow('上游给的说明');
  });

  it('既无译文也无 description 时回落到 message', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      jsonResponse({ message: '服务暂时不可用' }, { ok: false, status: 503 }),
    ));

    const { apiClient } = await loadApi();
    await expect(apiClient.getCurrentUser()).rejects.toThrow('服务暂时不可用');
  });

  it('三者全无时回落到 REQUEST_FAILED 译文（绝不抛空 message）', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({}, { ok: false, status: 500 })));

    const { apiClient } = await loadApi();
    await expect(apiClient.getCurrentUser()).rejects.toThrow(en.auth.errors.REQUEST_FAILED);
  });

  it('字段级校验错误逐个翻译（body.data 的 code 不裸奔到界面）', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      jsonResponse(
        { message: 'VALIDATION_ERROR', data: { email: 'EMAIL_INVALID', password: 'PASSWORD_TOO_SHORT' } },
        { ok: false, status: 400 },
      ),
    ));

    const { apiClient } = await loadApi();
    await expect(apiClient.register({ email: 'x', password: 'y', name: 'z' })).rejects.toThrow(
      en.auth.errors.VALIDATION_ERROR,
    );
  });

  it('响应体不是 JSON 时抛 INVALID_RESPONSE 译文（而不是 JSON 解析异常原文）', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(brokenJsonResponse({ ok: false, status: 500 })));

    const { apiClient } = await loadApi();
    await expect(apiClient.getCurrentUser()).rejects.toThrow(en.auth.errors.INVALID_RESPONSE);
  });

  it('成功响应原样返回（不被错误分支改动）', async () => {
    const payload = { success: true, data: { id: 7, email: 'a@b.c', name: 'n', role: 'ADMIN' } };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(payload)));

    const { apiClient } = await loadApi();
    await expect(apiClient.getCurrentUser()).resolves.toEqual(payload);
  });
});

describe('handleResponse：失败要带得出状态码（ApiError）', () => {
  /**
   * ⚠️ 为什么单独立一组：错误文案是**已翻译的短句**，里面没有、也不该有状态码。
   * 裸 `Error` 抛出去之后，`useAdminFetch` 只能统一显示"获取某某失败"——
   * 会话过期（401）与乐观锁冲突（409）在界面上完全同形，用户无从自助。
   * 这两条钉住"状态码真的带出来了"，而不是只钉住"文案对不对"。
   */
  it('JSON 错误体：status 与后端原始 code 都带出来（409 可判）', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      jsonResponse({ message: 'VERSION_REQUIRED' }, { ok: false, status: 409 }),
    ));

    const { apiClient, ApiError } = await loadApi();
    const err = await apiClient.getCurrentUser().catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ApiError);
    expect((err as InstanceType<typeof ApiError>).status).toBe(409);
    // code 保留**未翻译**的原始错误码：拿它做分支比比对文案可靠（译文改字就静默失效）
    expect((err as InstanceType<typeof ApiError>).code).toBe('VERSION_REQUIRED');
  });

  it('非 JSON 错误体（网关 HTML 页）：仍然带状态码，而不是丢成"未知失败"', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(brokenJsonResponse({ ok: false, status: 502 })));

    const { apiClient, ApiError } = await loadApi();
    const err = await apiClient.getCurrentUser().catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ApiError);
    expect((err as InstanceType<typeof ApiError>).status).toBe(502);
  });
});

describe('query 参数拼装', () => {
  it('category=all 不下发（"全部"是前端的空筛选，不是后端的分类值）', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ success: true, data: { content: [] } }));
    vi.stubGlobal('fetch', fetchMock);

    const { apiClient } = await loadApi();
    await apiClient.getProducts(0, 20, undefined, 'all');

    expect(String(fetchMock.mock.calls[0]![0])).not.toContain('category=');
  });

  it('真正的分类会下发，且 search/分页同在一串', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ success: true, data: { content: [] } }));
    vi.stubGlobal('fetch', fetchMock);

    const { apiClient } = await loadApi();
    await apiClient.getProducts(2, 5, 'closet', 'wardrobe');

    const url = String(fetchMock.mock.calls[0]![0]);
    expect(url).toContain('/api/products?');
    expect(url).toContain('page=2');
    expect(url).toContain('size=5');
    expect(url).toContain('search=closet');
    expect(url).toContain('category=wardrobe');
  });

  it('中文/特殊字符搜索词被正确编码（不拼出非法 URL）', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ success: true, data: { content: [] } }));
    vi.stubGlobal('fetch', fetchMock);

    const { apiClient } = await loadApi();
    await apiClient.getProducts(0, 20, '衣柜 & 门');

    const url = String(fetchMock.mock.calls[0]![0]);
    // URLSearchParams 把空格编成 '+'（application/x-www-form-urlencoded），不是 %20；
    // 关键是中文与 '&' 必须被转义，否则 '&' 会把搜索词截断成一个多余的参数。
    expect(url).toContain('search=%E8%A1%A3%E6%9F%9C');
    expect(url).toContain('%26');
    expect(url).not.toContain('衣柜');
    expect(url).not.toContain('search=衣柜 & 门');
  });
});

describe('产品回收站客户端', () => {
  const page = { success: true, data: { content: [], totalElements: 0, totalPages: 0 } };

  it('列出已删除产品走 GET /api/products/admin/deleted', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(page));
    vi.stubGlobal('fetch', fetchMock);

    const { apiClient } = await loadApi();
    await apiClient.getDeletedProducts(1, 10);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe(`${LOCAL_BASE}/api/products/admin/deleted?page=1&size=10`);
    expect(init.method).toBe('GET');
  });

  it('恢复走 POST /api/products/admin/{id}/restore', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ success: true, data: null }));
    vi.stubGlobal('fetch', fetchMock);

    const { apiClient } = await loadApi();
    await apiClient.restoreProduct(42);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe(`${LOCAL_BASE}/api/products/admin/42/restore`);
    expect(init.method).toBe('POST');
  });

  it('新闻已删除列表走 GET /api/admin/news/deleted，恢复走 POST restore', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(page));
    vi.stubGlobal('fetch', fetchMock);

    const { apiClient } = await loadApi();
    await apiClient.getDeletedNews(1, 10);
    await apiClient.restoreNews(42);

    expect(String(fetchMock.mock.calls[0]![0])).toBe(`${LOCAL_BASE}/api/admin/news/deleted?page=1&size=10`);
    expect(fetchMock.mock.calls[0]![1].method).toBe('GET');
    expect(String(fetchMock.mock.calls[1]![0])).toBe(`${LOCAL_BASE}/api/admin/news/42/restore`);
    expect(fetchMock.mock.calls[1]![1].method).toBe('POST');
  });

  it('案例已删除列表走 GET /api/admin/cases/deleted，恢复走 POST restore', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(page));
    vi.stubGlobal('fetch', fetchMock);

    const { apiClient } = await loadApi();
    await apiClient.getDeletedCases(1, 10);
    await apiClient.restoreCase(42);

    expect(String(fetchMock.mock.calls[0]![0])).toBe(`${LOCAL_BASE}/api/admin/cases/deleted?page=1&size=10`);
    expect(fetchMock.mock.calls[0]![1].method).toBe('GET');
    expect(String(fetchMock.mock.calls[1]![0])).toBe(`${LOCAL_BASE}/api/admin/cases/42/restore`);
    expect(fetchMock.mock.calls[1]![1].method).toBe('POST');
  });

  it('彻底清除带 confirm=true（后端拒绝不带确认的清除）', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ success: true, data: null }));
    vi.stubGlobal('fetch', fetchMock);

    const { apiClient } = await loadApi();
    await apiClient.purgeProduct(42);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe(`${LOCAL_BASE}/api/products/admin/42/purge?confirm=true`);
    expect(init.method).toBe('DELETE');
  });
});
