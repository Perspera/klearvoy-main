// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ProductFormData } from './ProductForm';

/**
 * 产品标量与规格原文的长度跟请求 DTO 的 @Size 对齐。
 * 超长留在输入框里并拦住提交，不截成更短的字符串再保存。
 * 子类型仍非必填（编辑无系列时 seriesId 0 也不补默认系列）。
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
    materialOptions: [{ code: 'zinc', name: '锌合金' }],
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
    variants: [{ sizeText: '2.4M', variantCode: 'SKU-1', isDefault: true }],
    ...patch,
  };
}

function input(name: string): HTMLInputElement {
  const element = document.querySelector(`input[name="${name}"]`);
  if (!(element instanceof HTMLInputElement)) throw new Error(`找不到 ${name}`);
  return element;
}

afterEach(cleanup);

describe('产品表单文本长度', () => {
  it('产品编码、尚宏堂型号、子类型、变体编码、规格原文带上 @Size 上限', () => {
    render(<ProductForm initialData={readyForm()} onSubmit={vi.fn()} />);
    expect(input('companyCode').maxLength).toBe(50);
    expect(input('shtModel').maxLength).toBe(50);
    expect(input('subtype').maxLength).toBe(50);
    expect(screen.getByPlaceholderText('如 SKU-1').getAttribute('maxlength')).toBe('80');
    expect(screen.getByPlaceholderText('如 2.4M').getAttribute('maxlength')).toBe('200');
    for (const label of ['长(mm)', '宽(mm)', '高(mm)', '厚(mm)']) {
      const box = screen.getByLabelText(label) as HTMLInputElement;
      expect(box.min).toBe('0');
      expect(box.max).toBe('99999999.99');
    }
  });

  it('已入库的合法尺寸原样留在框里', () => {
    render(<ProductForm initialData={readyForm({
      variants: [{
        sizeText: '199*52*13MM',
        lengthMm: 12.5,
        widthMm: 0,
        heightMm: 99999999.99,
        thicknessMm: 0.01,
        isDefault: true,
      }],
    })} onSubmit={vi.fn()} />);
    expect((screen.getByLabelText('长(mm)') as HTMLInputElement).value).toBe('12.5');
    expect((screen.getByLabelText('宽(mm)') as HTMLInputElement).value).toBe('0');
    expect((screen.getByLabelText('高(mm)') as HTMLInputElement).value).toBe('99999999.99');
    expect((screen.getByLabelText('厚(mm)') as HTMLInputElement).value).toBe('0.01');
  });

  it('绕过 min 粘贴的负数和超出 decimal(10,2) 的尺寸留在框里，不截断', () => {
    render(<ProductForm initialData={readyForm()} onSubmit={vi.fn()} />);
    const length = screen.getByLabelText('长(mm)') as HTMLInputElement;
    fireEvent.change(length, { target: { value: '-1.5' } });
    expect(length.value).toBe('-1.5');
    fireEvent.change(length, { target: { value: '100000000' } });
    expect(length.value).toBe('100000000');
    fireEvent.change(length, { target: { value: '1.234' } });
    expect(length.value).toBe('1.234');
  });

  it('绕过 maxLength 的超长编码、型号、子类型、规格留在框里，且不提交', () => {
    const onSubmit = vi.fn();
    const companyCode = 'C'.repeat(51);
    const shtModel = 'S'.repeat(51);
    const subtype = 'T'.repeat(51);
    const sizeText = 'X'.repeat(201);
    const variantCode = 'V'.repeat(81);
    render(<ProductForm initialData={readyForm({
      companyCode,
      shtModel,
      subtype,
      variants: [{ sizeText, variantCode, isDefault: true }],
    })} onSubmit={onSubmit} />);

    fireEvent.click(screen.getByRole('button', { name: '保存' }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(input('companyCode').value).toBe(companyCode);
    expect(input('shtModel').value).toBe(shtModel);
    expect(input('subtype').value).toBe(subtype);
    expect((screen.getByPlaceholderText('如 SKU-1') as HTMLInputElement).value).toBe(variantCode);
    expect((screen.getByPlaceholderText('如 2.4M') as HTMLInputElement).value).toBe(sizeText);
    expect(screen.getByText('产品编码长度不能超过50')).toBeTruthy();
    expect(screen.getByText('尚宏堂型号长度不能超过50')).toBeTruthy();
    expect(screen.getByText('子类型长度不能超过50')).toBeTruthy();
    expect(screen.getByText('变体编码长度不能超过80')).toBeTruthy();
    expect(screen.getByText('规格原文长度不能超过200')).toBeTruthy();
  });

  it('备注框 maxLength 为 16383，并有字段说明', () => {
    render(<ProductForm initialData={readyForm()} onSubmit={vi.fn()} />);
    const box = screen.getByLabelText('备注') as HTMLTextAreaElement;
    expect(box.getAttribute('maxlength')).toBe('16383');
    expect(box.getAttribute('aria-describedby')).toBe('product-remark-hint');
    expect(document.getElementById('product-remark-hint')?.textContent).toBe('最多 16383 字');
  });

  it('已有超长备注在字段下报错，点保存不提交', () => {
    const remark = '备'.repeat(16_384);
    const onSubmit = vi.fn();
    render(<ProductForm initialData={readyForm({ remark })} onSubmit={onSubmit} />);
    const box = screen.getByLabelText('备注') as HTMLTextAreaElement;

    expect(screen.getByRole('alert').textContent).toBe('备注长度不能超过 16383 字');
    expect(box.value).toBe(remark);
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('绕过 maxLength 写入超过 16383 字时拦截保存', () => {
    const onSubmit = vi.fn();
    render(<ProductForm initialData={readyForm()} onSubmit={onSubmit} />);
    const box = screen.getByLabelText('备注') as HTMLTextAreaElement;
    box.removeAttribute('maxlength');
    const remark = '备'.repeat(16_384);
    fireEvent.change(box, { target: { value: remark } });

    expect(screen.getByRole('alert').textContent).toBe('备注长度不能超过 16383 字');
    expect(box.value).toBe(remark);
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('恰好 16383 字的备注可以保存', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<ProductForm initialData={readyForm()} onSubmit={onSubmit} />);
    const box = screen.getByLabelText('备注') as HTMLTextAreaElement;
    const remark = '备'.repeat(16_383);
    fireEvent.change(box, { target: { value: remark } });

    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const data = onSubmit.mock.calls[0]![0] as ProductFormData;
    expect(data.remark).toBe(remark);
  });

  it('编辑时空子类型、seriesId 0 仍可提交', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<ProductForm initialData={readyForm({ subtype: '', seriesId: 0 })} onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    const series = document.querySelector('select[name="seriesId"]');
    if (!(series instanceof HTMLSelectElement)) throw new Error('找不到系列下拉');
    expect(series.value).toBe('');
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const data = onSubmit.mock.calls[0]![0] as ProductFormData;
    expect(data.subtype).toBe('');
    expect(data.seriesId).toBe(0);
  });
});
