// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import AdminTranslations, { describeError } from './page';
import { apiClient } from '@/lib/api';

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

vi.mock('@/lib/api', () => ({
  apiClient: {
    getTranslationProviders: vi.fn(),
    getAdminProducts: vi.fn(),
    getSeriesAdmin: vi.fn(),
    getNews: vi.fn(),
    getCases: vi.fn(),
    generateTranslations: vi.fn(),
    reviewTranslation: vi.fn(),
  },
}));

const mockClient = apiClient as unknown as Record<string, ReturnType<typeof vi.fn>>;

/** 一条产品：zh 已校对、ru 草稿、其余语言未填写。 */
const PRODUCT_ROW = {
  id: 1,
  translations: {
    zh: { name: '阻尼铰链', reviewStatus: 'reviewed' },
    ru: { name: 'Петля', reviewStatus: 'draft' },
  },
};

describe('翻译管理页', () => {
  afterEach(cleanup);

  beforeEach(() => {
    vi.clearAllMocks();
    mockClient.getTranslationProviders.mockResolvedValue({
      success: true,
      data: { enabled: true, activeProvider: 'openai', model: 'gpt-4o-mini' },
    });
    mockClient.getAdminProducts.mockResolvedValue({
      success: true,
      data: { content: [PRODUCT_ROW], totalPages: 1 },
    });
  });

  it('enabled=false → 显示「机翻未配置」且生成按钮禁用（别让用户点了才吃 503）', async () => {
    mockClient.getTranslationProviders.mockResolvedValue({ success: true, data: { enabled: false } });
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
    mockClient.generateTranslations.mockResolvedValue({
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
    mockClient.generateTranslations.mockRejectedValue(new Error('TRANSLATION_NOT_CONFIGURED'));
    render(<AdminTranslations />);
    fireEvent.click(await screen.findByRole('button', { name: '生成机翻' }));
    expect(await screen.findByText(/机翻未配置（TRANSLATION_NOT_CONFIGURED）：请在服务端启用/)).toBeTruthy();

    cleanup();
    mockClient.generateTranslations.mockRejectedValue(new Error('该内容的翻译任务正在进行中，请稍候再试。'));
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
});
