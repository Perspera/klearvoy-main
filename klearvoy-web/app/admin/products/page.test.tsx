// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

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
  batchDeleteProductsMock,
  pushMock,
} = vi.hoisted(() => ({
  getAdminProductsMock: vi.fn(),
  getDeletedProductsMock: vi.fn(),
  deleteProductMock: vi.fn(),
  restoreProductMock: vi.fn(),
  purgeProductMock: vi.fn(),
  batchDeleteProductsMock: vi.fn(),
  pushMock: vi.fn(),
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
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
      batchDeleteProducts: batchDeleteProductsMock,
      copyProduct: vi.fn(),
      getExportUrl: vi.fn(() => '/api/products/export'),
    },
  };
});

import { PRODUCT_SEARCH_MAX_LENGTH } from '@/lib/product-search-limit';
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

function pageOfRows<T extends { id: number }>(rows: T[], totalPages: number) {
  return {
    success: true,
    data: { content: rows, totalPages, totalElements: rows.length },
  };
}

beforeEach(() => {
  getAdminProductsMock.mockReset().mockResolvedValue(pageOf(ACTIVE));
  getDeletedProductsMock.mockReset().mockResolvedValue(pageOf(DELETED));
  deleteProductMock.mockReset().mockResolvedValue({ success: true, data: null });
  restoreProductMock.mockReset().mockResolvedValue({ success: true, data: null });
  purgeProductMock.mockReset().mockResolvedValue({ success: true, data: null });
  batchDeleteProductsMock.mockReset().mockResolvedValue({ success: true, data: null });
  pushMock.mockReset();
});

afterEach(() => {
  cleanup();
  document.body.style.overflow = '';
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

describe('产品删除失败留在对话框内（KV-02）', () => {
  it('单条删除失败：对话框不关闭，错误在框内，可原地重试', async () => {
    deleteProductMock.mockRejectedValue(new Error('down'));
    await renderList();
    fireEvent.click(screen.getByTitle('删除'));
    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));

    const dialog = screen.getByRole('dialog', { name: '确认删除' });
    const alert = await screen.findByRole('alert');
    expect(dialog.contains(alert)).toBe(true);
    expect(alert.textContent).toBe('删除产品失败');
    expect(deleteProductMock).toHaveBeenCalledTimes(1);

    // 不关框，重试只需再点一次确认。
    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
    await waitFor(() => expect(deleteProductMock).toHaveBeenCalledTimes(2));
  });

  it('彻底清除失败：对话框不关闭，错误在框内', async () => {
    purgeProductMock.mockRejectedValue(new Error('down'));
    await renderList();
    fireEvent.click(screen.getByRole('button', { name: '回收站' }));
    await waitFor(() => expect(screen.getByText('KV-GONE')).toBeDefined());

    fireEvent.click(screen.getByRole('button', { name: '彻底清除' }));
    fireEvent.click(screen.getByRole('button', { name: '确认清除' }));

    const dialog = screen.getByRole('dialog', { name: '彻底清除' });
    const alert = await screen.findByRole('alert');
    expect(dialog.contains(alert)).toBe(true);
    expect(alert.textContent).toBe('彻底清除失败');
  });
});

describe('产品页提示条读屏（KV-03）', () => {
  it('成功提示使用 role=status', async () => {
    await renderList();
    fireEvent.click(screen.getByTitle('删除'));
    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));

    const status = await screen.findByRole('status');
    expect(status.textContent).toBe('产品已移入回收站');
  });

  it('列表级失败提示使用 role=alert', async () => {
    await renderList();
    // copyProduct 的 mock 没有返回值 → handleCopy 走 catch，写入页面横幅。
    fireEvent.click(screen.getByTitle('复制'));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('复制失败');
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
    // 预览图是产品图，替代文本与列表行标题相同，不能留空。
    const preview = screen.getByRole('dialog', { name: '图片预览' }).querySelector('img');
    expect(preview?.getAttribute('alt')).toBe('新品拉手');
    expect(preview?.getAttribute('src')).toBe('/struct/cover.png');
  });
});

/**
 * 跨页残留的选中项会让「批量删除」动到用户已看不见的行。
 * 翻页 / 搜索 / 筛选一律清空；确认框要讲清楚选了多少、范围是否跨页。
 */
