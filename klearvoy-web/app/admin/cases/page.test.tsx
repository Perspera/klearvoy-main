// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

/**
 * 案例管理页的「已删除」视图。口径与新闻页相同：确认文案说明可以恢复，
 * 已删除视图走已删除接口并能恢复，失败时不把在售行画成可恢复。
 */

const { getCasesMock, getDeletedCasesMock, deleteCaseMock, restoreCaseMock, updateCaseMock } = vi.hoisted(() => ({
  getCasesMock: vi.fn(),
  getDeletedCasesMock: vi.fn(),
  deleteCaseMock: vi.fn(),
  restoreCaseMock: vi.fn(),
  updateCaseMock: vi.fn(),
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
      getCases: getCasesMock,
      getDeletedCases: getDeletedCasesMock,
      deleteCase: deleteCaseMock,
      restoreCase: restoreCaseMock,
      createCase: vi.fn(),
      updateCase: updateCaseMock,
    },
  };
});

import AdminCases from './page';

const ACTIVE = {
  id: 7,
  sector: 'office',
  image: '',
  status: 'PUBLISHED',
  sortOrder: 1,
  createdAt: '2026-01-02T00:00:00',
  translations: { zh: { title: '在售案例' } },
};

const DELETED = {
  id: 9,
  sector: 'hotel',
  image: '',
  status: 'PUBLISHED',
  sortOrder: 2,
  createdAt: '2026-01-01T00:00:00',
  translations: { zh: { title: '已删案例' } },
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
  getCasesMock.mockReset().mockResolvedValue(pageOf(ACTIVE));
  getDeletedCasesMock.mockReset().mockResolvedValue(pageOf(DELETED));
  deleteCaseMock.mockReset().mockResolvedValue({ success: true, data: null });
  restoreCaseMock.mockReset().mockResolvedValue({ success: true, data: null });
  updateCaseMock.mockReset().mockResolvedValue({ success: true, data: null });
});

afterEach(() => {
  cleanup();
});

async function renderList() {
  render(<AdminCases />);
  await waitFor(() => expect(screen.getByText('在售案例')).toBeDefined());
}

describe('案例列表封面', () => {
  it('表格和卡片的封面替代文本用行标题，没有标题时用案例封面', async () => {
    getCasesMock.mockResolvedValue(pageOf({ ...ACTIVE, image: '/cases/cover.png' }));
    const view = render(<AdminCases />);
    const thumb = await waitFor(() => screen.getByRole('img', { name: '在售案例' }));
    expect(thumb.getAttribute('src')).toBe('/cases/cover.png');
    expect(document.querySelector('.admin-count')?.textContent).toBe('1');

    fireEvent.click(screen.getByRole('button', { name: '卡片' }));
    expect(screen.getByRole('img', { name: '在售案例' }).getAttribute('src')).toBe('/cases/cover.png');

    view.unmount();
    getCasesMock.mockResolvedValue(pageOf({
      ...ACTIVE,
      image: '/cases/blank.png',
      translations: { zh: { title: '' } },
    }));
    render(<AdminCases />);
    const fallback = await waitFor(() => screen.getByRole('img', { name: '案例封面' }));
    expect(fallback.getAttribute('src')).toBe('/cases/blank.png');
  });
});

describe('案例已删除', () => {
  it('删除确认说明移入已删除后可以恢复', async () => {
    await renderList();
    fireEvent.click(screen.getByRole('button', { name: '删除' }));

    expect(screen.getByText('确定要删除这条案例吗？删除后移入已删除，可以恢复。')).toBeDefined();
    expect(screen.queryByText('确定删除?')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
    await waitFor(() => expect(deleteCaseMock).toHaveBeenCalledWith(7));
  });

  it('已删除视图列出已删案例，恢复调用 restore', async () => {
    await renderList();
    fireEvent.click(screen.getByRole('button', { name: '已删除' }));

    await waitFor(() => expect(screen.getByText('已删案例')).toBeDefined());
    expect(getDeletedCasesMock).toHaveBeenCalledWith(0, 20, undefined);
    expect(screen.queryByText('在售案例')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '恢复' }));
    await waitFor(() => expect(restoreCaseMock).toHaveBeenCalledWith(9));
  });

  it('已删除取数失败时不把在售行画成可恢复', async () => {
    getDeletedCasesMock.mockRejectedValue(new Error('down'));
    await renderList();
    fireEvent.click(screen.getByRole('button', { name: '已删除' }));

    await waitFor(() => expect(screen.getByText('获取已删除案例失败')).toBeDefined());
    expect(screen.queryByText('在售案例')).toBeNull();
    expect(screen.queryByRole('button', { name: '恢复' })).toBeNull();
  });

  it('保存被拒绝时，同一句错误留在仍打开的编辑弹窗里', async () => {
    updateCaseMock.mockResolvedValue({ success: false, message: '封面地址不在允许的图片主机上' });
    await renderList();
    fireEvent.click(screen.getByRole('button', { name: '编辑' }));
    fireEvent.click(await screen.findByRole('button', { name: '保存' }));

    const dialog = await screen.findByRole('dialog', { name: '编辑案例' });
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('封面地址不在允许的图片主机上');
    expect(dialog.contains(alert)).toBe(true);
    expect(screen.getAllByText('封面地址不在允许的图片主机上')).toHaveLength(1);
    expect(screen.getByRole('button', { name: '保存' })).toBeDefined();
  });

  it('保存请求抛错时，错误信息留在仍打开的编辑弹窗里', async () => {
    updateCaseMock.mockRejectedValue(new Error('已被他人修改，请刷新后重试'));
    await renderList();
    fireEvent.click(screen.getByRole('button', { name: '编辑' }));
    fireEvent.click(await screen.findByRole('button', { name: '保存' }));

    const dialog = await screen.findByRole('dialog', { name: '编辑案例' });
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('已被他人修改，请刷新后重试');
    expect(dialog.contains(alert)).toBe(true);
    expect(screen.queryByText('保存失败')).toBeNull();
  });

  it('删除失败时错误留在确认弹窗里', async () => {
    deleteCaseMock.mockRejectedValue(new Error('nope'));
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
    restoreCaseMock.mockRejectedValue(new Error('nope'));
    await renderList();
    fireEvent.click(screen.getByRole('button', { name: '已删除' }));
    await waitFor(() => expect(screen.getByText('已删案例')).toBeDefined());
    fireEvent.click(screen.getByRole('button', { name: '恢复' }));

    await waitFor(() => expect(screen.getByText('恢复失败')).toBeDefined());
    expect(screen.queryByRole('dialog')).toBeNull();
    // KV-03：页面横幅现在带 role=alert，读屏会在失败时被打断。
    expect(screen.getByRole('alert').textContent).toContain('恢复失败');
  });
});

