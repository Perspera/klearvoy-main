// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import TranslationsPanel from './TranslationsPanel';
import { LANG_LABELS, SUPPORTED_LANGS } from '@/lib/lang';
import { PRODUCT_FIELDS, PRODUCT_PRIMARY_FIELD, type ProductForm } from '@/lib/product-form-mapping';

/**
 * 后台「10 语言编辑面板」。
 *
 * 断言的是三件**看不见但会错**的事：
 * ① 十种语言必须**全部**渲染（漏一种 = 那种语言的译文永远编辑不了），且语言码来自
 *    `SUPPORTED_LANGS` 而不是组件里手写的数组；
 * ② 校对状态徽章走 `translationEntry`（数据口径）——草稿也要能编辑、能被标出来；
 * ③ 编辑一个"原本没有"的语言时，`onChange` 要把该语言加进模型（否则那次编辑不会进 payload）。
 *
 * jsdom 而非浏览器：这里只断言结构、文案与回调，不涉及样式与真实渲染。
 */

afterEach(() => {
  cleanup();
  // window.confirm 的 spy 必须每次还原：残留的 mockReturnValue(false) 会让后续用例静默不更新模型
  vi.restoreAllMocks();
});

const group = (lang: keyof typeof LANG_LABELS) =>
  screen.getByRole('group', { name: `${LANG_LABELS[lang]}（${lang}）` });

