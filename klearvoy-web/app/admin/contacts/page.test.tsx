// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

/**
 * 后台询盘页的两处回归：
 * 1. 打开待处理记录会自动置为 PROCESSING —— 弹窗必须换成服务端返回的最新对象，
 *    否则不改状态下拉直接保存会把状态退回 PENDING；
 * 2. 列表必须分页取数，不能固定 `getContacts(0, 100)`（第 101 条起会静默不可见）。
 */

const { getContactsMock, updateContactMock } = vi.hoisted(() => ({
  getContactsMock: vi.fn(),
  updateContactMock: vi.fn(),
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
      getContacts: getContactsMock,
      updateContact: updateContactMock,
      deleteContact: vi.fn(),
    },
  };
});

import AdminContacts from './page';

const PENDING = {
  id: 1,
  name: '张三',
  email: 'a@b.c',
  message: '询价',
  status: 'PENDING',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

function pageOf(contacts: object[], totalPages = 1, totalElements = contacts.length) {
  return { success: true, data: { content: contacts, totalPages, totalElements } };
}

beforeEach(() => {
  getContactsMock.mockReset().mockResolvedValue(pageOf([PENDING]));
  updateContactMock.mockReset().mockResolvedValue({
    success: true,
    data: { ...PENDING, status: 'PROCESSING' },
  });
});

afterEach(cleanup);

describe('询盘详情：自动置为处理中后状态同步', () => {
  it('弹窗状态下拉以服务端返回对象为准（PROCESSING），不回退 PENDING', async () => {
    render(<AdminContacts />);
    await waitFor(() => expect(screen.getByRole('button', { name: '查看' })).toBeDefined());

    fireEvent.click(screen.getByRole('button', { name: '查看' }));
    await waitFor(() => expect(updateContactMock).toHaveBeenCalledWith(1, { status: 'PROCESSING' }));

    const select = screen.getByRole('combobox') as HTMLSelectElement;
    await waitFor(() => expect(select.value).toBe('PROCESSING'));
  });

  it('筛选条包含「处理中」', async () => {
    render(<AdminContacts />);
    await waitFor(() => expect(screen.getByText('张三')).toBeDefined());
    expect(screen.getByRole('button', { name: /处理中/ })).toBeDefined();
  });
});

describe('询盘列表分页', () => {
  it('第二页按 page=1、每页 20 条取数，而不是固定前 100 条', async () => {
    getContactsMock.mockImplementation((page: number) =>
      Promise.resolve(
        page === 0
          ? pageOf([PENDING], 2, 21)
          : pageOf([{ ...PENDING, id: 2, name: '李四' }], 2, 21),
      ),
    );

    render(<AdminContacts />);
    await waitFor(() => expect(screen.getByText('张三')).toBeDefined());

    fireEvent.click(screen.getByRole('button', { name: '下一页' }));
    await waitFor(() => expect(screen.getByText('李四')).toBeDefined());

    expect(getContactsMock).toHaveBeenLastCalledWith(1, 20);
  });
});
