// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AdminLogs from './page';

/**
 * 操作日志的中文名和页脚总数。
 * 动作、目标各用一份映射，筛选下拉和列表单元格读同一份。
 * 页脚条数来自接口的 totalElements，不按本页行数估算。
 */

const { getOperationLogsMock } = vi.hoisted(() => ({
  getOperationLogsMock: vi.fn(),
}));

vi.mock('@/lib/api', () => ({
  apiClient: {
    getOperationLogs: getOperationLogsMock,
  },
}));

const ROWS = [
  { id: 1, action: 'RESTORE', targetType: 'NEWS', createdAt: '2026-03-01T08:00:00Z', operatorName: '甲', targetName: '新闻甲' },
  { id: 2, action: 'PURGE', targetType: 'CASE', createdAt: '2026-03-01T08:01:00Z', operatorName: '乙', targetName: '案例乙' },
  { id: 3, action: 'TRANSLATE', targetType: 'PRODUCT_CATEGORY', createdAt: '2026-03-01T08:02:00Z', operatorName: '丙', targetName: '类目丙' },
  { id: 4, action: 'REVIEW', targetType: 'PRODUCT_STYLE', createdAt: '2026-03-01T08:03:00Z', operatorName: '丁', targetName: '风格丁' },
  { id: 5, action: 'UNREVIEW', targetType: 'SURFACE_FINISH', createdAt: '2026-03-01T08:04:00Z', operatorName: '戊', targetName: '表面戊' },
  { id: 6, action: 'UPDATE', targetType: 'TRANSLATION_CONFIG', createdAt: '2026-03-01T08:05:00Z', operatorName: '己', targetName: '-' },
];

function pageOf() {
  return {
    success: true,
    data: {
      content: ROWS,
      totalPages: 2,
      totalElements: 25,
    },
  };
}

describe('操作日志中文名与页脚', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('列表和筛选使用补齐后的中文名，页脚带上总条数', async () => {
    getOperationLogsMock.mockResolvedValue(pageOf());
    render(<AdminLogs />);

    const table = await screen.findByRole('table');
    const cells = within(table);
    expect(cells.getByText('恢复')).toBeTruthy();
    expect(cells.getByText('彻底清除')).toBeTruthy();
    expect(cells.getByText('机翻')).toBeTruthy();
    expect(cells.getByText('校对')).toBeTruthy();
    expect(cells.getByText('撤销校对')).toBeTruthy();
    expect(cells.getByText('新闻')).toBeTruthy();
    expect(cells.getByText('案例')).toBeTruthy();
    expect(cells.getByText('产品类目')).toBeTruthy();
    expect(cells.getByText('风格系列')).toBeTruthy();
    expect(cells.getByText('表面处理')).toBeTruthy();
    expect(cells.getByText('机翻配置')).toBeTruthy();
    expect(screen.getByText('第 1–20 条，共 25 条')).toBeTruthy();
    expect(document.querySelector('.admin-count')?.textContent).toBe('25');

    const actions = screen.getByRole('combobox', { name: '动作' });
    const types = screen.getByRole('combobox', { name: '目标类型' });
    for (const label of ['恢复', '彻底清除', '机翻', '校对', '撤销校对', '导出']) {
      expect(within(actions).getByRole('option', { name: label })).toBeTruthy();
    }
    for (const label of ['新闻', '案例', '产品类目', '风格系列', '表面处理', '机翻配置']) {
      expect(within(types).getByRole('option', { name: label })).toBeTruthy();
    }

    expect(getOperationLogsMock).toHaveBeenCalledWith(0, 20, undefined, undefined);

    const user = userEvent.setup();
    await user.selectOptions(actions, 'RESTORE');
    await waitFor(() => expect(getOperationLogsMock).toHaveBeenCalledWith(0, 20, 'RESTORE', undefined));
    await user.selectOptions(types, 'NEWS');
    await waitFor(() => expect(getOperationLogsMock).toHaveBeenCalledWith(0, 20, 'RESTORE', 'NEWS'));
  });

  it('筛选落空提示没有匹配，未筛选仍提示暂无', async () => {
    getOperationLogsMock.mockResolvedValue({
      success: true,
      data: { content: [], totalPages: 0, totalElements: 0 },
    });
    render(<AdminLogs />);
    expect(await screen.findByRole('heading', { name: '暂无操作日志' })).toBeTruthy();

    const user = userEvent.setup();
    await user.selectOptions(screen.getByRole('combobox', { name: '动作' }), 'DELETE');
    expect(await screen.findByRole('heading', { name: '没有匹配的操作日志' })).toBeTruthy();

    await user.selectOptions(screen.getByRole('combobox', { name: '动作' }), '');
    expect(await screen.findByRole('heading', { name: '暂无操作日志' })).toBeTruthy();

    await user.selectOptions(screen.getByRole('combobox', { name: '目标类型' }), 'FILE');
    expect(await screen.findByRole('heading', { name: '没有匹配的操作日志' })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: '清除筛选' }));
    expect(await screen.findByRole('heading', { name: '暂无操作日志' })).toBeTruthy();
  });
});