describe('产品批量选择范围', () => {
  it('行上有勾选框；单击打开编辑抽屉，Ctrl 点击才进入多选', async () => {
    await renderList();
    expect(document.querySelector('tbody input[type="checkbox"]')).not.toBeNull();
    expect(screen.getByRole('checkbox', { name: '全选本页' })).toBeTruthy();

    fireEvent.click(screen.getByText('KV-LIVE'));
    expect(pushMock).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: '编辑产品' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '关闭' }));
    expect(screen.queryByRole('dialog', { name: '编辑产品' })).toBeNull();

    fireEvent.click(screen.getByText('KV-LIVE'), { ctrlKey: true });
    expect(pushMock).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '批量删除' })).toBeDefined();
    expect(screen.getByLabelText('搜索产品')).toBeTruthy();
  });

  it('长按进入多选，随后的单击不再打开编辑', async () => {
    await renderList();
    const code = screen.getByText('KV-LIVE');
    fireEvent.pointerDown(code);
    await waitFor(() => expect(screen.getByRole('button', { name: '批量删除' })).toBeDefined());
    fireEvent.pointerUp(code);
    fireEvent.click(code);
    expect(pushMock).not.toHaveBeenCalled();
  });

  it('翻页会清空上一页的选中，批量条随之消失', async () => {
    getAdminProductsMock.mockImplementation((page: number) =>
      Promise.resolve(
        pageOfRows(
          page === 0
            ? [ACTIVE]
            : [{ ...ACTIVE, id: 8, companyCode: 'KV-PAGE-2' }],
          2,
        ),
      ),
    );

    await renderList();
    fireEvent.click(screen.getByText('KV-LIVE'), { ctrlKey: true });
    expect(screen.getByRole('button', { name: '批量删除' })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: '下一页' }));
    await waitFor(() => expect(screen.getByText('KV-PAGE-2')).toBeDefined());
    expect(screen.queryByRole('button', { name: '批量删除' })).toBeNull();
  });

  it('批量删除先确认，并说明数量与范围', async () => {
    await renderList();
    fireEvent.click(screen.getByText('KV-LIVE'), { ctrlKey: true });

    fireEvent.click(screen.getByRole('button', { name: '批量删除' }));
    expect(batchDeleteProductsMock).not.toHaveBeenCalled();
    expect(screen.getByText(/已选 1 个产品（均在当前页）/)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
    await waitFor(() => expect(batchDeleteProductsMock).toHaveBeenCalledWith([7]));
  });

  it('批量删除按后端的 deletedCount / missingIds 提示，不把选中数当删除数', async () => {
    getAdminProductsMock.mockResolvedValue(pageOfRows([
      ACTIVE,
      { id: 8, companyCode: 'KV-SECOND', status: '正常', translations: { zh: { name: '第二把拉手' } } },
    ], 1));
    // 后端返回：真正删掉 1 个，另 1 个 id 已不存在。旧版会拿 selectedIds.size（2）当删除数。
    batchDeleteProductsMock.mockResolvedValue({
      success: true,
      data: { deletedCount: 1, missingIds: [8] },
    });

    await renderList();
    fireEvent.keyDown(screen.getByRole('region', { name: '产品列表' }), { key: 'a', ctrlKey: true });
    fireEvent.click(screen.getByRole('button', { name: '批量删除' }));
    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));

    await waitFor(() => expect(screen.getByText('1 个已删除，1 个未找到')).toBeDefined());
    expect(screen.queryByText('已将 2 个产品移入回收站')).toBeNull();
  });
});

describe('产品列表窄屏', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('低于 md 时画卡片而不是表格，删除仍可点', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      media: '(max-width: 767px)',
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => true,
    }));

    await renderList();

    expect(document.querySelector('table')).toBeNull();
    expect(screen.getByRole('checkbox', { name: '选择 在售拉手' })).toBeTruthy();
    expect(screen.getByText('在售拉手')).toBeDefined();

    fireEvent.click(screen.getByTitle('删除'));
    expect(screen.getByText('确定要删除这个产品吗？删除后进入回收站，可以恢复。')).toBeDefined();
  });
});

