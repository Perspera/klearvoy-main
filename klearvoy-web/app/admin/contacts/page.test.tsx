// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

/**
 * 后台询盘页的两处回归：
 * 1. 打开待处理记录会自动置为 PROCESSING —— 弹窗必须换成服务端返回的最新对象，
 *    否则不改状态下拉直接保存会把状态退回 PENDING；
 * 2. 列表必须分页取数，不能固定 `getContacts(0, 100)`（第 101 条起会静默不可见）。
 */

const { getContactsMock, updateContactMock, deleteContactMock, downloadContactsCsvMock } = vi.hoisted(() => ({
  getContactsMock: vi.fn(),
  updateContactMock: vi.fn(),
  deleteContactMock: vi.fn(),
  downloadContactsCsvMock: vi.fn(),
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
      deleteContact: deleteContactMock,
      downloadContactsCsv: downloadContactsCsvMock,
    },
  };
});

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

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
  deleteContactMock.mockReset().mockResolvedValue({ success: true });
  downloadContactsCsvMock.mockReset();
});

afterEach(cleanup);

describe('询盘详情：自动置为处理中后状态同步', () => {
  it('弹窗状态下拉以服务端返回对象为准（PROCESSING），不回退 PENDING', async () => {
    render(<AdminContacts />);
    await waitFor(() => expect(screen.getByRole('button', { name: '查看' })).toBeDefined());

    fireEvent.click(screen.getByRole('button', { name: '查看' }));
    await waitFor(() => expect(updateContactMock).toHaveBeenCalledWith(1, { status: 'PROCESSING' }));

    const select = screen.getByLabelText('状态') as HTMLSelectElement;
    expect(select.id).toBe('contact-status');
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

    expect(getContactsMock).toHaveBeenLastCalledWith(1, 20, undefined, undefined);
  });
});

describe('管理员回复长度', () => {
  const completed = { ...PENDING, status: 'COMPLETED' };

  async function openCompleted() {
    getContactsMock.mockResolvedValue(pageOf([completed]));
    render(<AdminContacts />);
    await waitFor(() => expect(screen.getByRole('button', { name: '查看' })).toBeDefined());
    fireEvent.click(screen.getByRole('button', { name: '查看' }));
    return (await screen.findByLabelText('管理员回复')) as HTMLTextAreaElement;
  }

  it('回复框 maxLength 为 2000', async () => {
    const box = await openCompleted();
    expect(box.getAttribute('maxlength')).toBe('2000');
  });

  it('已入库的超长回复在字段下报错，点保存不提交', async () => {
    getContactsMock.mockResolvedValue(pageOf([{ ...completed, adminReply: '回'.repeat(2001) }]));
    render(<AdminContacts />);
    await waitFor(() => expect(screen.getByRole('button', { name: '查看' })).toBeDefined());
    fireEvent.click(screen.getByRole('button', { name: '查看' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('回复内容不能超过 2000 字');
    expect((screen.getByLabelText('管理员回复') as HTMLTextAreaElement).value).toBe('回'.repeat(2001));
    fireEvent.click(screen.getByRole('button', { name: '发送回复' }));
    expect(updateContactMock).not.toHaveBeenCalled();
  });

  it('绕过 maxLength 写入超过 2000 字时拦截保存', async () => {
    const box = await openCompleted();
    box.removeAttribute('maxlength');
    fireEvent.change(box, { target: { value: '回'.repeat(2001) } });

    expect(screen.getByRole('alert').textContent).toBe('回复内容不能超过 2000 字');
    fireEvent.click(screen.getByRole('button', { name: '发送回复' }));
    expect(updateContactMock).not.toHaveBeenCalled();
  });

  it('恰好 2000 字可以保存', async () => {
    updateContactMock.mockResolvedValue({ success: true, data: completed });
    const box = await openCompleted();
    const reply = '回'.repeat(2000);
    fireEvent.change(box, { target: { value: reply } });

    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '发送回复' }));
    await waitFor(() => expect(updateContactMock).toHaveBeenCalledWith(1, { status: 'COMPLETED', adminReply: reply }));
  });
});

