// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import AdminTranslations, { describeError } from './page';

/**
 * 翻译管理页（B11 第 7 批）的行为守卫。
 *
 * 钉住四件"UI 上看得见、但很容易被静默做错"的事：
 * 1. `enabled=false` → 明确显示"机翻未配置"**且禁用生成按钮**（不让用户点了才吃 503）；
 * 2. 生成结果必须**完整展示** `skippedReviewed`（只报"成功"会让运营误以为全翻了）；
 * 3. 10 语言的覆盖 + 状态（已校对 / 草稿 / 未填写）真的按**数据口径**渲染出来；
 * 4. 错误路径 loud：503 / 409 各有可读文案，不是一律"操作失败"。
 *
 * 用 jsdom + mock 掉 `next/link` 与 `@/lib/api`：被测的是 DOM 结构与交互，不需要真后端。
 */

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

// 要改返回值的三个 mock 提到模块作用域（`vi.hoisted`）：`vi.mock` 的工厂会被提升到 import
// 之前执行，工厂里直接写 `vi.fn()` 就拿不到句柄。与本仓其余测试（app/login/page.test.tsx、
// app/register/page.test.tsx）同一写法。
//
// 这里刻意**不**用 `vi.mocked(apiClient.x)`：那会把真实签名装回来，于是每个
// `mockResolvedValue` 都必须凑齐契约里的全部字段（`message` 必填、`ProductResponse` 还要
// imagePath/createdAt/companyName 等十来个本用例根本不读的字段）。夹具是"喂给 UI 的输入"，
// 不是后端响应本身，凑齐契约只会让夹具随契约增字段而碎掉。
const {
  getTranslationProvidersMock,
  getAdminProductsMock,
  getNewsMock,
  getCasesMock,
  generateTranslationsMock,
  getTranslationConfigMock,
  updateTranslationConfigMock,
  testTranslationConfigMock,
} = vi.hoisted(() => ({
  getTranslationProvidersMock: vi.fn(),
  getAdminProductsMock: vi.fn(),
  getNewsMock: vi.fn(),
  getCasesMock: vi.fn(),
  generateTranslationsMock: vi.fn(),
  getTranslationConfigMock: vi.fn(),
  updateTranslationConfigMock: vi.fn(),
  testTranslationConfigMock: vi.fn(),
}));

vi.mock('@/lib/api', () => {
  // `useAdminFetch` 用 `err instanceof ApiError` 取状态码，页面也 import 了它。
  // 工厂里必须把它一起导出——否则 `instanceof undefined` 会在错误路径上再抛一次，
  // 表现成"测试通过但 vitest 报 unhandled error"（这条踩过一次）。
  class ApiError extends Error {
    status: number;
    constructor(message: string, status = 0) {
      super(message);
      this.status = status;
    }
  }
  return {
    ApiError,
    apiClient: {
      getTranslationProviders: getTranslationProvidersMock,
      getTranslationConfig: getTranslationConfigMock,
      updateTranslationConfig: updateTranslationConfigMock,
      testTranslationConfig: testTranslationConfigMock,
      getAdminProducts: getAdminProductsMock,
      getSeriesAdmin: vi.fn(),
      getNews: getNewsMock,
      getCases: getCasesMock,
      generateTranslations: generateTranslationsMock,
      reviewTranslation: vi.fn(),
    },
  };
});

/** 翻译列表当前的单页大小。必须 ≤ 后端 QueryGuard.MAX_SIZE（500）。 */
const TRANSLATION_LIST_PAGE_SIZE = 200;

type ListKind = 'product' | 'news' | 'case';

/** 一页夹具：产品用 name，新闻/案例用 title，和页面的展示字段一致。 */
function listRow(kind: ListKind, id: number) {
  if (kind === 'product') {
    return { id, translations: { zh: { name: `产品${id}`, reviewStatus: 'reviewed' } } };
  }
  const noun = kind === 'news' ? '新闻' : '案例';
  return { id, translations: { zh: { title: `${noun}${id}`, reviewStatus: 'reviewed' } } };
}

