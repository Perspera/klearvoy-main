// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ProductFormData } from './ProductForm';

/**
 * 结构系列的默认值只属于新建。
 *
 * 编辑无系列产品时 seriesId 是 0。若在系列列表回来后填上第一条，保存会把这条写回
 * （更新接口非 null 即写入，且没有清空哨兵）。子类型在创建/更新上都没有 @NotBlank。
 */

const { optionsMock } = vi.hoisted(() => ({
  optionsMock: vi.fn(),
}));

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
  useProductFormOptions: () => optionsMock(),
}));

import ProductForm from './ProductForm';

function options(defaultSeriesId: number | null) {
  return {
    seriesOptions: defaultSeriesId === null ? [] : [{ id: defaultSeriesId, name: '第一条' }],
    materialOptions: [{ code: 'zinc', name: '锌合金' }],
    installOptions: [{ code: 'screw', name: '螺丝' }],
    categoryOptions: [],
    styleOptions: [],
    finishOptions: [],
    loadingOptions: false,
    optionsError: '',
    defaultSeriesId,
  };
}

function readyForm(patch: Partial<ProductFormData> = {}): ProductFormData {
  return {
    companyCode: 'K-1',
    installationMethod: 'screw',
    material: 'zinc',
    seriesId: 0,
    subtype: '',
    status: '正常',
    remark: '',
    translations: {
      zh: { name: '中文名', description: '' },
      en: { name: 'English', description: '' },
    },
    shtModel: '',
    categoryId: 0,
    styleId: 0,
    materialCodes: ['zinc'],
    finishCodes: [],
    variants: [],
    ...patch,
  };
}

function seriesSelect(): HTMLSelectElement {
  const select = document.querySelector('select[name="seriesId"]');
  if (!(select instanceof HTMLSelectElement)) throw new Error('找不到系列下拉');
  return select;
}

function labelText(controlName: string): string {
  const control = document.querySelector(`[name="${controlName}"]`);
  const label = control?.parentElement?.querySelector('label');
  return label?.textContent ?? '';
}

beforeEach(() => {
  optionsMock.mockReset().mockReturnValue(options(7));
});

afterEach(cleanup);

describe('产品表单：结构系列与子类型', () => {
  it('新建时用列表第一条作为默认系列，并标必填', async () => {
    render(<ProductForm onSubmit={vi.fn()} />);

    await waitFor(() => expect(seriesSelect().value).toBe('7'));
    expect(labelText('seriesId')).toContain('*');
  });

  it('新建时没有可选系列，提交被拦住', async () => {
    optionsMock.mockReturnValue(options(null));
    const onSubmit = vi.fn();
    render(<ProductForm onSubmit={onSubmit} />);

    fireEvent.change(document.querySelector('input[name="companyCode"]')!, { target: { value: 'K-1' } });
    fireEvent.change(document.querySelector('select[name="installationMethod"]')!, { target: { value: 'screw' } });
    fireEvent.change(document.querySelector('select[name="material"]')!, { target: { value: 'zinc' } });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));

    await waitFor(() => {
      const error = seriesSelect().parentElement?.querySelector('p');
      expect(error?.textContent).toBe('请选择产品系列');
    });
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('编辑无系列产品时保持未选择，空子类型可以提交，子类型无星号', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<ProductForm initialData={readyForm()} onSubmit={onSubmit} submitLabel="保存修改" />);

    expect(seriesSelect().value).toBe('');
    expect(labelText('seriesId')).not.toContain('*');
    expect(labelText('subtype')).not.toContain('*');

    fireEvent.click(screen.getByRole('button', { name: '保存修改' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const data = onSubmit.mock.calls[0]![0] as ProductFormData;
    expect(data.seriesId).toBe(0);
    expect(data.subtype).toBe('');
  });
});
