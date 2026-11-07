// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

/**
 * 新闻管理页的「已删除」视图。
 *
 * 软删除可以恢复。这里钉住：确认文案说明移入已删除后可以恢复；
 * 已删除视图走已删除接口并能恢复；取数失败时不把在售行画成可恢复。
 */

const { getNewsMock, getDeletedNewsMock, deleteNewsMock, restoreNewsMock, updateNewsMock } = vi.hoisted(() => ({
  getNewsMock: vi.fn(),
  getDeletedNewsMock: vi.fn(),
  deleteNewsMock: vi.fn(),
  restoreNewsMock: vi.fn(),
  updateNewsMock: vi.fn(),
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
      getNews: getNewsMock,
      getDeletedNews: getDeletedNewsMock,
      deleteNews: deleteNewsMock,
      restoreNews: restoreNewsMock,
      createNews: vi.fn(),
      updateNews: updateNewsMock,
    },
  };
});

import AdminNews from './page';

const ACTIVE = {
  id: 7,
  category: 'product',
  image: '',
  status: 'PUBLISHED',
  featured: false,
  sortOrder: 1,
  publishedAt: '2026-01-02T00:00:00',
  createdAt: '2026-01-02T00:00:00',
  translations: { zh: { title: '在售新闻' } },
};

const DELETED = {
  id: 9,
  category: 'company',
  image: '',
  status: 'PUBLISHED',
  featured: false,
  sortOrder: 2,
  publishedAt: '2026-01-01T00:00:00',
  createdAt: '2026-01-01T00:00:00',
  translations: { zh: { title: '已删新闻' } },
};

function pageOf<T>(row: T | null) {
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
  getNewsMock.mockReset().mockResolvedValue(pageOf(ACTIVE));
  getDeletedNewsMock.mockReset().mockResolvedValue(pageOf(DELETED));
  deleteNewsMock.mockReset().mockResolvedValue({ success: true, data: null });
  restoreNewsMock.mockReset().mockResolvedValue({ success: true, data: null });
  updateNewsMock.mockReset().mockResolvedValue({ success: true, data: null });
});

afterEach(() => {
  cleanup();
});

async function renderList() {
  render(<AdminNews />);
  await waitFor(() => expect(screen.getByText('在售新闻')).toBeDefined());
}

describe('新闻列表封面与计数', () => {
  it('表格和卡片用封面，页题计数是当前结果', async () => {
    getNewsMock.mockResolvedValue(pageOf({ ...ACTIVE, image: '/news/cover.png' }));
    const view = render(<AdminNews />);
    const thumb = await waitFor(() => screen.getByRole('img', { name: '在售新闻' }));
    expect(thumb.getAttribute('src')).toBe('/news/cover.png');
    expect(document.querySelector('.admin-count')?.textContent).toBe('1');

    fireEvent.click(screen.getByRole('button', { name: '卡片' }));
    const card = screen.getByRole('img', { name: '在售新闻' });
    expect(card.getAttribute('src')).toBe('/news/cover.png');
    expect(card.closest('article')?.className).toContain('admin-product-card');

    view.unmount();
    getNewsMock.mockResolvedValue(pageOf({
      ...ACTIVE,
      image: '/news/blank.png',
      translations: { zh: { title: '' } },
    }));
    render(<AdminNews />);
    const fallback = await waitFor(() => screen.getByRole('img', { name: '新闻封面' }));
    expect(fallback.getAttribute('src')).toBe('/news/blank.png');
  });
});