describe('TranslationsPanel', () => {
  it('渲染全部 10 种语言（语言码唯一来源是 SUPPORTED_LANGS）', () => {
    render(
      <TranslationsPanel
        fields={PRODUCT_FIELDS}
        primaryField={PRODUCT_PRIMARY_FIELD}
        value={{}}
        onChange={() => {}}
      />,
    );
    for (const lang of SUPPORTED_LANGS) {
      expect(screen.getByRole('group', { name: `${LANG_LABELS[lang]}（${lang}）` })).toBeTruthy();
    }
    expect(screen.getAllByRole('group')).toHaveLength(SUPPORTED_LANGS.length);
  });

  it('LANG_LABELS 覆盖 SUPPORTED_LANGS 的每个语言码（防加语言时漏标签）', () => {
    expect(Object.keys(LANG_LABELS).sort()).toEqual([...SUPPORTED_LANGS].sort());
  });

  it('校对状态徽章：有行=已校对 / 草稿，无行=新增（走 translationEntry 数据口径）', () => {
    render(
      <TranslationsPanel
        fields={PRODUCT_FIELDS}
        primaryField={PRODUCT_PRIMARY_FIELD}
        value={{ zh: { name: '名', description: '' } }}
        onChange={() => {}}
        sourceTranslations={{
          zh: { name: '名', description: '', reviewStatus: 'reviewed' },
          en: { name: 'Name', description: '', reviewStatus: 'draft' },
        }}
      />,
    );
    expect(within(group('zh')).getByText('已校对')).toBeTruthy();
    expect(within(group('en')).getByText('草稿')).toBeTruthy();
    expect(within(group('ru')).getByText('新增')).toBeTruthy();
  });

  it('「已填写 / 未填写」按主字段是否非空判定', () => {
    render(
      <TranslationsPanel
        fields={PRODUCT_FIELDS}
        primaryField={PRODUCT_PRIMARY_FIELD}
        value={{ zh: { name: '名', description: '' } }}
        onChange={() => {}}
      />,
    );
    expect(within(group('zh')).getByText('已填写')).toBeTruthy();
    expect(within(group('ru')).getByText('未填写')).toBeTruthy();
  });

  it('requiredLangs 里的语言主字段带必填标记 *，其余不带', () => {
    render(
      <TranslationsPanel
        fields={PRODUCT_FIELDS}
        primaryField={PRODUCT_PRIMARY_FIELD}
        value={{}}
        onChange={() => {}}
        requiredLangs={['zh', 'en']}
      />,
    );
    expect(group('zh').textContent).toContain('*');
    expect(group('en').textContent).toContain('*');
    expect(group('ru').textContent).not.toContain('*');
  });

  it('编辑一个"原本没有"的语言 → onChange 把该语言加进模型（字段补齐）', () => {
    const onChange = vi.fn<(next: ProductForm) => void>();
    render(
      <TranslationsPanel
        fields={PRODUCT_FIELDS}
        primaryField={PRODUCT_PRIMARY_FIELD}
        value={{}}
        onChange={onChange}
      />,
    );
    // getAllByRole 在找不到元素时自身会抛错，所以首元素必然存在
    const input = within(group('ru')).getAllByRole('textbox')[0]!;
    fireEvent.change(input, { target: { value: 'Русский' } });

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    expect(next.ru!.name).toBe('Русский');
    // 该语言被加进模型，且字段齐全（description 也补成空串，避免 payload 缺字段）
    expect(next.ru!.description).toBe('');
    expect('zh' in next).toBe(false);
  });

  it('错误按 `${lang}.${field}` 渲染在主字段下', () => {
    render(
      <TranslationsPanel
        fields={PRODUCT_FIELDS}
        primaryField={PRODUCT_PRIMARY_FIELD}
        value={{}}
        onChange={() => {}}
        errors={{ 'zh.name': '请输入中文名称' }}
      />,
    );
    expect(within(group('zh')).getByText('请输入中文名称')).toBeTruthy();
  });

  it('非 zh/en 语言主字段被清空且原本有行 → 提示"保存后将删除该语言的译文"', () => {
    render(
      <TranslationsPanel
        fields={PRODUCT_FIELDS}
        primaryField={PRODUCT_PRIMARY_FIELD}
        value={{ ru: { name: '', description: '' } }}
        onChange={() => {}}
        sourceTranslations={{ ru: { name: 'Русский', reviewStatus: 'reviewed' } }}
      />,
    );
    expect(within(group('ru')).getByText('保存后将删除该语言的译文')).toBeTruthy();
    // zh/en 是受保护语言，不会被删——即便主字段为空也不给"将删除"提示
    expect(within(group('zh')).queryByText('保存后将删除该语言的译文')).toBeNull();
  });

  it('RTL 语言（ar/he）的输入框带 dir="rtl"，其余不带', () => {
    render(
      <TranslationsPanel
        fields={PRODUCT_FIELDS}
        primaryField={PRODUCT_PRIMARY_FIELD}
        value={{}}
        onChange={() => {}}
      />,
    );
    expect(within(group('ar')).getAllByRole('textbox')[0]!.getAttribute('dir')).toBe('rtl');
    expect(within(group('ru')).getAllByRole('textbox')[0]!.getAttribute('dir')).toBeNull();
  });

  it('清空已有译文行的主字段 → 二次确认；取消则不更新模型', () => {
    const onChange = vi.fn<(next: ProductForm) => void>();
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(
      <TranslationsPanel
        fields={PRODUCT_FIELDS}
        primaryField={PRODUCT_PRIMARY_FIELD}
        value={{ ru: { name: 'Русский', description: 'Описание' } }}
        onChange={onChange}
        sourceTranslations={{
          ru: { name: 'Русский', description: 'Описание', reviewStatus: 'reviewed' },
        }}
      />,
    );
    fireEvent.change(within(group('ru')).getAllByRole('textbox')[0]!, { target: { value: '' } });

    expect(confirmSpy).toHaveBeenCalledTimes(1);
    // 取消 = 不调用 onChange，输入框保持原值（受控组件由 value 决定）
    expect(onChange).not.toHaveBeenCalled();
  });

  it('清空已有译文行的主字段 → 确认后正常更新模型', () => {
    const onChange = vi.fn<(next: ProductForm) => void>();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(
      <TranslationsPanel
        fields={PRODUCT_FIELDS}
        primaryField={PRODUCT_PRIMARY_FIELD}
        value={{ ru: { name: 'Русский', description: 'Описание' } }}
        onChange={onChange}
        sourceTranslations={{
          ru: { name: 'Русский', description: 'Описание', reviewStatus: 'reviewed' },
        }}
      />,
    );
    fireEvent.change(within(group('ru')).getAllByRole('textbox')[0]!, { target: { value: '' } });

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]![0].ru!.name).toBe('');
  });

  it('新增语言（没有原译文行）清空主字段不弹确认', () => {
    const onChange = vi.fn<(next: ProductForm) => void>();
    const confirmSpy = vi.spyOn(window, 'confirm');
    render(
      <TranslationsPanel
        fields={PRODUCT_FIELDS}
        primaryField={PRODUCT_PRIMARY_FIELD}
        value={{ ru: { name: 'Русский', description: '' } }}
        onChange={onChange}
      />,
    );
    fireEvent.change(within(group('ru')).getAllByRole('textbox')[0]!, { target: { value: '' } });

    expect(confirmSpy).not.toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('名称与描述的 maxLength 跟产品译文 @Size 一致', () => {
    render(
      <TranslationsPanel
        fields={PRODUCT_FIELDS}
        primaryField={PRODUCT_PRIMARY_FIELD}
        value={{ zh: { name: '名', description: '' } }}
        onChange={() => {}}
      />,
    );
    const boxes = within(group('zh')).getAllByRole('textbox');
    expect(boxes[0]!.getAttribute('maxlength')).toBe('200');
    expect(boxes[1]!.getAttribute('maxlength')).toBe('16383');
  });
});
