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
  | 'emailInvalid';

export interface FormErrors {
  name?: ContactFieldErrorCode;
  email?: ContactFieldErrorCode;
  message?: ContactFieldErrorCode;
  [key: string]: ContactFieldErrorCode | string | undefined;
}

export const validateForm = (data: ContactFormData): FormErrors => {
  const errors: FormErrors = {};

  if (!data.name.trim()) {
    errors.name = 'required';
  } else if (data.name.trim().length < 2) {
    errors.name = 'tooShort';
  }

  if (!data.email.trim()) {
    errors.email = 'required';
  } else if (!EMAIL_PATTERN.test(data.email)) {
    // 邮箱口径收敛到 lib/useFormState.ts 的 EMAIL_PATTERN（此前这里是第 3 份重复正则）。
    errors.email = 'emailInvalid';
  }

  if (!data.message.trim()) {
    errors.message = 'required';
  } else if (data.message.trim().length < 10) {
    errors.message = 'tooShort';
  }

  return errors;
};

export const isFormValid = (errors: FormErrors): boolean => {
  return Object.keys(errors).length === 0;
};