describe('新闻已删除', () => {
  it('删除确认说明移入已删除后可以恢复', async () => {
    await renderList();
    fireEvent.click(screen.getByRole('button', { name: '删除' }));

    expect(screen.getByText('确定要删除这条新闻吗？删除后移入已删除，可以恢复。')).toBeDefined();
    expect(screen.queryByText('确定删除?')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
    await waitFor(() => expect(deleteNewsMock).toHaveBeenCalledWith(7));
  });

  it('已删除视图列出已删新闻，恢复调用 restore', async () => {
    await renderList();
    fireEvent.click(screen.getByRole('button', { name: '已删除' }));

    await waitFor(() => expect(screen.getByText('已删新闻')).toBeDefined());
    expect(getDeletedNewsMock).toHaveBeenCalledWith(0, 20, undefined);
    expect(screen.queryByText('在售新闻')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '恢复' }));
    await waitFor(() => expect(restoreNewsMock).toHaveBeenCalledWith(9));
  });

  it('已删除取数失败时不把在售行画成可恢复', async () => {
    getDeletedNewsMock.mockRejectedValue(new Error('down'));
    await renderList();
    fireEvent.click(screen.getByRole('button', { name: '已删除' }));

    await waitFor(() => expect(screen.getByText('获取已删除新闻失败')).toBeDefined());
    expect(screen.queryByText('在售新闻')).toBeNull();
    expect(screen.queryByRole('button', { name: '恢复' })).toBeNull();
  });

  it('已删除为空时有空态，并能回到主列表', async () => {
    getDeletedNewsMock.mockResolvedValue(pageOf(null));
    await renderList();
    fireEvent.click(screen.getByRole('button', { name: '已删除' }));

    await waitFor(() => expect(screen.getByText('已删除是空的')).toBeDefined());
    fireEvent.click(screen.getByRole('button', { name: '返回列表' }));
    await waitFor(() => expect(screen.getByText('在售新闻')).toBeDefined());
  });

  it('保存被拒绝时，同一句错误留在仍打开的编辑弹窗里', async () => {
    updateNewsMock.mockResolvedValue({ success: false, message: '封面地址不在允许的图片主机上' });
    await renderList();
    fireEvent.click(screen.getByRole('button', { name: '编辑' }));
    fireEvent.click(await screen.findByRole('button', { name: '保存' }));

    const dialog = await screen.findByRole('dialog', { name: '编辑新闻' });
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('封面地址不在允许的图片主机上');
    expect(dialog.contains(alert)).toBe(true);
    expect(screen.getAllByText('封面地址不在允许的图片主机上')).toHaveLength(1);
    expect(screen.getByRole('button', { name: '保存' })).toBeDefined();
  });

  it('保存请求抛错时，错误信息留在仍打开的编辑弹窗里', async () => {
    updateNewsMock.mockRejectedValue(new Error('已被他人修改，请刷新后重试'));
    await renderList();
    fireEvent.click(screen.getByRole('button', { name: '编辑' }));
    fireEvent.click(await screen.findByRole('button', { name: '保存' }));

    const dialog = await screen.findByRole('dialog', { name: '编辑新闻' });
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('已被他人修改，请刷新后重试');
    expect(dialog.contains(alert)).toBe(true);
    expect(screen.queryByText('保存失败')).toBeNull();
  });

  it('删除失败时错误留在确认弹窗里', async () => {
    deleteNewsMock.mockRejectedValue(new Error('nope'));
    await renderList();
    fireEvent.click(screen.getByRole('button', { name: '删除' }));
    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));

    const dialog = await screen.findByRole('dialog', { name: '确认删除' });
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('删除失败');
    expect(dialog.contains(alert)).toBe(true);
    expect(screen.getAllByText('删除失败')).toHaveLength(1);
    expect(screen.getByRole('button', { name: '确认删除' })).toBeDefined();
  });

  it('恢复失败仍写在页面横幅上', async () => {
    restoreNewsMock.mockRejectedValue(new Error('nope'));
    await renderList();
    fireEvent.click(screen.getByRole('button', { name: '已删除' }));
    await waitFor(() => expect(screen.getByText('已删新闻')).toBeDefined());
    fireEvent.click(screen.getByRole('button', { name: '恢复' }));

    await waitFor(() => expect(screen.getByText('恢复失败')).toBeDefined());
    expect(screen.queryByRole('dialog')).toBeNull();
    // KV-03：页面横幅现在带 role=alert，读屏会在失败时被打断。
    expect(screen.getByRole('alert').textContent).toContain('恢复失败');
  });
});

