// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ProductResponse, ProductUpdateRequest } from '@/lib/api';

/**
 * 后台保存把新产品的图清掉。
 *
 * 图只进 `product_images`，`products.image_path` / `image_paths` 不再写。
 * 编辑页若只看 `images` / `imagePath`，已有图是空的，提交就带 `imagePaths: []`，
 * 后端 `replaceImages` 对非 null 列表整组替换，先删再插，改个名称图也没了。
 *
 * 未改图时提交的地址必须与前台 `productImages()` 同一顺序
 * （结构化图、封面在前 → 遗留 images → 封面单图）。
 * 表单里删光再保存仍要清空。封面不要写回旧列 `imagePath`。
 */

const { getAdminProductByIdMock, updateProductMock, getSeriesMock } = vi.hoisted(() => ({
  getAdminProductByIdMock: vi.fn(),
  updateProductMock: vi.fn(),
  getSeriesMock: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'zh' } }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useParams: () => ({ id: '42' }),
}));

vi.mock('next/image', () => ({
  default: (props: Record<string, unknown>) => {
    const { fill, quality, sizes, preload, priority, unoptimized, ...rest } = props;
    void fill; void quality; void sizes; void preload; void priority; void unoptimized;
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- next/image 的测试替身
    return <img {...(rest as React.ImgHTMLAttributes<HTMLImageElement>)} />;
  },
}));

vi.mock('@/lib/api', () => ({
  apiClient: {
    getAdminProductById: getAdminProductByIdMock,
    updateProduct: updateProductMock,
    getSeries: getSeriesMock,
    getSeriesAdmin: getSeriesMock,
    getMaterials: vi.fn().mockResolvedValue({ success: true, data: [] }),
    // 产品级安装方式与变体共用字典校验。字典加载成功后，表单上的 SCREW 必须在列表里，
    // 否则保存会被拦下（本用例要测的是图片，不是失效 code）。
    getInstallationMethods: vi.fn().mockResolvedValue({
      success: true,
      data: [{ code: 'SCREW', name: '螺丝固定' }],
    }),
    getProductCategories: vi.fn().mockResolvedValue({ success: true, data: [] }),
    getProductCategoriesAdmin: vi.fn().mockResolvedValue({ success: true, data: [] }),
    getProductStyles: vi.fn().mockResolvedValue({ success: true, data: [] }),
    getProductStylesAdmin: vi.fn().mockResolvedValue({ success: true, data: [] }),
    getSurfaceFinishes: vi.fn().mockResolvedValue({ success: true, data: [] }),
    getSurfaceFinishesAdmin: vi.fn().mockResolvedValue({ success: true, data: [] }),
    checkCompanyCodeExists: vi.fn().mockResolvedValue({ success: true, data: false }),
  },
}));

import AdminEditProduct from './page';

const COVER = '/struct/cover.png';
const SIDE = '/struct/side.png';

/** 新产品：图只在 productImages，旧列是空的。遗留 images 故意填一条，用来钉住「结构化图优先」。 */
function productWithStructuredImages(): ProductResponse {
  return {
    id: 42,
    companyCode: 'K-100',
    installationMethod: 'SCREW',
    installationMethodName: '螺丝固定',
    material: 'SS',
    materialName: '不锈钢',
    seriesId: 7,
    seriesSlug: 'handle',
    subtype: '拉手',
    status: '正常',
    version: 3,
    remark: '',
    imagePath: null,
    images: ['/legacy/only.png'],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    materials: [],
    finishes: [],
    variants: [],
    productImages: [
      { id: 1, imagePath: COVER, isCover: true, sortOrder: 0 },
      { id: 2, imagePath: SIDE, isCover: false, sortOrder: 1 },
    ],
    translations: {
      zh: { name: '新品拉手', description: '' },
      en: { name: 'New handle', description: '' },
    },
    seriesTranslations: {},
  };
}

beforeEach(() => {
  getAdminProductByIdMock.mockReset().mockResolvedValue({
    success: true,
    data: productWithStructuredImages(),
  });
  updateProductMock.mockReset().mockResolvedValue({ success: true, data: null });
  getSeriesMock.mockReset().mockResolvedValue({ success: true, data: [] });
});

afterEach(cleanup);

async function openForm() {
  render(<AdminEditProduct />);
  await waitFor(() => expect(screen.getByRole('button', { name: '保存修改' })).toBeDefined());
  await waitFor(() => expect(screen.getAllByRole('img', { name: /^图片 /, hidden: true })).toHaveLength(2));
}

function showImages() {
  fireEvent.click(screen.getByRole('tab', { name: '图片' }));
}

