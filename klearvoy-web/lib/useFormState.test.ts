import { describe, expect, it } from 'vitest';
import { EMAIL_PATTERN, isEmail, hasErrors, withoutField, fieldClass, type FieldErrors } from './useFormState';

/**
 * 表单状态机纯函数（node 环境，无需 jsdom）。
 *
 * 这里锁的是三个"看着能省、省了就坏"的口径：
 * - 邮箱正则的唯一来源（此前散在 3 个文件）；
 * - `withoutField` 在无错误时**返回同一引用**（React 据此 bail out，不多渲染）；
 * - 错误态/正常态/禁用态的 className 组合（此前 3 份手写）。
 */

describe('isEmail / EMAIL_PATTERN', () => {
  it('接受形如 a@b.c 的地址', () => {
    expect(isEmail('user@example.com')).toBe(true);
    expect(isEmail('a@b.c')).toBe(true);
    expect(EMAIL_PATTERN.test('x@y.z')).toBe(true);
  });

  it('拒绝缺少域名点号 / 含空白 / 空串等非法输入', () => {
    expect(isEmail('a@b')).toBe(false);
    expect(isEmail('a b@c.d')).toBe(false);
    expect(isEmail('')).toBe(false);
    expect(isEmail('@example.com')).toBe(false);
    expect(isEmail('user@')).toBe(false);
  });
});

describe('hasErrors', () => {
  it('空对象为 false，有任何键为 true', () => {
    expect(hasErrors({})).toBe(false);
    expect(hasErrors({ email: 'x' })).toBe(true);
  });
});

describe('withoutField', () => {
  it('该字段本来没有错误时返回同一对象引用（否则每次 onChange 都白渲染一次）', () => {
    const e: FieldErrors = { email: 'x' };
    expect(withoutField(e, 'password')).toBe(e);
    const empty: FieldErrors = {};
    expect(withoutField(empty, 'email')).toBe(empty);
  });

  it('有错误时返回删掉该字段的新对象，且不污染原对象', () => {
    const e: FieldErrors = { email: 'x', password: 'y' };
    const next = withoutField(e, 'email');
    expect(next).not.toBe(e);
    expect(next.email).toBeUndefined();
    expect(next.password).toBe('y');
    // 原对象必须保持不变（否则 setErrors(prev => ...) 的不可变语义被破坏）
    expect(e.email).toBe('x');
  });
});

describe('fieldClass', () => {
  it('错误态：红边 + ring，且不带正常态边框', () => {
    const c = fieldClass(true);
    expect(c).toContain('border-red-300');
    expect(c).toContain('ring-2');
    expect(c).not.toContain('border-zinc-200');
  });

  it('正常态：zinc 边框，无 ring / 红边', () => {
    const c = fieldClass(false);
    expect(c).toContain('border-zinc-200');
    expect(c).not.toContain('border-red-300');
    expect(c).not.toContain('ring-2');
  });

  it('提交中：追加 opacity-50', () => {
    expect(fieldClass(false, { disabled: true })).toContain('opacity-50');
    expect(fieldClass(false)).not.toContain('opacity-50');
  });

  it('extra 替换默认横向内边距（login 左侧有图标用 ps-10 pe-4）', () => {
    expect(fieldClass(false)).toContain('px-4');
    const withIcon = fieldClass(false, { extra: 'ps-10 pe-4' });
    expect(withIcon).toContain('ps-10');
    expect(withIcon).toContain('pe-4');
    expect(withIcon).not.toContain('px-4');
  });
});