describe('产品确认与图片预览弹层', () => {
  it('删除确认有可访问名，Escape 取消且不删除，并锁住背景滚动', async () => {
    const user = userEvent.setup();
    await renderList();
    const opener = screen.getByTitle('删除');
    opener.focus();
    await user.click(opener);

    const dialog = screen.getByRole('dialog', { name: '确认删除' });
    expect(dialog.className).toContain('admin-paper');
    expect(dialog.className.split(/\s+/)).not.toContain('admin-card');
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.body.style.overflow).toBe('hidden');

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(deleteProductMock).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(opener);
    expect(document.body.style.overflow).toBe('');
  });

  it('删除失败时错误留在确认弹窗里，可以重试', async () => {
    deleteProductMock
      .mockRejectedValueOnce(new Error('nope'))
      .mockResolvedValue({ success: true, data: null });
    await renderList();
    fireEvent.click(screen.getByTitle('删除'));
    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));

    const dialog = await screen.findByRole('dialog', { name: '确认删除' });
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('删除产品失败');
    expect(dialog.contains(alert)).toBe(true);
    expect(screen.getAllByText('删除产品失败')).toHaveLength(1);
    expect(deleteProductMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
    await waitFor(() => expect(deleteProductMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByText('删除产品失败')).toBeNull();
  });

  it('彻底清除失败时错误留在确认弹窗里，可以重试', async () => {
    purgeProductMock
      .mockRejectedValueOnce(new Error('nope'))
      .mockResolvedValue({ success: true, data: null });
    await renderList();
    fireEvent.click(screen.getByRole('button', { name: '回收站' }));
    await waitFor(() => expect(screen.getByText('KV-GONE')).toBeDefined());
    fireEvent.click(screen.getByRole('button', { name: '彻底清除' }));
    fireEvent.click(screen.getByRole('button', { name: '确认清除' }));

    const dialog = await screen.findByRole('dialog', { name: '彻底清除' });
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('彻底清除失败');
    expect(dialog.contains(alert)).toBe(true);
    expect(screen.getAllByText('彻底清除失败')).toHaveLength(1);
    expect(purgeProductMock).toHaveBeenCalledTimes(1);
    expect(purgeProductMock).toHaveBeenCalledWith(9);

    fireEvent.click(screen.getByRole('button', { name: '确认清除' }));
    await waitFor(() => expect(purgeProductMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByText('彻底清除失败')).toBeNull();
  });

  it('彻底清除确认有可访问名，Escape 取消且不清除', async () => {
    const user = userEvent.setup();
    await renderList();
    await user.click(screen.getByRole('button', { name: '回收站' }));
    await waitFor(() => expect(screen.getByText('KV-GONE')).toBeDefined());
    const opener = screen.getByRole('button', { name: '彻底清除' });
    opener.focus();
    await user.click(opener);

    const dialog = screen.getByRole('dialog', { name: '彻底清除' });
    expect(dialog.className).toContain('admin-paper');
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.body.style.overflow).toBe('hidden');

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(purgeProductMock).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(opener);
  });

  it('批量删除确认 Escape 取消，焦点回到批量删除', async () => {
    const user = userEvent.setup();
    await renderList();
    fireEvent.click(screen.getByText('KV-LIVE'), { ctrlKey: true });
    const opener = screen.getByRole('button', { name: '批量删除' });
    opener.focus();
    await user.click(opener);

    const dialog = screen.getByRole('dialog', { name: '确认批量删除' });
    expect(dialog.className).toContain('admin-paper');
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.body.style.overflow).toBe('hidden');

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(batchDeleteProductsMock).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(opener);
  });

  it('图片预览是对话框，Escape 关闭并把焦点还给缩略图', async () => {
    const user = userEvent.setup();
    getAdminProductsMock.mockResolvedValue(pageOf({
      id: 42,
      companyCode: 'K-100',
      status: '正常',
      translations: { zh: { name: '新品拉手' } },
      imagePath: null,
      images: [],
      productImages: [
        { imagePath: '/struct/cover.png', isCover: true },
        { imagePath: '/struct/side.png', isCover: false },
      ],
    }));
    render(<AdminProducts />);
    const thumb = await waitFor(() => screen.getByRole('img', { name: '新品拉手' }));
    const row = thumb.closest('tr');
    expect(row).toBeTruthy();
    row!.focus();
    await user.click(thumb);

    const dialog = screen.getByRole('dialog', { name: '图片预览' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.contains(document.activeElement)).toBe(true);

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(row);
  });
});

