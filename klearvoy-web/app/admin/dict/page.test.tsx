// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

/**
 * 字典管理页的写入路径（六个字典 tab 共用一套分派）。
 *
 * 收敛之前，`create` / `update` / `remove` 各有一条 6 路 `if/else` 链（共 18 个分支），
 * 校验与载荷拼装也在新建/更新两处各写了一遍。这类"三份分派"的坏法全都**不报错**：
 * 某个 tab 少一个分支，点"保存"就没反应；两遍校验漏改一边，就变成"能建不能改"。
 *
 * 这里钉住三件收敛后最容易回退的事：
 * <ol>
 *   <li>材质/安装的**编码留空时不传** —— 后端更新是 `if (code != null) setCode(code)`，
 *       传空串会把已有编码清空（这是收敛时最容易顺手写错的一处）；</li>
 *   <li>删除失败要把**后端原因**显示出来 —— 收敛前 `remove` 那条 `catch {}` 把 409 的
 *       「该材质被 3 个产品引用」吞成了「删除失败」，而那正是运营唯一能自救的信息；</li>
 *   <li>删除**不重置**表单 —— 运营可能正编辑着另一行，关掉面板等于静默丢掉未保存的改动。</li>
 * </ol>
 */

const {
  createMaterialMock,
  deleteMaterialMock,
  createSeriesMock,
  getMaterialsMock,
} = vi.hoisted(() => ({
  createMaterialMock: vi.fn(),
  deleteMaterialMock: vi.fn(),
  createSeriesMock: vi.fn(),
  getMaterialsMock: vi.fn(),
}));

vi.mock('@/lib/api', () => ({
  apiClient: {
    getSeries: vi.fn().mockResolvedValue({ success: true, data: [] }),
    getMaterials: getMaterialsMock,
    getInstallationMethods: vi.fn().mockResolvedValue({ success: true, data: [] }),
    getProductCategoriesAdmin: vi.fn().mockResolvedValue({ success: true, data: [] }),
    getProductStylesAdmin: vi.fn().mockResolvedValue({ success: true, data: [] }),
    getSurfaceFinishesAdmin: vi.fn().mockResolvedValue({ success: true, data: [] }),
    createSeries: createSeriesMock,
    updateSeries: vi.fn(),
    deleteSeries: vi.fn(),
    createMaterial: createMaterialMock,
    updateMaterial: vi.fn(),
    deleteMaterial: deleteMaterialMock,
    createInstallMethod: vi.fn(),
    updateInstallMethod: vi.fn(),
    deleteInstallMethod: vi.fn(),
    createProductCategory: vi.fn(),
    updateProductCategory: vi.fn(),
    deleteProductCategory: vi.fn(),
    createProductStyle: vi.fn(),
    updateProductStyle: vi.fn(),
    deleteProductStyle: vi.fn(),
    createSurfaceFinish: vi.fn(),
    updateSurfaceFinish: vi.fn(),
    deleteSurfaceFinish: vi.fn(),
  },
}));

// 译文面板与本用例无关（材质 tab 根本不渲染它），替身掉省掉一整棵 i18n 依赖。
vi.mock('@/components/admin/TranslationsPanel', () => ({ default: () => null }));

import AdminDict from './page';

/** 切到某个 tab（tab 按钮的文字就是标签）。 */
function switchTab(label: string) {
  fireEvent.click(screen.getByRole('button', { name: label }));
}

beforeEach(() => {
  createMaterialMock.mockReset().mockResolvedValue({ success: true, data: null });
  deleteMaterialMock.mockReset().mockResolvedValue({ success: true, data: null });
  createSeriesMock.mockReset().mockResolvedValue({ success: true, data: null });
  // 一行材质，让表格有可点的「编辑 / 删除」。
  getMaterialsMock.mockReset().mockResolvedValue({
    success: true,
    data: [{ id: 11, code: 'SS', name: '不锈钢', version: 1, translations: undefined }],
  });
  // `confirm` 在 jsdom 里没有实现；删除流程靠它挡一道，这里放行。
  vi.stubGlobal('confirm', () => true);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('字典管理页的写入路径', () => {
  /** 切到材质 tab 并等表格出来（列表取数是异步的，`useAdminFetch` 用的是真实现）。 */
  async function openMaterialTab() {
    render(<AdminDict />);
    switchTab('材质');
    await waitFor(() => expect(screen.getByRole('button', { name: '删除' })).toBeDefined());
  }

  it('材质：填了编码就一起提交', async () => {
    await openMaterialTab();
    fireEvent.click(screen.getByRole('button', { name: '+ 新增' }));
    fireEvent.change(screen.getByPlaceholderText('编码'), { target: { value: 'BR' } });
    fireEvent.change(screen.getByPlaceholderText('名称'), { target: { value: '黄铜' } });
    fireEvent.click(screen.getByRole('button', { name: '创建' }));

    await waitFor(() => expect(createMaterialMock).toHaveBeenCalledTimes(1));
    expect(createMaterialMock).toHaveBeenCalledWith({ code: 'BR', name: '黄铜' });
  });

  it('材质：编码留空时**不传** code（传空串会把已有编码清掉）', async () => {
    await openMaterialTab();
    fireEvent.click(screen.getByRole('button', { name: '+ 新增' }));
    fireEvent.change(screen.getByPlaceholderText('名称'), { target: { value: '黄铜' } });
    fireEvent.click(screen.getByRole('button', { name: '创建' }));

    await waitFor(() => expect(createMaterialMock).toHaveBeenCalledTimes(1));
    expect(createMaterialMock).toHaveBeenCalledWith({ name: '黄铜' });
  });

  it('材质：名称为空时拦在本地，不发请求', async () => {
    await openMaterialTab();
    fireEvent.click(screen.getByRole('button', { name: '+ 新增' }));
    fireEvent.click(screen.getByRole('button', { name: '创建' }));

    expect(createMaterialMock).not.toHaveBeenCalled();
    expect(screen.getByText('请输入名称')).toBeDefined();
  });

  it('删除失败：显示后端原因（不是一律「删除失败」）', async () => {
    deleteMaterialMock.mockRejectedValue(new Error('该材质被 3 个产品引用'));
    await openMaterialTab();
    fireEvent.click(screen.getByRole('button', { name: '删除' }));

    await waitFor(() => expect(screen.getByText('该材质被 3 个产品引用')).toBeDefined());
  });

  it('删除成功：重新取数，且**不**把正在编辑的面板关掉', async () => {
    await openMaterialTab();
    // 先打开某一行进入编辑态
    fireEvent.click(screen.getByRole('button', { name: '编辑' }));
    expect(screen.getByRole('button', { name: '保存' })).toBeDefined();
    const loadsBefore = getMaterialsMock.mock.calls.length;

    fireEvent.click(screen.getByRole('button', { name: '删除' }));

    await waitFor(() => expect(deleteMaterialMock).toHaveBeenCalledWith(11));
    // 删除后重新取数（列表要少一行）
    await waitFor(() => expect(getMaterialsMock.mock.calls.length).toBeGreaterThan(loadsBefore));
    // 编辑面板仍在 —— 关掉它会静默丢掉运营没保存的改动
    expect(screen.getByRole('button', { name: '保存' })).toBeDefined();
  });
});
