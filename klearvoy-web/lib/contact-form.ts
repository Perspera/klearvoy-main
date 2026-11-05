import { EMAIL_PATTERN } from './useFormState';

export interface ContactFormData {
  name: string;
  email: string;
  phone?: string;
  company?: string;
  subject?: string;
  message: string;
  /**
   * OP-50 蜜罐字段：真实访客看不到它（表单里绝对定位移出视口 + `tabindex=-1`），
   * 批量脚本会把页面上所有 input 一并填上。服务端发现它非空即静默丢弃本次提交。
   * 不参与校验（见 validateForm）。
   */
  website?: string;
}

/**
 * OP-54③：校验结果用稳定错误码而非英文句子——此前 ContactClient 靠
 * `errors.name === 'Name is required'` 字符串比对再翻回译文，改一个词全线失效。
 * 错误码 → 文案的翻译仍在组件层用 t() 完成。
 */
export type ContactFieldErrorCode =
  | 'required'
  | 'tooShort'
  | 'tooLong'
  | 'emailInvalid';

/**
 * 与 ContactCreateRequest 的 @Size 一致（比部分列更紧：
 * company 列 255、主题列 500，校验分别是 200 / 200）。
 * 电话只用于报错，输入框不设 maxLength，避免把号码悄悄截成另一个号码。
 */
export const CONTACT_LIMITS = {
  name: 100,
  email: 200,
  phone: 50,
  company: 200,
  subject: 200,
  message: 5000,
} as const;

export interface FormErrors {
  name?: ContactFieldErrorCode;
  email?: ContactFieldErrorCode;
  phone?: ContactFieldErrorCode;
  company?: ContactFieldErrorCode;
  subject?: ContactFieldErrorCode;
  message?: ContactFieldErrorCode;
  [key: string]: ContactFieldErrorCode | string | undefined;
}

export const validateForm = (data: ContactFormData): FormErrors => {
  const errors: FormErrors = {};

  const name = data.name.trim();
  if (!name) {
    errors.name = 'required';
  } else if (name.length < 2) {
    errors.name = 'tooShort';
  } else if (data.name.length > CONTACT_LIMITS.name) {
    // 按即将提交的原文计长：只量 trim 后的长度会把尾部空格放进 400。
    errors.name = 'tooLong';
  }

  if (!data.email.trim()) {
    errors.email = 'required';
  } else if (data.email.length > CONTACT_LIMITS.email) {
    errors.email = 'tooLong';
  } else if (!EMAIL_PATTERN.test(data.email)) {
    // 邮箱口径收敛到 lib/useFormState.ts 的 EMAIL_PATTERN（此前这里是第 3 份重复正则）。
    errors.email = 'emailInvalid';
  }

  if ((data.phone ?? '').length > CONTACT_LIMITS.phone) {
    errors.phone = 'tooLong';
  }

  if ((data.company ?? '').length > CONTACT_LIMITS.company) {
    errors.company = 'tooLong';
  }

  if ((data.subject ?? '').length > CONTACT_LIMITS.subject) {
    errors.subject = 'tooLong';
  }

  const message = data.message.trim();
  if (!message) {
    errors.message = 'required';
  } else if (message.length < 10) {
    errors.message = 'tooShort';
  } else if (data.message.length > CONTACT_LIMITS.message) {
    errors.message = 'tooLong';
  }

  return errors;
};

export const isFormValid = (errors: FormErrors): boolean => {
  return Object.keys(errors).length === 0;
};
