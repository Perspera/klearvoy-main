import { describe, expect, it } from 'vitest';
import { CONTACT_LIMITS, validateForm, type ContactFormData } from './contact-form';

/**
 * 联系表单的长度上限与 ContactCreateRequest 对齐。
 * 此前只有最短检查，超长会直接 400。电话只报 tooLong，调用方不得据此截断。
 */

const ok = (over: Partial<ContactFormData> = {}): ContactFormData => ({
  name: 'Ann',
  email: 'ann@example.com',
  message: 'Please send a quote.',
  ...over,
});

describe('validateForm 长度上限', () => {
  it('合法表单没有错误', () => {
    expect(validateForm(ok())).toEqual({});
  });

  it('姓名、邮箱、电话、公司、主题、留言超上限 → tooLong', () => {
    const errors = validateForm(ok({
      name: 'n'.repeat(CONTACT_LIMITS.name + 1),
      email: `${'e'.repeat(CONTACT_LIMITS.email - 4)}@b.co`,
      phone: '1'.repeat(CONTACT_LIMITS.phone + 1),
      company: 'c'.repeat(CONTACT_LIMITS.company + 1),
      subject: 's'.repeat(CONTACT_LIMITS.subject + 1),
      message: 'm'.repeat(CONTACT_LIMITS.message + 1),
    }));
    expect(errors).toEqual({
      name: 'tooLong',
      email: 'tooLong',
      phone: 'tooLong',
      company: 'tooLong',
      subject: 'tooLong',
      message: 'tooLong',
    });
  });

  it('恰好踩在上限上通过，电话空着也通过', () => {
    expect(validateForm(ok({
      name: 'n'.repeat(CONTACT_LIMITS.name),
      email: `${'e'.repeat(CONTACT_LIMITS.email - 5)}@b.co`,
      phone: '1'.repeat(CONTACT_LIMITS.phone),
      company: 'c'.repeat(CONTACT_LIMITS.company),
      subject: 's'.repeat(CONTACT_LIMITS.subject),
      message: 'm'.repeat(CONTACT_LIMITS.message),
    }))).toEqual({});
  });

  it('尾部空格算进提交长度，不把超长姓名放成 tooShort', () => {
    const errors = validateForm(ok({ name: `${'n'.repeat(CONTACT_LIMITS.name)} ` }));
    expect(errors.name).toBe('tooLong');
  });

  it('最短检查仍在：一个字的姓名、九个字的留言', () => {
    const errors = validateForm(ok({ name: 'A', message: '123456789' }));
    expect(errors.name).toBe('tooShort');
    expect(errors.message).toBe('tooShort');
  });
});
