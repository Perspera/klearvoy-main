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
  getMaterialsAdminMock,
  getInstallationMethodsAdminMock,
  getSeriesMock,
  getSeriesAdminMock,
  updateMaterialMock,
  updateSeriesMock,
} = vi.hoisted(() => ({
  createMaterialMock: vi.fn(),
  deleteMaterialMock: vi.fn(),
  createSeriesMock: vi.fn(),
  getMaterialsMock: vi.fn(),
  getMaterialsAdminMock: vi.fn(),
  getInstallationMethodsAdminMock: vi.fn(),
  getSeriesMock: vi.fn(),
  getSeriesAdminMock: vi.fn(),
  updateMaterialMock: vi.fn(),
  updateSeriesMock: vi.fn(),
}));

vi.mock('@/lib/api', () => ({
  apiClient: {
    getSeries: getSeriesMock,
    getSeriesAdmin: getSeriesAdminMock,
    getMaterials: getMaterialsMock,
    getMaterialsAdmin: getMaterialsAdminMock,
    getInstallationMethods: vi.fn().mockResolvedValue({ success: true, data: [] }),
    getInstallationMethodsAdmin: getInstallationMethodsAdminMock,
    getProductCategoriesAdmin: vi.fn().mockResolvedValue({ success: true, data: [] }),
    getProductStylesAdmin: vi.fn().mockResolvedValue({ success: true, data: [] }),
    getSurfaceFinishesAdmin: vi.fn().mockResolvedValue({ success: true, data: [] }),
    createSeries: createSeriesMock,
    updateSeries: updateSeriesMock,
    deleteSeries: vi.fn(),
    createMaterial: createMaterialMock,
    updateMaterial: updateMaterialMock,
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

// 译文面板与材质用例无关。系列用例要核对「编辑模型」里到底有哪些语言，
// 所以替身把表单值原样吐出来，省掉一整棵 i18n 依赖。
vi.mock('@/components/admin/TranslationsPanel', () => ({
  default: ({ value }: { value?: unknown }) => (
    <pre data-testid="dict-translation-form">{JSON.stringify(value ?? {})}</pre>
  ),
}));

import AdminDict from './page';

/** 切到某个 tab（tab 按钮的文字就是标签）。 */
function switchTab(label: string) {
  fireEvent.click(screen.getByRole('button', { name: label }));
}

beforeEach(() => {
  createMaterialMock.mockReset().mockResolvedValue({ success: true, data: null });
  deleteMaterialMock.mockReset().mockResolvedValue({ success: true, data: null });
  createSeriesMock.mockReset().mockResolvedValue({ success: true, data: null });
  updateSeriesMock.mockReset().mockResolvedValue({ success: true, data: null });
  // 默认两条列表都空。系列用例会分别塞「公开列表（无 draft）」和「管理端列表（含 draft）」。
  getSeriesMock.mockReset().mockResolvedValue({ success: true, data: [] });
  getSeriesAdminMock.mockReset().mockResolvedValue({ success: true, data: [] });
  updateMaterialMock.mockReset().mockResolvedValue({ success: true, data: null });
  // 公开读不再带 version。字典页必须打管理端列表，否则保存拿不到乐观锁令牌。
  getMaterialsMock.mockReset().mockResolvedValue({
    success: true,
    data: [{ id: 99, code: 'PUBLIC', name: '公开材质', translations: undefined }],
  });
  getMaterialsAdminMock.mockReset().mockResolvedValue({
    success: true,
    data: [{ id: 11, code: 'SS', name: '不锈钢', version: 1, translations: undefined }],
  });
  getInstallationMethodsAdminMock.mockReset().mockResolvedValue({ success: true, data: [] });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('字典管理页的写入路径', () => {
  it('系列：公开列表不含 draft 语言时，编辑模型与保存仍带上该语言的名称和描述', async () => {
    const reviewed = {
      en: { name: 'One-Bar', description: 'Reviewed EN', reviewStatus: 'reviewed' },
      zh: { name: '一条杠', description: '已校对描述', reviewStatus: 'reviewed' },
    };
    const draft = {
      ru: { name: 'Черновик', description: 'Черновое описание', reviewStatus: 'draft' },
    };
    // 公开 GET /api/series 会剥掉未校对语言；管理端列表保留它们。
    getSeriesMock.mockResolvedValue({
      success: true,
      data: [{ id: 7, slug: 'one-bar', version: 3, translations: reviewed }],
    });
    getSeriesAdminMock.mockResolvedValue({
      success: true,
      data: [{ id: 7, slug: 'one-bar', version: 3, translations: { ...reviewed, ...draft } }],
    });

    render(<AdminDict />);
    await waitFor(() => expect(screen.getByText('one-bar')).toBeDefined());
    fireEvent.click(screen.getByRole('button', { name: '编辑' }));

    const model = JSON.parse(screen.getByTestId('dict-translation-form').textContent ?? '{}') as Record<
      string,
      { name?: string; description?: string }
    >;
    expect(model.ru).toEqual({ name: 'Черновик', description: 'Черновое описание' });
    expect(model.en?.name).toBe('One-Bar');
    expect(model.zh?.name).toBe('一条杠');

    fireEvent.click(screen.getByRole('button', { name: '保存' }));

    await waitFor(() => expect(updateSeriesMock).toHaveBeenCalledTimes(1));
    expect(updateSeriesMock).toHaveBeenCalledWith(7, {
      slug: 'one-bar',
      version: 3,
      translations: {
        en: { name: 'One-Bar', description: 'Reviewed EN' },
        zh: { name: '一条杠', description: '已校对描述' },
        ru: { name: 'Черновик', description: 'Черновое описание' },
      },
    });
  });

  /** 切到材质 tab 并等表格出来（列表取数是异步的，`useAdminFetch` 用的是真实现）。 */
  async function openMaterialTab() {
    render(<AdminDict />);
    switchTab('材质');
    await waitFor(() => expect(screen.getByRole('button', { name: '删除' })).toBeDefined());
    expect(getMaterialsAdminMock).toHaveBeenCalled();
    expect(getMaterialsMock).not.toHaveBeenCalled();
  }

  it('材质：编辑保存回传管理端列表里的 version', async () => {
    await openMaterialTab();
    fireEvent.click(screen.getByRole('button', { name: '编辑' }));
    fireEvent.click(screen.getByRole('button', { name: '保存' }));

    await waitFor(() => expect(updateMaterialMock).toHaveBeenCalledTimes(1));
    expect(updateMaterialMock).toHaveBeenCalledWith(11, { code: 'SS', name: '不锈钢', version: 1 });
  });

  it('安装方式：列表走管理端 /admin/list，不打公开读', async () => {
    render(<AdminDict />);
    switchTab('安装方式');
    await waitFor(() => expect(getInstallationMethodsAdminMock).toHaveBeenCalled());
  });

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

  it('材质编码和名称有标签，上限分别是 20 和 100（不是类目的 50）', async () => {
    await openMaterialTab();
    fireEvent.click(screen.getByRole('button', { name: '+ 新增' }));
    const code = screen.getByLabelText('编码') as HTMLInputElement;
    const name = screen.getByLabelText(/名称/) as HTMLInputElement;
    expect(code.maxLength).toBe(20);
    expect(name.maxLength).toBe(100);

    switchTab('安装方式');
    fireEvent.click(screen.getByRole('button', { name: '+ 新增' }));
    expect((screen.getByLabelText('编码') as HTMLInputElement).maxLength).toBe(20);
    expect((screen.getByLabelText(/名称/) as HTMLInputElement).maxLength).toBe(100);
  });

  it('字典分类是按钮组，系列标识和类目、风格编码的标签连到输入框', () => {
    render(<AdminDict />);
    expect(screen.getByRole('group', { name: '字典分类' })).toBeDefined();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.getByRole('button', { name: '产品系列' }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: '+ 新增' }));
    expect((screen.getByLabelText(/URL 标识/) as HTMLInputElement).id).toBe('dict-slug');
    fireEvent.click(screen.getByRole('button', { name: '创建' }));
    expect(createSeriesMock).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('请输入 URL 标识');

    switchTab('类目');
    fireEvent.click(screen.getByRole('button', { name: '+ 新增' }));
    expect((screen.getByLabelText(/编码/) as HTMLInputElement).id).toBe('dict-code');
    fireEvent.click(screen.getByRole('button', { name: '创建' }));
    expect(screen.getByRole('alert').textContent).toBe('请输入编码');

    switchTab('风格系列');
    fireEvent.click(screen.getByRole('button', { name: '+ 新增' }));
    expect((screen.getByLabelText(/编码/) as HTMLInputElement).id).toBe('dict-code');
    fireEvent.click(screen.getByRole('button', { name: '创建' }));
    expect(screen.getByRole('alert').textContent).toContain('请输入编码');
  });

  it('系列 URL 标识上限 100，类目编码上限 50', () => {
    render(<AdminDict />);
    fireEvent.click(screen.getByRole('button', { name: '+ 新增' }));
    const slug = screen.getByPlaceholderText('如 one-bar（小写字母/数字/连字符）') as HTMLInputElement;
    expect(slug.maxLength).toBe(100);

    switchTab('类目');
    fireEvent.click(screen.getByRole('button', { name: '+ 新增' }));
    const categoryCode = screen.getByPlaceholderText('如 handle') as HTMLInputElement;
    expect(categoryCode.maxLength).toBe(50);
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
    expect(screen.getByRole('dialog', { name: '删除字典项' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));

    await waitFor(() => expect(screen.getByText('该材质被 3 个产品引用')).toBeDefined());
    // 失败不关框，运营可原地重试。
    expect(screen.getByRole('dialog', { name: '删除字典项' })).toBeDefined();
  });

  it('删除成功：重新取数，且**不**把正在编辑的面板关掉', async () => {
    await openMaterialTab();
    // 先打开某一行进入编辑态
    fireEvent.click(screen.getByRole('button', { name: '编辑' }));
    expect(screen.getByRole('button', { name: '保存' })).toBeDefined();
    const loadsBefore = getMaterialsAdminMock.mock.calls.length;

    fireEvent.click(screen.getByRole('button', { name: '删除' }));
    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));

    await waitFor(() => expect(deleteMaterialMock).toHaveBeenCalledWith(11));
    // 删除后重新取数（列表要少一行）
    await waitFor(() => expect(getMaterialsAdminMock.mock.calls.length).toBeGreaterThan(loadsBefore));
    // 编辑面板仍在 —— 关掉它会静默丢掉运营没保存的改动
    expect(screen.getByRole('button', { name: '保存' })).toBeDefined();
  });
});
