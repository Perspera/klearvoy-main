// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import AdminDashboard from './page';

/**
 * KV-20：仪表盘总数与趋势来自服务端聚合接口；最近列表只拉 5 条。
 */

const { getDashboardSummaryMock, getAdminProductsMock, getContactsMock } = vi.hoisted(() => ({
  getDashboardSummaryMock: vi.fn(),
  getAdminProductsMock: vi.fn(),
  getContactsMock: vi.fn(),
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
    getDashboardSummary: getDashboardSummaryMock,
    getAdminProducts: getAdminProductsMock,
    getContacts: getContactsMock,
  },
}));

const createdAt = new Date().toISOString();

function productPage(total: number, content: unknown[]) {
  return { success: true, data: { totalElements: total, content } };
}

function summary() {
  const trend = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'].map((month, i) => ({
    month,
    products: i === 5 ? 1 : 0,
    contacts: i === 5 ? 1 : 0,
    users: 0,
  }));
  return {
    success: true,
    data: {
      products: 5,
      contacts: 4,
      users: 8,
      series: 3,
      productsThisMonth: 1,
      contactsThisMonth: 1,
      usersThisMonth: 0,
      trend,
    },
  };
}

describe('管理仪表盘', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('用聚合总数、本月新增和最近 5 条展示', async () => {
    getDashboardSummaryMock.mockResolvedValue(summary());
    getAdminProductsMock.mockResolvedValue(productPage(5, [{
      id: 9,
      companyCode: 'KV-9',
      material: '锌合金',
      createdAt,
      translations: { zh: { name: '阻尼铰链' } },
      seriesTranslations: { zh: { name: '铰链' } },
    }]));
    getContactsMock.mockImplementation((_page: number, _size: number, status?: string) => {
      if (status === 'PENDING') {
        return Promise.resolve({
          success: true,
          data: {
            totalElements: 2,
            content: [{ name: '周宁', email: 'zhou@example.com', company: '乙公司', subject: '样品', status: 'PENDING', createdAt }],
          },
        });
      }
      return Promise.resolve({
        success: true,
        data: {
          totalElements: 4,
          content: [{ name: '王敏', email: 'wang@example.com', company: '甲公司', subject: '询价', createdAt }],
        },
      });
    });

    render(<AdminDashboard />);

    expect(await screen.findByRole('heading', { name: '总览' })).toBeTruthy();
    const metrics = screen.getByLabelText('概览指标');
    expect(metrics.textContent).toMatch(/产品\s*5/);
    expect(metrics.textContent).toMatch(/系列\s*3/);
    expect(metrics.textContent).toMatch(/待处理联系\s*2/);
    expect(metrics.textContent).toMatch(/用户\s*8/);
    expect(metrics.textContent).toContain('本月 +1');
    expect(metrics.textContent).toContain('本月无变化');
    expect(metrics.textContent).not.toContain('本周');

    const product = screen.getByRole('link', { name: /阻尼铰链/ });
    expect(product.getAttribute('href')).toBe('/admin/products?edit=9');
    expect(screen.getByRole('link', { name: '新增产品' }).getAttribute('href')).toBe('/admin/products/new');
    expect(screen.getByText('周宁')).toBeTruthy();
    expect(screen.getByText(/总数与近 6 个月新增均由服务端按月统计/)).toBeTruthy();
    expect(screen.getByText('王敏')).toBeTruthy();
    const trendTable = screen.getByRole('table', { name: '近 6 个月每月新增数量' });
    expect(trendTable.className).not.toContain('sr-only');
    expect(trendTable.closest('.sr-only')).toBeNull();
    expect(within(trendTable).getAllByRole('columnheader').map(el => el.textContent)).toEqual([
      '月份', '产品', '联系', '用户',
    ]);
    const counts = (month: string) => {
      const row = within(trendTable).getByRole('rowheader', { name: month }).closest('tr');
      return within(row!).getAllByRole('cell').map(el => el.textContent);
    };
    expect(counts('6月')).toEqual(['0', '0', '0']);
    expect(counts('11月')).toEqual(['1', '1', '0']);
    expect(document.querySelector('.admin-trend [aria-hidden="true"]')).toBeTruthy();
    expect(screen.getByRole('link', { name: /王敏/ }).getAttribute('href')).toBe('/admin/contacts');
    expect(getAdminProductsMock).toHaveBeenCalledWith(0, 5);
    expect(getContactsMock).toHaveBeenCalledWith(0, 5);
    expect(getContactsMock).toHaveBeenCalledWith(0, 5, 'PENDING');
  });

  it('聚合取数失败时显示破折号和重试，不把失败画成 0', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    getDashboardSummaryMock.mockRejectedValue(new Error('down'));
    getAdminProductsMock.mockResolvedValue(productPage(0, []));
    getContactsMock.mockResolvedValue({ success: true, data: { totalElements: 0, content: [] } });

    render(<AdminDashboard />);

    expect(await screen.findByText('加载仪表盘数据失败，请刷新重试')).toBeTruthy();
    expect(screen.getByRole('button', { name: '重试' })).toBeTruthy();
    const metrics = screen.getByLabelText('概览指标');
    expect(metrics.textContent).toContain('—');
    expect(metrics.textContent).not.toMatch(/产品\s*0/);
    errorSpy.mockRestore();
  });
});
