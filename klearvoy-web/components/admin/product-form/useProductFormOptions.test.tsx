// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';

/**
 * 产品表单的 6 个下拉字典。
 *
 * 这里钉住的是**旧实现最不该有的那种失败**：某个字典接口挂了，运营看到的是一个空下拉框 ——
 * 和"这个字典本来就没有数据"长得一模一样，于是他把产品存成缺维度，而控制台里那行
 * `console.error` 没人会去看。所以断言的重点不是"能取到数据"，而是：
 * <ol>
 *   <li>一个字典失败**不拖累**其余五个（旧实现各自独立，别在重构里退化成一起挂）；</li>
 *   <li>失败要说出来，且说清是哪个字典；</li>
 *   <li>`success:false` 与"字典为空"**不是**一回事 —— 前者是故障，后者是正常空态。</li>
 * </ol>
 */

const { apiMock } = vi.hoisted(() => ({
  apiMock: {
    getSeries: vi.fn(),
    getSeriesAdmin: vi.fn(),
    getMaterials: vi.fn(),
    getInstallationMethods: vi.fn(),
    getProductCategories: vi.fn(),
    getProductCategoriesAdmin: vi.fn(),
    getProductStyles: vi.fn(),
    getProductStylesAdmin: vi.fn(),
    getSurfaceFinishes: vi.fn(),
    getSurfaceFinishesAdmin: vi.fn(),
  },
}));

vi.mock('@/lib/api', () => ({ apiClient: apiMock }));

import { useProductFormOptions } from './useProductFormOptions';

/** 一条字典项：`translations` 走 zh 优先的取值口径（与产品列表同源）。 */
function dictItem(code: string, name: string) {
  return { id: 1, code, name, translations: { zh: { name, reviewStatus: 'reviewed' } } };
}

function ok<T>(data: T[]) {
  return Promise.resolve({ success: true, data });
}

beforeEach(() => {
  for (const fn of Object.values(apiMock)) fn.mockReset();

  apiMock.getSeriesAdmin.mockReturnValue(ok([{ id: 7, slug: 'handle', translations: { zh: { name: '拉手', reviewStatus: 'reviewed' } } }]));
  apiMock.getMaterials.mockReturnValue(ok([dictItem('SS', '不锈钢')]));
  apiMock.getInstallationMethods.mockReturnValue(ok([dictItem('SCREW', '螺丝固定')]));
  apiMock.getProductCategoriesAdmin.mockReturnValue(ok([dictItem('HINGE', '铰链')]));
  apiMock.getProductStylesAdmin.mockReturnValue(ok([dictItem('MODERN', '现代')]));
  apiMock.getSurfaceFinishesAdmin.mockReturnValue(ok([dictItem('BRUSHED', '拉丝')]));
});

afterEach(cleanup);

