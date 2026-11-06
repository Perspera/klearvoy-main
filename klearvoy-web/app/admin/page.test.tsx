// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import AdminDashboard from './page';

/**
 * 仪表盘改到纸面上之后，取数口径不能跟着变：
 * 总数用 totalElements，最近产品链到编辑页，趋势文案仍写出抽样上限。
 */

const { getAdminProductsMock, getSeriesMock, getContactsMock, getUsersMock } = vi.hoisted(() => ({
  getAdminProductsMock: vi.fn(),
  getSeriesMock: vi.fn(),
  getContactsMock: vi.fn(),
  getUsersMock: vi.fn(),
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

vi.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: { name: '林' } }),
}));

vi.mock('@/lib/api', () => ({
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status = 0) {
      super(message);
      this.status = status;
    }
  },
  apiClient: {
    getAdminProducts: getAdminProductsMock,
    getSeries: getSeriesMock,
    getContacts: getContactsMock,
    getUsers: getUsersMock,
  },
}));

const createdAt = new Date().toISOString();

function productPage(total: number, content: unknown[]) {
  return { success: true, data: { totalElements: total, content } };
}

describe('管理仪表盘', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('用分页总数、本月新增和编辑链接展示本次取数', async () => {
    getAdminProductsMock
      .mockResolvedValueOnce(productPage(5, []))
      .mockResolvedValueOnce(productPage(1, [{
        id: 9,
        companyCode: 'KV-9',
        material: '锌合金',
        createdAt,
        translations: { zh: { name: '阻尼铰链' } },
        seriesTranslations: { zh: { name: '铰链' } },
      }]));
    getSeriesMock.mockResolvedValue({ success: true, data: [{ id: 1 }, { id: 2 }, { id: 3 }] });
    getContactsMock.mockResolvedValue({
      success: true,
      data: {
        totalElements: 4,
        content: [{ name: '王敏', email: 'wang@example.com', company: '甲公司', subject: '询价', createdAt }],
      },
    });
    getUsersMock.mockResolvedValue({
      success: true,
      data: { totalElements: 8, content: [{ createdAt }] },
    });

    render(<AdminDashboard />);

    expect(await screen.findByRole('heading', { name: '欢迎回来，林' })).toBeTruthy();
    const metrics = screen.getByLabelText('概览指标');
    expect(metrics.textContent).toContain('产品总数');
    expect(metrics.textContent).toMatch(/产品总数\s*5/);
    expect(metrics.textContent).toContain('联系表单');
    expect(metrics.textContent).toContain('注册用户');
    expect(metrics.textContent).toContain('产品系列');
    expect(metrics.textContent).toContain('本月 +1');
    expect(metrics.textContent).toMatch(/产品系列\s*3/);
    expect(metrics.textContent).toMatch(/联系表单\s*4/);
    expect(metrics.textContent).toMatch(/注册用户\s*8/);

    const product = screen.getByRole('link', { name: /阻尼铰链/ });
    expect(product.getAttribute('href')).toBe('/admin/products/9/edit');
    expect(screen.getByRole('link', { name: '添加产品' }).getAttribute('href')).toBe('/admin/products/new');
    expect(screen.getByText(/500 条产品 \/ 200 条联系记录 \/ 500 位用户/)).toBeTruthy();
    expect(screen.getByText('王敏')).toBeTruthy();
    // KV-13：柱子之外还要有一张可读的数值表。
    expect(screen.getByRole('table', { name: '近 6 个月每月新增数量' })).toBeTruthy();
    // KV-14：联系没有单条路由，整行回联系列表。
    expect(screen.getByRole('link', { name: /王敏/ }).getAttribute('href')).toBe('/admin/contacts');
  });

  it('取数失败时显示破折号和重试，不把失败画成 0', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    getAdminProductsMock.mockRejectedValue(new Error('down'));
    getSeriesMock.mockResolvedValue({ success: false });
    getContactsMock.mockResolvedValue({ success: false });
    getUsersMock.mockResolvedValue({ success: false });

    render(<AdminDashboard />);

    expect(await screen.findByText('加载仪表盘数据失败，请刷新重试')).toBeTruthy();
    expect(screen.getByRole('button', { name: '重试' })).toBeTruthy();
    const metrics = screen.getByLabelText('概览指标');
    expect(metrics.textContent).toContain('—');
    expect(metrics.textContent).not.toMatch(/产品总数\s*0/);
    errorSpy.mockRestore();
  });
});
