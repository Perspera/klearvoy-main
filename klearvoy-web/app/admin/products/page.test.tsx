// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

/**
 * 产品管理页的回收站。
 *
 * 软删除可以恢复，彻底清除才永久丢掉。这里钉住三件容易写回旧口径的事：
 * 删除确认不再写「无法撤销」；回收站列出的是已删除接口的数据，并能恢复；
 * 彻底清除要先确认，确认后才调 purge。
 */

const {
  getAdminProductsMock,
  getDeletedProductsMock,
  deleteProductMock,
  restoreProductMock,
  purgeProductMock,
} = vi.hoisted(() => ({
  getAdminProductsMock: vi.fn(),
  getDeletedProductsMock: vi.fn(),
  deleteProductMock: vi.fn(),
  restoreProductMock: vi.fn(),
  purgeProductMock: vi.fn(),
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/lib/api', () => {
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
      getAdminProducts: getAdminProductsMock,
      getDeletedProducts: getDeletedProductsMock,
      getMaterials: vi.fn().mockResolvedValue({ success: true, data: [] }),
      deleteProduct: deleteProductMock,
      restoreProduct: restoreProductMock,
      purgeProduct: purgeProductMock,
      batchDeleteProducts: vi.fn(),
      copyProduct: vi.fn(),
      getExportUrl: vi.fn(() => '/api/products/export'),
    },
  };
});

import AdminProducts from './page';

const ACTIVE = {
  id: 7,
  companyCode: 'KV-LIVE',
  status: '正常',
  translations: { zh: { name: '在售拉手' } },
};

const DELETED = {
  id: 9,
  companyCode: 'KV-GONE',
  status: '正常',
  translations: { zh: { name: '已删拉手' } },
};

function pageOf<T extends { id: number }>(row: T | null) {
  return {
    success: true,
    data: {
      content: row ? [row] : [],
      totalPages: row ? 1 : 0,
      totalElements: row ? 1 : 0,
    },
  };
}

beforeEach(() => {
  getAdminProductsMock.mockReset().mockResolvedValue(pageOf(ACTIVE));
  getDeletedProductsMock.mockReset().mockResolvedValue(pageOf(DELETED));
  deleteProductMock.mockReset().mockResolvedValue({ success: true, data: null });
  restoreProductMock.mockReset().mockResolvedValue({ success: true, data: null });
  purgeProductMock.mockReset().mockResolvedValue({ success: true, data: null });
});

afterEach(() => {
  cleanup();
});

async function renderList() {
  render(<AdminProducts />);
  await waitFor(() => expect(screen.getByText('KV-LIVE')).toBeDefined());
}

describe('产品回收站', () => {
  it('软删除确认说明可以恢复，不再写无法撤销', async () => {
    await renderList();
    fireEvent.click(screen.getByTitle('删除'));

    expect(screen.getByText('确定要删除这个产品吗？删除后进入回收站，可以恢复。')).toBeDefined();
    expect(screen.queryByText(/无法撤销/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
    await waitFor(() => expect(deleteProductMock).toHaveBeenCalledWith(7));
  });

  it('回收站列出已删除产品，恢复调用 restore', async () => {
    await renderList();
    fireEvent.click(screen.getByRole('button', { name: '回收站' }));

    await waitFor(() => expect(screen.getByText('KV-GONE')).toBeDefined());
    expect(getDeletedProductsMock).toHaveBeenCalledWith(0, 10);
    expect(screen.queryByText('KV-LIVE')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '恢复' }));
    await waitFor(() => expect(restoreProductMock).toHaveBeenCalledWith(9));
  });

  it('彻底清除先确认，确认后才调用 purge', async () => {
    await renderList();
    fireEvent.click(screen.getByRole('button', { name: '回收站' }));
    await waitFor(() => expect(screen.getByText('KV-GONE')).toBeDefined());

    fireEvent.click(screen.getByRole('button', { name: '彻底清除' }));
    expect(purgeProductMock).not.toHaveBeenCalled();
    expect(screen.getByText('彻底清除后无法恢复。产品、译文、规格和图片都会被永久删除。')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: '确认清除' }));
    await waitFor(() => expect(purgeProductMock).toHaveBeenCalledWith(9));
  });

  it('回收站取数失败时不把在售行画成可恢复或可清除', async () => {
    getDeletedProductsMock.mockRejectedValue(new Error('down'));
    await renderList();
    fireEvent.click(screen.getByRole('button', { name: '回收站' }));

    await waitFor(() => expect(screen.getByText('获取回收站失败')).toBeDefined());
    expect(screen.queryByText('KV-LIVE')).toBeNull();
    expect(screen.queryByRole('button', { name: '恢复' })).toBeNull();
    expect(screen.queryByRole('button', { name: '彻底清除' })).toBeNull();
  });

  it('回收站为空时有空态，并能回到在售列表', async () => {
    getDeletedProductsMock.mockResolvedValue(pageOf(null));
    await renderList();
    fireEvent.click(screen.getByRole('button', { name: '回收站' }));

    await waitFor(() => expect(screen.getByText('回收站是空的')).toBeDefined());
    fireEvent.click(screen.getByRole('button', { name: '返回列表' }));
    await waitFor(() => expect(screen.getByText('KV-LIVE')).toBeDefined());
  });
});

/**
 * 列表缩略图以前只看 imagePath。新产品的图在 productImages，旧列是空的，
 * 格子里就只剩占位图标。缩略图和预览跟前台同一顺序：结构化图（封面在前）优先。
 */
describe('产品列表缩略图', () => {
  it('旧列为空时用 productImages 的封面，预览按同一顺序带上其余图', async () => {
    getAdminProductsMock.mockResolvedValue(pageOf({
      id: 42,
      companyCode: 'K-100',
      status: '正常',
      translations: { zh: { name: '新品拉手' } },
      imagePath: null,
      images: ['/legacy/only.png'],
      productImages: [
        { imagePath: '/struct/cover.png', isCover: true },
        { imagePath: '/struct/side.png', isCover: false },
      ],
    }));
    render(<AdminProducts />);

    const thumb = await waitFor(() => screen.getByRole('img', { name: '新品拉手' }));
    expect(thumb.getAttribute('src')).toBe('/struct/cover.png');

    fireEvent.click(thumb);
    expect(screen.getByText('1 / 2')).toBeDefined();
    // 预览图 alt 为空（装饰），无障碍树上不是 img；直接看 DOM 上的 src。
    const preview = document.querySelector('img[alt=""]');
    expect(preview?.getAttribute('src')).toBe('/struct/cover.png');
  });
});