describe('联系弹窗里的保存和删除失败', () => {
  const completed = { ...PENDING, status: 'COMPLETED' };

  it('保存被拒绝时，同一句错误留在仍打开的详情弹窗里', async () => {
    getContactsMock.mockResolvedValue(pageOf([completed]));
    updateContactMock.mockResolvedValue({ success: false, message: '状态不能这样改' });
    render(<AdminContacts />);
    await waitFor(() => expect(screen.getByRole('button', { name: '查看' })).toBeDefined());
    fireEvent.click(screen.getByRole('button', { name: '查看' }));
    fireEvent.click(await screen.findByRole('button', { name: '发送回复' }));

    const dialog = await screen.findByRole('dialog', { name: '张三' });
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('状态不能这样改');
    expect(dialog.contains(alert)).toBe(true);
    expect(screen.getAllByText('状态不能这样改')).toHaveLength(1);
    expect(screen.getByRole('button', { name: '发送回复' })).toBeDefined();
  });

  it('保存请求抛错时，详情弹窗仍打开并显示更新失败', async () => {
    getContactsMock.mockResolvedValue(pageOf([completed]));
    updateContactMock.mockRejectedValue(new Error('network'));
    render(<AdminContacts />);
    await waitFor(() => expect(screen.getByRole('button', { name: '查看' })).toBeDefined());
    fireEvent.click(screen.getByRole('button', { name: '查看' }));
    fireEvent.click(await screen.findByRole('button', { name: '发送回复' }));

    const dialog = await screen.findByRole('dialog', { name: '张三' });
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('更新失败');
    expect(dialog.contains(alert)).toBe(true);
    expect(screen.getAllByText('更新失败')).toHaveLength(1);
  });

  it('删除被拒绝时，同一句错误留在确认弹窗里', async () => {
    deleteContactMock.mockResolvedValue({ success: false, message: '该记录无法删除' });
    render(<AdminContacts />);
    await waitFor(() => expect(screen.getByRole('button', { name: '删除' })).toBeDefined());
    fireEvent.click(screen.getByRole('button', { name: '删除' }));
    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));

    const dialog = await screen.findByRole('dialog', { name: '确认删除' });
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('该记录无法删除');
    expect(dialog.contains(alert)).toBe(true);
    expect(screen.getAllByText('该记录无法删除')).toHaveLength(1);
    expect(screen.getByRole('button', { name: '确认删除' })).toBeDefined();
  });

  it('导出失败仍写在页面横幅上', async () => {
    downloadContactsCsvMock.mockRejectedValue(new Error('导出失败'));
    render(<AdminContacts />);
    await waitFor(() => expect(screen.getByRole('button', { name: /导出/ })).toBeDefined());
    fireEvent.click(screen.getByRole('button', { name: /导出/ }));

    await waitFor(() => expect(screen.getByText('导出失败')).toBeDefined());
    expect(screen.queryByRole('dialog')).toBeNull();
    // KV-03：页面横幅现在带 role=alert，读屏会在失败时被打断。
    expect(screen.getByRole('alert').textContent).toContain('导出失败');
  });
});

describe('询盘搜索（KV-17）', () => {
  it('输入停 300ms 后按 trim 的关键词发请求，搜索框上限 255', async () => {
    render(<AdminContacts />);
    await waitFor(() => expect(screen.getByText('张三')).toBeDefined());

    const input = screen.getByRole('searchbox', { name: '搜索联系记录' }) as HTMLInputElement;
    expect(input.maxLength).toBe(255);
    fireEvent.change(input, { target: { value: '  张三  ' } });

    await new Promise((resolve) => setTimeout(resolve, 350));
    await waitFor(() => expect(
      getContactsMock.mock.calls.some(call => call[0] === 0 && call[3] === '张三'),
    ).toBe(true));
  });
});