/**
 * 按页号回放分页响应。
 *
 * 第一页最多 `TRANSLATION_LIST_PAGE_SIZE` 条；`totalElements` 更大时余下的 id 放在第二页。
 * 单页场景（`totalElements` ≤ 页大小）只应打到 page=0。
 */
function mockPagedList(
  mock: ReturnType<typeof vi.fn>,
  kind: ListKind,
  totalElements: number,
) {
  mock.mockImplementation((page: number) => {
    const start = page * TRANSLATION_LIST_PAGE_SIZE;
    const count = Math.max(0, Math.min(TRANSLATION_LIST_PAGE_SIZE, totalElements - start));
    const content = Array.from({ length: count }, (_, i) => listRow(kind, start + i + 1));
    return Promise.resolve({ success: true, data: { content, totalElements } });
  });
}

function requestedPages(mock: ReturnType<typeof vi.fn>): number[] {
  return mock.mock.calls.map((call) => call[0] as number);
}

/** 一条产品：zh 已校对、ru 草稿、其余语言未填写。 */
const PRODUCT_ROW = {
  id: 1,
  translations: {
    zh: { name: '阻尼铰链', reviewStatus: 'reviewed' },
    ru: { name: 'Петля', reviewStatus: 'draft' },
  },
};

/** 已配置好、已启用的机翻配置（key 只有掩码）。 */
const CONFIG_ENABLED = {
  enabled: true,
  provider: 'openai-compatible',
  activeProvider: 'openai-compatible',
  model: 'deepseek-chat',
  baseUrl: 'https://api.deepseek.com/v1',
  hasApiKey: true,
  apiKeyMasked: 'sk-abc…wxyz',
  apiKeySource: 'file',
  settingsFile: '/opt/klearvoy/config/translation.env',
  settingsFileExists: true,
  settingsFileWritable: true,
  mockProvider: false,
};