describe('编辑产品：没有结构系列', () => {
  /** 2026 导入的产品 series_id / subtype 都是空的。系列字典里另有一条，用来抓住「写回第一条」。 */
  function productWithoutSeries(): ProductResponse {
    return {
      ...productWithStructuredImages(),
      seriesId: undefined,
      seriesSlug: undefined,
      subtype: null,
    };
  }

  it('下拉停在未选择，提交省略 seriesId，空子类型也能保存', async () => {
    getSeriesMock.mockResolvedValue({
      success: true,
      data: [{ id: 9, slug: 'first', translations: { zh: { name: '第一条', reviewStatus: 'reviewed' } } }],
    });
    getAdminProductByIdMock.mockResolvedValue({ success: true, data: productWithoutSeries() });

    await openForm();
    await waitFor(() => expect(screen.getByRole('option', { name: '第一条' })).toBeDefined());

    const series = document.querySelector('select[name="seriesId"]');
    if (!(series instanceof HTMLSelectElement)) throw new Error('找不到系列下拉');
    expect(series.value).toBe('');
    const subtype = document.querySelector('input[name="subtype"]');
    if (!(subtype instanceof HTMLInputElement)) throw new Error('找不到子类型');
    expect(subtype.value).toBe('');

    fireEvent.click(screen.getByRole('button', { name: '保存修改' }));

    await waitFor(() => expect(updateProductMock).toHaveBeenCalledTimes(1));
    const payload = updateProductMock.mock.calls[0]![1] as ProductUpdateRequest;
    expect(payload).not.toHaveProperty('seriesId');
    expect(payload.subtype).toBe('');
  });

  it('已有系列时仍回传原 id，不改成列表第一条', async () => {
    getSeriesMock.mockResolvedValue({
      success: true,
      data: [
        { id: 9, slug: 'first', translations: { zh: { name: '第一条', reviewStatus: 'reviewed' } } },
        { id: 7, slug: 'handle', translations: { zh: { name: '拉手', reviewStatus: 'reviewed' } } },
      ],
    });

    await openForm();
    await waitFor(() => expect(screen.getByRole('option', { name: '第一条' })).toBeDefined());

    fireEvent.click(screen.getByRole('button', { name: '保存修改' }));

    await waitFor(() => expect(updateProductMock).toHaveBeenCalledTimes(1));
    const payload = updateProductMock.mock.calls[0]![1] as ProductUpdateRequest;
    expect(payload.seriesId).toBe(7);
  });
});

describe('编辑产品：保存失败', () => {
  it('保存失败时保留表单、显示错误（不卸载成「取数失败」页）', async () => {
    updateProductMock.mockRejectedValueOnce(new Error('内容已被他人修改，请刷新后重试'));

    await openForm();
    fireEvent.click(screen.getByRole('button', { name: '保存修改' }));

    await waitFor(() => expect(screen.getByText('内容已被他人修改，请刷新后重试')).toBeDefined());
    // 表单必须还在：保存失败的下一步是原地重试，而不是回列表。
    expect(screen.getByRole('button', { name: '保存修改' })).toBeDefined();
    expect(screen.queryByRole('button', { name: '返回产品列表' })).toBeNull();
  });
});

describe('编辑产品：状态', () => {
  it('状态只有正常、测试中、停产，用单选而不是下拉', async () => {
    await openForm();
    const radios = Array.from(document.querySelectorAll('input[type="radio"][name="status"]')) as HTMLInputElement[];
    expect(radios.map(radio => radio.value)).toEqual(['正常', '测试中', '停产']);
    expect(document.querySelector('select[name="status"]')).toBeNull();
  });
});

describe('编辑产品：已有 productImages、用户没改图', () => {
  it('提交的 imagePaths 是这些地址（封面在前），不写回旧列 imagePath', async () => {
    await openForm();
    showImages();
    expect(screen.getByRole('img', { name: '图片 1' }).getAttribute('src')).toBe(COVER);
    expect(screen.getByRole('img', { name: '图片 2' }).getAttribute('src')).toBe(SIDE);

    fireEvent.click(screen.getByRole('button', { name: '保存修改' }));

    await waitFor(() => expect(updateProductMock).toHaveBeenCalledTimes(1));
    const payload = updateProductMock.mock.calls[0]![1] as ProductUpdateRequest;
    expect(payload.imagePaths).toEqual([COVER, SIDE]);
    expect(payload.imagePath).toBeUndefined();
  });

  it('回填只有必填材质、关联表为空时，提交把该 code 并进 materialCodes', async () => {
    await openForm();
    fireEvent.click(screen.getByRole('button', { name: '保存修改' }));

    await waitFor(() => expect(updateProductMock).toHaveBeenCalledTimes(1));
    const payload = updateProductMock.mock.calls[0]![1] as ProductUpdateRequest;
    expect(payload.material).toBe('SS');
    expect(payload.materialCodes).toEqual(['SS']);
  });

  it('表单里删光再保存，imagePaths 仍是空数组（清空语义保留）', async () => {
    await openForm();
    showImages();
    // 图库按钮的可访问名是「删除第 N 张图片」（#146 补的 aria-label），
    // 不能再按可见文字「删除」精确匹配 —— 否则这条会长期假红。
    fireEvent.click(screen.getAllByRole('button', { name: /^删除第 \d+ 张图片$/ })[0]!);
    fireEvent.click(screen.getAllByRole('button', { name: /^删除第 \d+ 张图片$/ })[0]!);
    await waitFor(() => expect(screen.queryByRole('img', { name: /^图片 / })).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: '保存修改' }));

    await waitFor(() => expect(updateProductMock).toHaveBeenCalledTimes(1));
    const payload = updateProductMock.mock.calls[0]![1] as ProductUpdateRequest;
    expect(payload.imagePaths).toEqual([]);
  });
});