describe('新闻分类、排序和状态', () => {
  async function openEditor() {
    await renderList();
    fireEvent.click(screen.getByRole('button', { name: '编辑' }));
    await screen.findByRole('dialog', { name: '编辑新闻' });
  }

  it('分类和排序的标签连到控件，状态单选成一组', async () => {
    await openEditor();

    const category = screen.getByLabelText('分类') as HTMLSelectElement;
    expect(category.tagName).toBe('SELECT');
    expect(category.value).toBe('product');

    const sort = screen.getByLabelText('排序') as HTMLInputElement;
    expect(sort.type).toBe('number');
    expect(sort.min).toBe('0');
    expect(sort.max).toBe('2147483647');
    expect(sort.value).toBe('1');

    const status = screen.getByRole('group', { name: '状态' });
    expect(status.contains(screen.getByRole('radio', { name: '已发布' }))).toBe(true);
    expect(status.contains(screen.getByRole('radio', { name: '草稿' }))).toBe(true);
  });

  it('清空排序时先保持空白，失焦后才变成 0', async () => {
    await openEditor();
    const sort = screen.getByLabelText('排序') as HTMLInputElement;

    fireEvent.change(sort, { target: { value: '' } });
    expect(sort.value).toBe('');

    fireEvent.blur(sort);
    expect(sort.value).toBe('0');
  });

  it('保存时空排序记为 0', async () => {
    await openEditor();
    fireEvent.change(screen.getByLabelText('排序'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));

    await waitFor(() => expect(updateNewsMock).toHaveBeenCalledWith(7, expect.objectContaining({ sortOrder: 0 })));
  });

  it('超过 Integer 上限的排序在保存时收成 2147483647', async () => {
    await openEditor();
    const sort = screen.getByLabelText('排序') as HTMLInputElement;
    fireEvent.change(sort, { target: { value: '2147483648' } });
    expect(sort.value).toBe('2147483648');

    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(updateNewsMock).toHaveBeenCalledWith(7, expect.objectContaining({ sortOrder: 2147483647 })));
  });
});

describe('新闻封面地址长度', () => {
  async function openEditor() {
    await renderList();
    fireEvent.click(screen.getByRole('button', { name: '编辑' }));
    return (await screen.findByLabelText('封面图URL')) as HTMLInputElement;
  }

  it('封面框 maxLength 为 500，并有字段说明', async () => {
    const input = await openEditor();
    expect(input.getAttribute('maxlength')).toBe('500');
    expect(input.getAttribute('aria-describedby')).toBe('news-cover-hint');
    expect(document.getElementById('news-cover-hint')?.textContent).toBe('最多 500 字');
  });

  it('已有超长封面在字段下报错，点保存不提交', async () => {
    getNewsMock.mockResolvedValue(pageOf({ ...ACTIVE, image: 'a'.repeat(501) }));
    const input = await openEditor();

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('图片地址不能超过 500 字');
    expect(input.value).toBe('a'.repeat(501));
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    expect(updateNewsMock).not.toHaveBeenCalled();
  });

  it('绕过 maxLength 写入超过 500 字时拦截保存', async () => {
    const input = await openEditor();
    input.removeAttribute('maxlength');
    fireEvent.change(input, { target: { value: 'a'.repeat(501) } });

    expect(screen.getByRole('alert').textContent).toBe('图片地址不能超过 500 字');
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    expect(updateNewsMock).not.toHaveBeenCalled();
  });

  it('恰好 500 字可以保存', async () => {
    const input = await openEditor();
    const cover = 'a'.repeat(500);
    fireEvent.change(input, { target: { value: cover } });

    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(updateNewsMock).toHaveBeenCalledWith(7, expect.objectContaining({ image: cover })));
  });
});

describe('新闻标题搜索（KV-17）', () => {
  it('输入停 300ms 后按 trim 的关键词请求，搜索框上限 200', async () => {
    await renderList();
    const input = screen.getByRole('searchbox', { name: '搜索新闻标题' }) as HTMLInputElement;
    expect(input.maxLength).toBe(200);

    fireEvent.change(input, { target: { value: '  标题  ' } });
    await new Promise((resolve) => setTimeout(resolve, 350));
    await waitFor(() => expect(
      getNewsMock.mock.calls.some(call => call[0] === 0 && call[2] === '标题'),
    ).toBe(true));
  });
});