describe('翻译管理页', () => {
  afterEach(cleanup);

  beforeEach(() => {
    vi.clearAllMocks();
    getTranslationProvidersMock.mockResolvedValue({
      success: true,
      data: { enabled: true, activeProvider: 'openai', model: 'gpt-4o-mini' },
    });
    getAdminProductsMock.mockResolvedValue({
      success: true,
      data: { content: [PRODUCT_ROW], totalPages: 1 },
    });
    getTranslationConfigMock.mockResolvedValue({ success: true, data: CONFIG_ENABLED });
    updateTranslationConfigMock.mockResolvedValue({ success: true, data: CONFIG_ENABLED });
    testTranslationConfigMock.mockResolvedValue({
      success: true,
      data: { ok: true, message: '调用成功（provider=openai-compatible，model=deepseek-chat）', latencyMs: 820 },
    });
  });

  it('enabled=false → 显示「机翻未配置」且生成按钮禁用（别让用户点了才吃 503）', async () => {
    getTranslationProvidersMock.mockResolvedValue({ success: true, data: { enabled: false } });
    getTranslationConfigMock.mockResolvedValue({
      success: true,
      data: { ...CONFIG_ENABLED, enabled: false, hasApiKey: false, apiKeyMasked: '', apiKeySource: 'none' },
    });
    render(<AdminTranslations />);

    expect(await screen.findByText(/机翻未配置（TRANSLATION_NOT_CONFIGURED）/)).toBeTruthy();
    const generate = (await screen.findByRole('button', { name: '生成机翻' })) as HTMLButtonElement;
    expect(generate.disabled).toBe(true);
    // 强制重译按钮同样禁用
    const force = screen.getByRole('button', { name: '强制重译' }) as HTMLButtonElement;
    expect(force.disabled).toBe(true);
  });

  it('enabled=true → 显示已启用 + provider/model，生成按钮可用', async () => {
    render(<AdminTranslations />);

    expect(await screen.findByText('已启用')).toBeTruthy();
    expect(screen.getByText(/provider=openai/)).toBeTruthy();
    const generate = (await screen.findByRole('button', { name: '生成机翻' })) as HTMLButtonElement;
    expect(generate.disabled).toBe(false);
  });

  it('10 语言覆盖 + 状态：已校对 / 草稿 / 未填写 都按数据口径渲染', async () => {
    render(<AdminTranslations />);

    // 行标题取 zh 名称
    expect(await screen.findByText('阻尼铰链')).toBeTruthy();
    // zh=reviewed、ru=draft、其余 8 种=未填写
    expect(screen.getAllByText('已校对').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('草稿').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('未填写').length).toBeGreaterThanOrEqual(8);
  });

  it('生成结果完整展示 skippedReviewed（已有已校对译文，未被覆盖）', async () => {
    generateTranslationsMock.mockResolvedValue({
      success: true,
      data: {
        generated: { ru: { name: 'Петля' } },
        skippedReviewed: ['en', 'pt'],
        failed: { es: 'too long' },
        usage: { provider: 'openai', model: 'gpt-4o-mini', totalTokens: 42 },
      },
    });
    render(<AdminTranslations />);

    fireEvent.click(await screen.findByRole('button', { name: '生成机翻' }));

    // 关键：skippedReviewed 必须显示出来（只报"成功"会让人误以为全都翻了）
    expect(await screen.findByText(/已跳过（已校对，未覆盖）/)).toBeTruthy();
    expect(screen.getByText('en、pt')).toBeTruthy();
    // generated / failed / usage 也都要在（用唯一文案断言，避开语言码在别处的重复出现）
    expect(screen.getByText('已生成：')).toBeTruthy();
    expect(screen.getByText('es(too long)')).toBeTruthy();
    expect(screen.getByText(/tokens=42/)).toBeTruthy();
  });

  it('错误路径 loud：503 未配置 / 409 并发各有可读文案', async () => {
    generateTranslationsMock.mockRejectedValue(new Error('TRANSLATION_NOT_CONFIGURED'));
    render(<AdminTranslations />);
    fireEvent.click(await screen.findByRole('button', { name: '生成机翻' }));
    expect(await screen.findByText(/机翻未配置（TRANSLATION_NOT_CONFIGURED）：请在服务端启用/)).toBeTruthy();

    cleanup();
    generateTranslationsMock.mockRejectedValue(new Error('该内容的翻译任务正在进行中，请稍候再试。'));
    render(<AdminTranslations />);
    fireEvent.click(await screen.findByRole('button', { name: '生成机翻' }));
    expect(await screen.findByText(/已有翻译任务在进行中（409）/)).toBeTruthy();
  });

  it('describeError：把错误码/后端文案翻成可读文案，未知错误原样透出', () => {
    expect(describeError(new Error('TRANSLATION_NOT_CONFIGURED'))).toContain('机翻未配置');
    expect(describeError(new Error('该内容的翻译任务正在进行中，请稍候再试。'))).toContain('409');
    expect(describeError(new Error('不支持的语言代码：xx'))).toBe('不支持的语言代码：xx');
    expect(describeError(new Error('别的错误'))).toBe('别的错误');
    expect(describeError('not-an-error')).toBe('操作失败');
  });

  // ───────────── 机翻配置面板（2026-10-29：后台直接改 key，不用 SSH / 不重启） ─────────────

  it('配置面板默认收起；展开后只显示**掩码** key 与配置文件路径，输入框保持空值', async () => {
    render(<AdminTranslations />);

    expect(screen.queryByPlaceholderText('留空 = 不修改')).toBeNull();

    fireEvent.click(await screen.findByRole('button', { name: '配置机翻' }));

    expect(await screen.findByText(/已保存：sk-abc…wxyz/)).toBeTruthy();
    expect(screen.getByText(/\/opt\/klearvoy\/config\/translation.env/)).toBeTruthy();
    const input = screen.getByPlaceholderText('留空 = 不修改') as HTMLInputElement;
    expect(input.value, '后端不下发明文 key，输入框必须是空的（留空=不修改）').toBe('');
    expect(input.type).toBe('password');
  });

  it('保存配置：apiKey 留空时**不提交** apiKey 字段（否则会把已保存的 key 覆盖成空）', async () => {
    render(<AdminTranslations />);
    fireEvent.click(await screen.findByRole('button', { name: '配置机翻' }));
    fireEvent.click(await screen.findByRole('button', { name: '保存配置' }));

    await waitFor(() => expect(updateTranslationConfigMock).toHaveBeenCalled());
    // `calls[0]` 在 noUncheckedIndexedAccess 下是 `T | undefined`，显式兜一下再断言参数形状
    const firstCall = updateTranslationConfigMock.mock.calls[0];
    expect(firstCall, '应当调用过一次 updateTranslationConfig').toBeDefined();
    const body = firstCall![0] as Record<string, unknown>;
    expect('apiKey' in body, '留空必须等同于"不修改"，不能提交空串').toBe(false);
    expect(body).toEqual({
      enabled: true,
      model: 'deepseek-chat',
      baseUrl: 'https://api.deepseek.com/v1',
    });
  });

  it('保存配置：填了 key 才提交（并 trim）；成功后刷新 providers，否则刚启用完按钮还是灰的', async () => {
    getTranslationProvidersMock.mockResolvedValue({ success: true, data: { enabled: false } });
    render(<AdminTranslations />);
    fireEvent.click(await screen.findByRole('button', { name: '配置机翻' }));
    fireEvent.change(screen.getByPlaceholderText('留空 = 不修改'), { target: { value: '  sk-new-123  ' } });

    const callsBefore = getTranslationProvidersMock.mock.calls.length;
    fireEvent.click(await screen.findByRole('button', { name: '保存配置' }));

    await waitFor(() => expect(updateTranslationConfigMock).toHaveBeenCalled());
    expect(updateTranslationConfigMock.mock.calls[0]?.[0]).toMatchObject({ apiKey: 'sk-new-123' });
    await waitFor(() =>
      expect(getTranslationProvidersMock.mock.calls.length).toBeGreaterThan(callsBefore),
    );
    expect(await screen.findByText(/已保存并立即生效/)).toBeTruthy();
  });

  it('测试连接：成功与失败都把上游原文 + 耗时显示出来（失败不是 5xx，要读 ok）', async () => {
    render(<AdminTranslations />);
    fireEvent.click(await screen.findByRole('button', { name: '配置机翻' }));
    fireEvent.click(await screen.findByRole('button', { name: '测试连接' }));
    expect(await screen.findByText(/调用成功.*耗时 820 ms/)).toBeTruthy();

    cleanup();
    testTranslationConfigMock.mockResolvedValue({
      success: true,
      data: { ok: false, message: '翻译服务返回错误 401：Invalid API key', latencyMs: 310 },
    });
    render(<AdminTranslations />);
    fireEvent.click(await screen.findByRole('button', { name: '配置机翻' }));
    fireEvent.click(await screen.findByRole('button', { name: '测试连接' }));
    expect(await screen.findByText(/401：Invalid API key/)).toBeTruthy();
  });

  it('未启用但已保存 key → 文案要区分「已保存 key 但未启用」（否则用户会以为 key 没存进去）', async () => {
    getTranslationProvidersMock.mockResolvedValue({ success: true, data: { enabled: false } });
    render(<AdminTranslations />);

    expect(await screen.findByText(/已保存 key，但未启用/)).toBeTruthy();
    expect(screen.queryByText(/机翻未配置（TRANSLATION_NOT_CONFIGURED）/)).toBeNull();
  });

  it('配置文件不可写 → 提前警告（别等填完 key 点保存才吃 400）', async () => {
    getTranslationConfigMock.mockResolvedValue({
      success: true,
      data: { ...CONFIG_ENABLED, settingsFileWritable: false },
    });
    render(<AdminTranslations />);
    fireEvent.click(await screen.findByRole('button', { name: '配置机翻' }));

    expect(await screen.findByText(/配置文件当前不可写/)).toBeTruthy();
  });

  it('API Key、模型、Base URL 的 maxLength 与后端上限一致，标签指向输入框', async () => {
    render(<AdminTranslations />);
    fireEvent.click(await screen.findByRole('button', { name: '配置机翻' }));

    const apiKey = (await screen.findByLabelText(/API Key/)) as HTMLInputElement;
    const model = screen.getByLabelText('模型') as HTMLInputElement;
    const baseUrl = screen.getByLabelText(/Base URL/) as HTMLInputElement;

    expect(apiKey.maxLength).toBe(512);
    expect(model.maxLength).toBe(100);
    expect(baseUrl.maxLength).toBe(300);
    expect(apiKey.id).toBe('translation-api-key');
    expect(model.id).toBe('translation-model');
    expect(baseUrl.id).toBe('translation-base-url');
    expect(document.querySelector('label[for="translation-api-key"]')).toBeTruthy();
    expect(document.querySelector('label[for="translation-model"]')).toBeTruthy();
    expect(document.querySelector('label[for="translation-base-url"]')).toBeTruthy();
  });

  it('已保存的超长模型和 Base URL 原样留在框里并报错，点保存不提交', async () => {
    const model = 'm'.repeat(101);
    const baseUrl = `https://example.com/${'a'.repeat(290)}`;
    expect(baseUrl.length).toBeGreaterThan(300);
    getTranslationConfigMock.mockResolvedValue({
      success: true,
      data: { ...CONFIG_ENABLED, model, baseUrl },
    });
    render(<AdminTranslations />);
    fireEvent.click(await screen.findByRole('button', { name: '配置机翻' }));

    const modelInput = (await screen.findByLabelText('模型')) as HTMLInputElement;
    const baseUrlInput = screen.getByLabelText(/Base URL/) as HTMLInputElement;
    expect(modelInput.value).toBe(model);
    expect(baseUrlInput.value).toBe(baseUrl);
    expect(modelInput.getAttribute('aria-invalid')).toBe('true');
    expect(baseUrlInput.getAttribute('aria-invalid')).toBe('true');
    const alerts = screen.getAllByRole('alert');
    expect(alerts.map((node) => node.textContent)).toEqual([
      '模型名过长（上限 100 字符）',
      'baseUrl 过长（上限 300 字符）',
    ]);

    fireEvent.click(screen.getByRole('button', { name: '保存配置' }));
    expect(updateTranslationConfigMock).not.toHaveBeenCalled();
    expect(modelInput.value).toBe(model);
    expect(baseUrlInput.value).toBe(baseUrl);
  });

  it('绕过 maxLength 的超长 API key、模型、Base URL 留在框里，且不提交', async () => {
    render(<AdminTranslations />);
    fireEvent.click(await screen.findByRole('button', { name: '配置机翻' }));

    const apiKey = (await screen.findByLabelText(/API Key/)) as HTMLInputElement;
    const model = screen.getByLabelText('模型') as HTMLInputElement;
    const baseUrl = screen.getByLabelText(/Base URL/) as HTMLInputElement;
    apiKey.removeAttribute('maxlength');
    model.removeAttribute('maxlength');
    baseUrl.removeAttribute('maxlength');

    const key = 'k'.repeat(513);
    const modelValue = 'm'.repeat(101);
    const url = 'u'.repeat(301);
    fireEvent.change(apiKey, { target: { value: key } });
    fireEvent.change(model, { target: { value: modelValue } });
    fireEvent.change(baseUrl, { target: { value: url } });

    expect(apiKey.value).toBe(key);
    expect(model.value).toBe(modelValue);
    expect(baseUrl.value).toBe(url);
    expect(screen.getByText('API key 过长（513 字符，上限 512）')).toBeTruthy();
    expect(screen.getByText('模型名过长（上限 100 字符）')).toBeTruthy();
    expect(screen.getByText('baseUrl 过长（上限 300 字符）')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '保存配置' }));
    expect(updateTranslationConfigMock).not.toHaveBeenCalled();
    expect(apiKey.value).toBe(key);
    expect(model.value).toBe(modelValue);
    expect(baseUrl.value).toBe(url);
  });

  it('恰好达到上限的模型可以保存', async () => {
    render(<AdminTranslations />);
    fireEvent.click(await screen.findByRole('button', { name: '配置机翻' }));
    const model = 'm'.repeat(100);
    fireEvent.change(await screen.findByLabelText('模型'), { target: { value: model } });

    expect(screen.queryByText(/模型名过长/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '保存配置' }));
    await waitFor(() => expect(updateTranslationConfigMock).toHaveBeenCalled());
    expect(updateTranslationConfigMock.mock.calls[0]?.[0]).toMatchObject({ model });
  });

  // ───────────── 列表必须按 totalElements 翻页（约 209 条产品，单页 200 会丢掉尾部） ─────────────

  it('产品第一页 200 条且 totalElements=209 时请求第二页，并把第二页的 id 列出来', async () => {
    mockPagedList(getAdminProductsMock, 'product', 209);
    render(<AdminTranslations />);

    expect(await screen.findByText('产品209')).toBeTruthy();
    expect(screen.getByText('产品201')).toBeTruthy();
    expect(getAdminProductsMock).toHaveBeenCalledWith(0, 200);
    expect(getAdminProductsMock).toHaveBeenCalledWith(1, 200);
    expect(requestedPages(getAdminProductsMock)).not.toContain(2);
    for (const call of getAdminProductsMock.mock.calls) {
      expect(call[1]).toBeLessThanOrEqual(500);
    }
  });

  it('产品一页已经覆盖 totalElements 时不再请求第二页', async () => {
    mockPagedList(getAdminProductsMock, 'product', 200);
    render(<AdminTranslations />);

    expect(await screen.findByText('产品200')).toBeTruthy();
    expect(getAdminProductsMock).toHaveBeenCalledWith(0, 200);
    expect(requestedPages(getAdminProductsMock)).not.toContain(1);
  });

  it('新闻第一页 200 条且 totalElements=209 时请求第二页，并把第二页的 id 列出来', async () => {
    mockPagedList(getNewsMock, 'news', 209);
    render(<AdminTranslations />);
    fireEvent.click(await screen.findByRole('button', { name: '新闻' }));

    expect(await screen.findByText('新闻209')).toBeTruthy();
    expect(getNewsMock).toHaveBeenCalledWith(0, 200);
    expect(getNewsMock).toHaveBeenCalledWith(1, 200);
    expect(requestedPages(getNewsMock)).not.toContain(2);
  });

  it('新闻一页已经覆盖 totalElements 时不再请求第二页', async () => {
    mockPagedList(getNewsMock, 'news', 200);
    render(<AdminTranslations />);
    fireEvent.click(await screen.findByRole('button', { name: '新闻' }));

    expect(await screen.findByText('新闻200')).toBeTruthy();
    expect(getNewsMock).toHaveBeenCalledWith(0, 200);
    expect(requestedPages(getNewsMock)).not.toContain(1);
  });

  it('案例第一页 200 条且 totalElements=209 时请求第二页，并把第二页的 id 列出来', async () => {
    mockPagedList(getCasesMock, 'case', 209);
    render(<AdminTranslations />);
    fireEvent.click(await screen.findByRole('button', { name: '案例' }));

    expect(await screen.findByText('案例209')).toBeTruthy();
    expect(getCasesMock).toHaveBeenCalledWith(0, 200);
    expect(getCasesMock).toHaveBeenCalledWith(1, 200);
    expect(requestedPages(getCasesMock)).not.toContain(2);
  });

  it('案例一页已经覆盖 totalElements 时不再请求第二页', async () => {
    mockPagedList(getCasesMock, 'case', 200);
    render(<AdminTranslations />);
    fireEvent.click(await screen.findByRole('button', { name: '案例' }));

    expect(await screen.findByText('案例200')).toBeTruthy();
    expect(getCasesMock).toHaveBeenCalledWith(0, 200);
    expect(requestedPages(getCasesMock)).not.toContain(1);
  });

  it('mock provider → 显式警告「产出 [MOCK] 假译文，不能用于生产」', async () => {
    getTranslationConfigMock.mockResolvedValue({
      success: true,
      data: { ...CONFIG_ENABLED, mockProvider: true },
    });
    render(<AdminTranslations />);
    fireEvent.click(await screen.findByRole('button', { name: '配置机翻' }));

    expect(await screen.findByText(/\[MOCK\] 前缀的假译文/)).toBeTruthy();
  });
});
