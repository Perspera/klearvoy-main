// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ProductFormData } from './ProductForm';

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
    materialOptions: [{ code: 'zinc', name: '锌合金' }],
    installOptions: [{ code: 'screw', name: '螺丝' }],
    categoryOptions: [{ id: 2, label: '类目' }],
    styleOptions: [{ id: 3, label: '风格' }],
    finishOptions: [],
    loadingOptions: false,
    optionsError: '',
    defaultSeriesId: 1,
  }),
}));

import ProductForm from './ProductForm';

const initial: ProductFormData = {
  companyCode: 'K-1',
  installationMethod: 'screw',
  material: 'zinc',
  seriesId: 1,
  subtype: 'sub',
  status: '正常',
  remark: 'note',
  translations: {
    zh: { name: '中文名', description: '' },
    en: { name: 'English', description: '' },
  },
  shtModel: 'Q-139',
  categoryId: 2,
  styleId: 3,
  materialCodes: ['zinc'],
  finishCodes: [],
  variants: [
    { sizeText: '2.4M', variantCode: 'SKU-1', isDefault: true },
    { sizeText: '3M', variantCode: 'SKU-2', isDefault: false },
  ],
};

afterEach(cleanup);

describe('产品表单标签关联', () => {
  it('可见标签通过 htmlFor 指向对应控件', () => {
    render(<ProductForm initialData={initial} onSubmit={vi.fn()} />);

    expect(screen.getByLabelText(/产品编码/).id).toBe('product-company-code');
    expect(screen.getByLabelText('尚宏堂型号').id).toBe('product-sht-model');
    expect(screen.getByLabelText(/安装方式 \*/).id).toBe('product-installation-method');
    expect(screen.getByLabelText(/^材质 \*/).id).toBe('product-material');
    expect(screen.getByLabelText(/产品系列/).id).toBe('product-series');
    expect(screen.getByLabelText('产品类目').id).toBe('product-category');
    expect(screen.getByLabelText('风格系列').id).toBe('product-style');
    expect(screen.getByLabelText('子类型').id).toBe('product-subtype');
    const remark = screen.getByLabelText('备注');
    expect(remark.id).toBe('product-remark');
    expect(remark.getAttribute('maxlength')).toBe('16383');

    fireEvent.click(screen.getByRole('tab', { name: '规格' }));
    const codes = screen.getAllByLabelText('变体编码');
    const specs = screen.getAllByLabelText(/^规格/);
    expect(codes.map((el) => el.id)).toEqual(['product-variant-0-code', 'product-variant-1-code']);
    expect(specs.map((el) => el.id)).toEqual(['product-variant-0-spec', 'product-variant-1-spec']);

    const lengths = screen.getAllByLabelText('长(mm)');
    const widths = screen.getAllByLabelText('宽(mm)');
    const heights = screen.getAllByLabelText('高(mm)');
    const thicknesses = screen.getAllByLabelText('厚(mm)');
    const installs = screen.getAllByLabelText('安装方式');
    expect(lengths.map((el) => el.id)).toEqual(['product-variant-0-length', 'product-variant-1-length']);
    expect(widths.map((el) => el.id)).toEqual(['product-variant-0-width', 'product-variant-1-width']);
    expect(heights.map((el) => el.id)).toEqual(['product-variant-0-height', 'product-variant-1-height']);
    expect(thicknesses.map((el) => el.id)).toEqual(['product-variant-0-thickness', 'product-variant-1-thickness']);
    expect(installs.map((el) => el.id)).toEqual(['product-variant-0-install', 'product-variant-1-install']);

    expect(screen.getAllByRole('radio', { name: '默认变体' })).toHaveLength(2);
    fireEvent.click(screen.getByRole('tab', { name: '基本信息' }));
    expect(screen.getByRole('radio', { name: '正常' })).toBeTruthy();
  });

  it('状态、材质多选、表面处理多选都有组名，图库按钮名带图片序号', () => {
    render(
      <ProductForm
        initialData={initial}
        existingImages={['https://example.com/a.jpg', 'https://example.com/b.jpg']}
        onSubmit={vi.fn()}
      />,
    );

    const status = screen.getByRole('group', { name: '状态' });
    expect(status.tagName).toBe('FIELDSET');
    expect(within(status).getByRole('radio', { name: '正常' })).toBeTruthy();
    expect(within(status).getByRole('radio', { name: '测试中' })).toBeTruthy();
    expect(within(status).getByRole('radio', { name: '停产' })).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: '规格' }));
    const materials = screen.getByRole('group', { name: '材质（多选）' });
    expect(within(materials).getByRole('button', { name: '锌合金 (zinc)', pressed: true })).toBeTruthy();

    expect(screen.getByRole('group', { name: '表面处理（多选）' })).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: '图片' }));
    expect(screen.getByRole('button', { name: '删除第 1 张图片' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '删除第 2 张图片' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: '设为主图' })).toBeNull();
    expect(screen.getByRole('button', { name: '将第 2 张图片设为主图' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: '将第 1 张图片设为主图' })).toBeNull();
  });
});