describe('管理端产品搜索长度', () => {
  function searchInput() {
    return screen.getByLabelText('搜索产品') as HTMLInputElement;
  }

  it('搜索框最多 200 字，工具条旁有上限说明', async () => {
    await renderList();
    const input = searchInput();
    const toolbar = screen.getByRole('toolbar', { name: '产品工具条' });

    expect(input.maxLength).toBe(PRODUCT_SEARCH_MAX_LENGTH);
    expect(input.getAttribute('aria-describedby')).toBe('admin-product-search-hint');
    const hint = toolbar.nextElementSibling;
    expect(hint?.id).toBe('admin-product-search-hint');
    expect(hint?.textContent).toBe(`最多 ${PRODUCT_SEARCH_MAX_LENGTH} 个字符`);
  });

  it('按原文长度拦截超长搜索，空格垫长也不先 trim 再请求', async () => {
    await renderList();
    const input = searchInput();
    input.removeAttribute('maxlength');
    const padded = ` ${'k'.repeat(PRODUCT_SEARCH_MAX_LENGTH)}`;
    expect(padded.trim().length).toBe(PRODUCT_SEARCH_MAX_LENGTH);
    const callsBefore = getAdminProductsMock.mock.calls.length;

    fireEvent.change(input, { target: { value: padded } });

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(`搜索关键字不能超过 ${PRODUCT_SEARCH_MAX_LENGTH} 个字符。`);
    expect(input.value).toBe(padded);
    expect(screen.getByText('KV-LIVE')).toBeDefined();
    expect(screen.queryByText('获取产品列表失败')).toBeNull();

    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(getAdminProductsMock).toHaveBeenCalledTimes(callsBefore);

    const blanks = ' '.repeat(PRODUCT_SEARCH_MAX_LENGTH + 1);
    fireEvent.change(input, { target: { value: blanks } });
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(input.value).toBe(blanks);
    expect(getAdminProductsMock).toHaveBeenCalledTimes(callsBefore);
    expect(screen.queryByText('获取产品列表失败')).toBeNull();
  });

  it('恰好 200 字按原文搜索，不先 trim', async () => {
    await renderList();
    const input = searchInput();
    const raw = ` ${'k'.repeat(PRODUCT_SEARCH_MAX_LENGTH - 1)}`;
    expect(raw.length).toBe(PRODUCT_SEARCH_MAX_LENGTH);
    expect(raw.trim()).not.toBe(raw);

    fireEvent.change(input, { target: { value: raw } });

    await waitFor(() => {
      expect(getAdminProductsMock).toHaveBeenCalledWith(
        0, 10, raw, 'all', 'createdAt', 'desc', undefined, undefined, undefined,
      );
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText('获取产品列表失败')).toBeNull();
  });
});

describe('产品指标与页题计数', () => {
  function totals(status?: string) {
    if (status === '正常') return 96;
    if (status === '测试中') return 18;
    if (status === '停产') return 14;
    return 128;
  }

  it('点状态筛选后「全部」仍是目录合计，页题计数改成当前结果', async () => {
    getAdminProductsMock.mockImplementation((...args: unknown[]) => {
      const size = args[1] as number;
      const status = args[8] as string | undefined;
      const total = totals(status);
      return Promise.resolve({
        success: true,
        data: {
          content: size === 1 ? [] : [ACTIVE],
          totalPages: 1,
          totalElements: total,
        },
      });
    });

    render(<AdminProducts />);
    const all = await screen.findByRole('button', { name: /^全部/ });
    await waitFor(() => expect(all.textContent).toContain('128'));
    expect(document.querySelector('.admin-count')?.textContent).toBe('128');

    fireEvent.click(screen.getByRole('button', { name: /^正常/ }));

    await waitFor(() => expect(document.querySelector('.admin-count')?.textContent).toBe('96'));
    expect(screen.getByRole('button', { name: /^全部/ }).textContent).toContain('128');
    expect(screen.getByRole('button', { name: /^正常/ }).textContent).toContain('96');
    expect(getAdminProductsMock).toHaveBeenCalledWith(
      0, 10, undefined, 'all', 'createdAt', 'desc', undefined, undefined, '正常',
    );
  });
});