describe('产品表单下拉字典', () => {
  it('六个字典都成功：选项齐、无错误提示、加载态结束', async () => {
    const { result } = renderHook(() => useProductFormOptions());

    await waitFor(() => expect(result.current.loadingOptions).toBe(false));

    expect(result.current.optionsError).toBe('');
    // 系列名取翻译表里的中文名，缺了才回退 slug
    expect(result.current.seriesOptions).toEqual([{ id: 7, name: '拉手' }]);
    expect(result.current.materialOptions[0]?.name).toBe('不锈钢');
    expect(result.current.installOptions[0]?.code).toBe('SCREW');
    expect(result.current.categoryOptions[0]?.label).toBe('铰链');
    expect(result.current.styleOptions[0]?.label).toBe('现代');
    expect(result.current.finishOptions[0]?.label).toBe('拉丝');
    // KV-06：四个迁移到翻译表的字典走 admin list，公开读会剥掉未校对译文。
    expect(apiMock.getSeriesAdmin).toHaveBeenCalledTimes(1);
    expect(apiMock.getProductCategoriesAdmin).toHaveBeenCalledTimes(1);
    expect(apiMock.getProductStylesAdmin).toHaveBeenCalledTimes(1);
    expect(apiMock.getSurfaceFinishesAdmin).toHaveBeenCalledTimes(1);
    expect(apiMock.getSeries).not.toHaveBeenCalled();
    expect(apiMock.getProductCategories).not.toHaveBeenCalled();
    expect(apiMock.getProductStyles).not.toHaveBeenCalled();
    expect(apiMock.getSurfaceFinishes).not.toHaveBeenCalled();
  });

  it('撤销 zh 校对后仍显示草稿中文名，不回退 slug/编码', async () => {
    // 翻译页把 zh 撤成 draft 后，admin list 仍带回该译文；表单只要 id + 中文名，version 不进选项。
    apiMock.getSeriesAdmin.mockReturnValue(ok([{
      id: 7,
      slug: 'handle',
      version: 4,
      translations: { zh: { name: '拉手', reviewStatus: 'draft' } },
    }]));
    apiMock.getProductCategoriesAdmin.mockReturnValue(ok([{
      id: 3,
      code: 'HINGE',
      version: 2,
      translations: { zh: { name: '铰链', reviewStatus: 'draft' } },
    }]));
    apiMock.getProductStylesAdmin.mockReturnValue(ok([{
      id: 4,
      code: 'MODERN',
      version: 2,
      translations: { zh: { name: '现代', reviewStatus: 'draft' } },
    }]));
    apiMock.getSurfaceFinishesAdmin.mockReturnValue(ok([{
      id: 5,
      code: 'BRUSHED',
      version: 2,
      translations: { zh: { name: '拉丝', reviewStatus: 'draft' } },
    }]));

    const { result } = renderHook(() => useProductFormOptions());
    await waitFor(() => expect(result.current.loadingOptions).toBe(false));

    expect(result.current.optionsError).toBe('');
    expect(result.current.seriesOptions).toEqual([{ id: 7, name: '拉手' }]);
    expect(result.current.categoryOptions).toEqual([{ id: 3, label: '铰链' }]);
    expect(result.current.styleOptions).toEqual([{ id: 4, label: '现代' }]);
    expect(result.current.finishOptions).toEqual([{ code: 'BRUSHED', label: '拉丝' }]);
  });

  it('一个字典失败：说清是哪个，其余五个照常可用', async () => {
    apiMock.getMaterials.mockReturnValue(Promise.reject(new Error('boom')));
    const { result } = renderHook(() => useProductFormOptions());

    await waitFor(() => expect(result.current.loadingOptions).toBe(false));

    expect(result.current.optionsError).toContain('材质');
    expect(result.current.materialOptions).toEqual([]);
    // 其余五个不受牵连 —— 这是"各自独立加载"的可观察证据
    expect(result.current.installOptions).toHaveLength(1);
    expect(result.current.seriesOptions).toHaveLength(1);
    expect(result.current.finishOptions).toHaveLength(1);
  });

  it('多个字典失败：名字都列出来（不是只报第一个）', async () => {
    apiMock.getMaterials.mockReturnValue(Promise.reject(new Error('boom')));
    apiMock.getSurfaceFinishesAdmin.mockReturnValue(Promise.reject(new Error('boom')));
    const { result } = renderHook(() => useProductFormOptions());

    await waitFor(() => expect(result.current.loadingOptions).toBe(false));

    expect(result.current.optionsError).toContain('材质');
    expect(result.current.optionsError).toContain('表面处理');
  });

  it('success:false 算故障，不算"字典为空"（两者对运营的含义完全不同）', async () => {
    apiMock.getInstallationMethods.mockReturnValue(Promise.resolve({ success: false, data: null, message: '服务不可用' }));
    const { result } = renderHook(() => useProductFormOptions());

    await waitFor(() => expect(result.current.loadingOptions).toBe(false));

    expect(result.current.optionsError).toContain('安装方式');
  });

  it('字典本身就是空数组时不算故障（这是正常空态）', async () => {
    apiMock.getProductStylesAdmin.mockReturnValue(ok([]));
    const { result } = renderHook(() => useProductFormOptions());

    await waitFor(() => expect(result.current.loadingOptions).toBe(false));

    expect(result.current.optionsError).toBe('');
    expect(result.current.styleOptions).toEqual([]);
  });

  it('默认系列取列表第一条（新建产品要靠它凑出非 0 的 seriesId）', async () => {
    const { result } = renderHook(() => useProductFormOptions());

    await waitFor(() => expect(result.current.defaultSeriesId).toBe(7));
  });

  it('系列字典为空时不给默认值（别把 0 当"已选"）', async () => {
    apiMock.getSeriesAdmin.mockReturnValue(ok([]));
    const { result } = renderHook(() => useProductFormOptions());

    await waitFor(() => expect(result.current.loadingOptions).toBe(false));
    expect(result.current.defaultSeriesId).toBeNull();
  });
});