describe('案例行业、排序和状态', () => {
  async function openEditor() {
    await renderList();
    fireEvent.click(screen.getByRole('button', { name: '编辑' }));
    await screen.findByRole('dialog', { name: '编辑案例' });
  }

  it('行业和排序的标签连到控件，状态单选成一组', async () => {
    await openEditor();

    const sector = screen.getByLabelText('行业') as HTMLSelectElement;
    expect(sector.tagName).toBe('SELECT');
    expect(sector.value).toBe('office');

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
    fireEvent.change(screen.getByLabelText('行业'), { target: { value: 'hotel' } });
    fireEvent.change(screen.getByLabelText('排序'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));

    await waitFor(() => expect(updateCaseMock).toHaveBeenCalledWith(
      7,
      expect.objectContaining({ sector: 'hotel', sortOrder: 0 }),
    ));
  });

  it('超过 Integer 上限的排序在保存时收成 2147483647', async () => {
    await openEditor();
    const sort = screen.getByLabelText('排序') as HTMLInputElement;
    fireEvent.change(sort, { target: { value: '2147483648' } });
    expect(sort.value).toBe('2147483648');

    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(updateCaseMock).toHaveBeenCalledWith(7, expect.objectContaining({ sortOrder: 2147483647 })));
  });
});

describe('案例封面地址长度', () => {
  async function openEditor() {
    await renderList();
    fireEvent.click(screen.getByRole('button', { name: '编辑' }));
    return (await screen.findByLabelText('封面图URL')) as HTMLInputElement;
  }

  it('封面框 maxLength 为 500，并有字段说明', async () => {
    const input = await openEditor();
    expect(input.getAttribute('maxlength')).toBe('500');
    expect(input.getAttribute('aria-describedby')).toBe('case-cover-hint');
    expect(document.getElementById('case-cover-hint')?.textContent).toBe('最多 500 字');
  });

  it('已有超长封面在字段下报错，点保存不提交', async () => {
    getCasesMock.mockResolvedValue(pageOf({ ...ACTIVE, image: 'a'.repeat(501) }));
    const input = await openEditor();

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('图片地址不能超过 500 字');
    expect(input.value).toBe('a'.repeat(501));
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    expect(updateCaseMock).not.toHaveBeenCalled();
  });

  it('绕过 maxLength 写入超过 500 字时拦截保存', async () => {
    const input = await openEditor();
    input.removeAttribute('maxlength');
    fireEvent.change(input, { target: { value: 'a'.repeat(501) } });

    expect(screen.getByRole('alert').textContent).toBe('图片地址不能超过 500 字');
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    expect(updateCaseMock).not.toHaveBeenCalled();
  });

  it('恰好 500 字可以保存', async () => {
    const input = await openEditor();
    const cover = 'a'.repeat(500);
    fireEvent.change(input, { target: { value: cover } });

    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(updateCaseMock).toHaveBeenCalledWith(7, expect.objectContaining({ image: cover })));
  });
});

describe('案例标题搜索（KV-17）', () => {
  it('输入停 300ms 后按 trim 的关键词请求，搜索框上限 200', async () => {
    await renderList();
    const input = screen.getByRole('searchbox', { name: '搜索案例标题' }) as HTMLInputElement;
    expect(input.maxLength).toBe(200);

    fireEvent.change(input, { target: { value: '  幕墙  ' } });
    await new Promise((resolve) => setTimeout(resolve, 350));
    await waitFor(() => expect(
      getCasesMock.mock.calls.some(call => call[0] === 0 && call[2] === '幕墙'),
    ).toBe(true));
  });
});
