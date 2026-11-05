// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

/**
 * 文件库删掉当前页最后一条时要退回上一页。
 * 新闻 / 案例 / 联系人已经这样做；这里钉住文件库不要停在「空列表 + 页码 N」。
 */

const { getAllFilesMock, deleteFileMock } = vi.hoisted(() => ({
  getAllFilesMock: vi.fn(),
  deleteFileMock: vi.fn(),
}));

vi.mock('@/lib/api', () => ({
  apiClient: {
    getAllFiles: getAllFilesMock,
    deleteFile: deleteFileMock,
    getFileDownloadUrl: vi.fn(),
    uploadFile: vi.fn(),
  },
}));

import AdminFiles from './page';

function file(id: number, originalName: string) {
  return {
    id,
    originalName,
    fileName: originalName,
    fileUrl: 'https://example.com/f.pdf',
    fileType: 'application/pdf',
    fileSize: 2048,
    suffix: 'pdf',
    businessType: 'document',
    uploaderName: '管理员',
    sensitive: false,
    createdAt: '2026-01-01T00:00:00Z',
  };
}

const first = file(1, '首页文件.pdf');
const last = file(21, '末页文件.pdf');
const lastOther = file(22, '末页另一份.pdf');

function pageOf(rows: object[], totalPages: number) {
  return { success: true, data: { content: rows, totalPages } };
}

beforeEach(() => {
  window.confirm = vi.fn(() => true);
  deleteFileMock.mockReset().mockResolvedValue({ success: true });
});

afterEach(() => {
  cleanup();
});

async function openSecondPage(rows: object[]) {
  getAllFilesMock.mockImplementation(async (page: number) => {
    if (page > 0) return pageOf(rows, 2);
    return pageOf([first], 2);
  });
  render(<AdminFiles />);
  await screen.findByText('首页文件.pdf');
  fireEvent.click(screen.getByRole('button', { name: '下一页' }));
  await screen.findByText((rows[0] as { originalName: string }).originalName);
}

describe('文件库删除后退页', () => {
  it('删掉第二页最后一条时退回上一页', async () => {
    await openSecondPage([last]);
    const before = getAllFilesMock.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: '删除' }));
    await waitFor(() => expect(screen.getByText('首页文件.pdf')).toBeTruthy());
    const later = getAllFilesMock.mock.calls.slice(before);
    expect(later.map((call) => call[0])).toEqual([0]);
    expect(deleteFileMock).toHaveBeenCalledWith(21);
    expect(screen.queryByText('末页文件.pdf')).toBeNull();
  });

  it('第二页还有别的文件时停在本页', async () => {
    await openSecondPage([last, lastOther]);
    const before = getAllFilesMock.mock.calls.length;
    fireEvent.click(screen.getAllByRole('button', { name: '删除' })[0]!);
    await waitFor(() => {
      const later = getAllFilesMock.mock.calls.slice(before);
      expect(later.map((call) => call[0])).toEqual([1]);
    });
    expect(screen.getByText('末页另一份.pdf')).toBeTruthy();
  });

  it('第一页只剩一条时原地刷新', async () => {
    getAllFilesMock.mockResolvedValue(pageOf([first], 1));
    render(<AdminFiles />);
    await screen.findByText('首页文件.pdf');
    const before = getAllFilesMock.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: '删除' }));
    await waitFor(() => expect(getAllFilesMock.mock.calls.length).toBeGreaterThan(before));
    expect(getAllFilesMock.mock.calls.slice(before).every((call) => call[0] === 0)).toBe(true);
  });

  it('取消确认不删除也不翻页', async () => {
    window.confirm = vi.fn(() => false);
    await openSecondPage([last]);
    const before = getAllFilesMock.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: '删除' }));
    expect(deleteFileMock).not.toHaveBeenCalled();
    expect(getAllFilesMock.mock.calls.length).toBe(before);
    expect(screen.getByText('末页文件.pdf')).toBeTruthy();
  });
});
