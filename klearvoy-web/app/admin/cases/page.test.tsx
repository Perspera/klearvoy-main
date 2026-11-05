// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

/**
 * 案例管理页的「已删除」视图。口径与新闻页相同：确认文案说明可以恢复，
 * 已删除视图走已删除接口并能恢复，失败时不把在售行画成可恢复。
 */

const { getCasesMock, getDeletedCasesMock, deleteCaseMock, restoreCaseMock } = vi.hoisted(() => ({
  getCasesMock: vi.fn(),
  getDeletedCasesMock: vi.fn(),
  deleteCaseMock: vi.fn(),
  restoreCaseMock: vi.fn(),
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
      updateCase: vi.fn(),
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
    expect(getDeletedCasesMock).toHaveBeenCalledWith(0, 20);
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
});
