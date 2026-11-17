// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ProductFormData } from './ProductForm';

/**
 * 必填「材质」下拉与「材质（多选）」必须是同一条公开材质。
 *
 * 只改下拉、不点芯片时，提交的 materialCodes 也要带上这个 code。
 * 公开筛选只认 materialCodes；下拉单独提交会被写成空的遗留列，前台 ?material= 筛不到。
 */

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'zh' } }),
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
    checkCompanyCodeExists: vi.fn().mockResolvedValue({ success: true, data: false }),
  },
}));

vi.mock('@/components/admin/product-form/useProductFormOptions', () => ({
  useProductFormOptions: () => ({
    seriesOptions: [{ id: 1, name: '结构系列' }],
    materialOptions: [
      { code: 'zinc', name: '锌合金' },
      { code: 'steel', name: '钢' },
    ],
    installOptions: [{ code: 'screw', name: '螺丝' }],
    categoryOptions: [],
    styleOptions: [],
    finishOptions: [],
    loadingOptions: false,
    optionsError: '',
    defaultSeriesId: 1,
  }),
}));

import ProductForm from './ProductForm';

function readyForm(patch: Partial<ProductFormData> = {}): ProductFormData {
  return {
    companyCode: 'K-1',
    installationMethod: 'screw',
    material: '',
    seriesId: 1,
    subtype: '拉手',
    status: '正常',
    remark: '',
    translations: {
      zh: { name: '中文名', description: '' },
      en: { name: 'English', description: '' },
    },
    shtModel: '',
    categoryId: 0,
    styleId: 0,
    materialCodes: [],
    finishCodes: [],
    variants: [],
    ...patch,
  };
}

function materialSelect(): HTMLSelectElement {
  const select = document.querySelector('select[name="material"]');
  if (!(select instanceof HTMLSelectElement)) throw new Error('找不到材质下拉');
  return select;
}

afterEach(cleanup);

describe('产品表单：必填材质下拉并进公开多选', () => {
  it('打开时只有下拉 code、多选为空，对应芯片已经选中', () => {
    render(<ProductForm initialData={readyForm({ material: 'zinc', materialCodes: [] })} onSubmit={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: '规格' }));
    expect(materialSelect().value).toBe('zinc');
    expect(screen.getByRole('button', { name: '锌合金 (zinc)', pressed: true })).toBeDefined();
  });

  it('只选必填下拉、不点芯片，提交的 materialCodes 含该 code', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<ProductForm initialData={readyForm()} onSubmit={onSubmit} />);

    fireEvent.change(materialSelect(), { target: { value: 'zinc' } });
    fireEvent.click(screen.getByRole('tab', { name: '规格' }));

    expect(materialSelect().value).toBe('zinc');
    expect(screen.getByRole('button', { name: '锌合金 (zinc)', pressed: true })).toBeDefined();
    expect(screen.getByRole('button', { name: '钢 (steel)', pressed: false })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: '保存' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const data = onSubmit.mock.calls[0]![0] as ProductFormData;
    expect(data.material).toBe('zinc');
    expect(data.materialCodes).toEqual(['zinc']);
  });

  it('下拉选定后再点其它芯片：主材质留在最前，追加的 code 跟在后面', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<ProductForm initialData={readyForm()} onSubmit={onSubmit} />);

    fireEvent.change(materialSelect(), { target: { value: 'zinc' } });
    fireEvent.click(screen.getByRole('tab', { name: '规格' }));
    fireEvent.click(screen.getByRole('button', { name: '钢 (steel)' }));

    expect(materialSelect().value).toBe('zinc');
    expect(screen.getByRole('button', { name: '锌合金 (zinc)', pressed: true })).toBeDefined();
    expect(screen.getByRole('button', { name: '钢 (steel)', pressed: true })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: '保存' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const data = onSubmit.mock.calls[0]![0] as ProductFormData;
    expect(data.materialCodes).toEqual(['zinc', 'steel']);
  });
});
