import { useCallback, useState } from 'react';
import type { ChangeEvent, Dispatch, SetStateAction } from 'react';

/**
 * 表单校验状态机（OP-54 后续收敛）。
 *
 * 为什么要有这个模块：login / register / contact 三张表单此前各自手写了一套**逐字重复**
 * 的东西——邮箱正则写了 3 份（`login:33` / `register:35` / `contact-form:44`）、
 * "改输入就清掉该字段错误"的 handler 写了 3 份、错误态输入框 className 生成器写了 3 份。
 * 重复一旦超过两处，下次改一处（例如邮箱规则或错误态配色）就会漏掉另一处。
 * 这里把"纯函数 + 一个 hook"收敛成唯一来源，`.ts` 文件、不含 JSX。
 */

/**
 * 邮箱格式的**唯一口径**。
 *
 * 只做"形如 `a@b.c`"的粗校验：前端不该复刻 RFC 5322，真正的合法性由后端判定。
 * 此前这份正则散在 3 个文件里（OP-54⑤ 要求 login 与 register 对齐，当时是各改一份）。
 */
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 邮箱是否形如 `a@b.c`。所有调用点都应走这里，别再各自写正则。 */
export const isEmail = (v: string): boolean => EMAIL_PATTERN.test(v);

/** 字段名 → 错误文案。值为 `undefined` 视为"该字段无错误"。 */
export type FieldErrors = Record<string, string | undefined>;

/** 是否存在任何字段错误。等价于旧写法 `Object.keys(e).length > 0`。 */
export const hasErrors = (e: FieldErrors): boolean => Object.keys(e).length > 0;

/**
 * 删掉某字段的错误，返回新对象。
 *
 * **关键：该字段本来没有错误时，原样返回同一个对象引用。**
 * 调用点是 `setErrors(prev => withoutField(prev, name))`——若每次都新建对象，
 * 每次 `onChange`（哪怕该字段根本没报错）都会让 errors 的引用变化、触发一次多余渲染；
 * 返回同一引用时 React 会直接 bail out。这是本函数唯一"看起来可以省掉"的地方，
 * 也正是它值得被写清楚的原因。
 */
export function withoutField(e: FieldErrors, name: string): FieldErrors {
  if (e[name] === undefined) return e;
  const next = { ...e };
  delete next[name];
  return next;
}

/**
 * 错误态输入框的 className 生成器（此前 login/register/contact 各一份）。
 *
 * `extra` 用于各表单的差异部分：login 的输入框左侧有图标，需要 `ps-10 pe-4` 而非默认的 `px-4`；
 * contact 的多行文本框还会再拼 `resize-none`。传 `extra` 会**替换**默认横向内边距，
 * 而不是叠加——否则 `px-4` 与 `ps-10` 同时存在时谁生效取决于生成样式的顺序，不可控。
 */
export function fieldClass(
  hasError: boolean,
  opts?: { disabled?: boolean; extra?: string },
): string {
  const padding = opts?.extra ?? 'px-4';
  const state = hasError ? 'border-red-300 ring-2 ring-red-50' : 'border-zinc-200 hover:border-ink';
  const disabled = opts?.disabled ? ' opacity-50' : '';
  return `scroll-mt-nav w-full ${padding} py-3 bg-white border rounded-2xl text-sm transition-all duration-200 ${state}${disabled}`;
}

/** 受控控件的变更事件。input / select / textarea 共用一套取值逻辑。 */
export type FormControlEvent =
  | ChangeEvent<HTMLInputElement>
  | ChangeEvent<HTMLSelectElement>
  | ChangeEvent<HTMLTextAreaElement>;

export interface FormState<T> {
  values: T;
  setValues: Dispatch<SetStateAction<T>>;
  errors: FieldErrors;
  setErrors: Dispatch<SetStateAction<FieldErrors>>;
  isSubmitting: boolean;
  setIsSubmitting: Dispatch<SetStateAction<boolean>>;
  /** 同时更新 values 并清掉该字段错误（复用 withoutField）。 */
  handleChange: (e: FormControlEvent) => void;
  /** 单独清掉某字段错误（失焦校验通过时用）。 */
  clearFieldError: (name: string) => void;
}

/**
 * 三张表单共用的状态机：values / errors / isSubmitting + 两个 handler。
 *
 * `T` 用 `object` 约束是为了容纳 `ContactFormData` 这类带可选字段的接口。用 `[name]` 动态写入时
 * TypeScript 无法把 `string` 键收窄到 `keyof T`，所以那一处用受控的 `as T` 收口——
 * 不写 `any`（会关掉整条链的类型检查），也不写 `unknown`（下游全是属性访问，反而更吵）。
 */
export function useFormState<T extends object>(initial: T | (() => T)): FormState<T> {
  const [values, setValues] = useState<T>(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleChange = useCallback((e: FormControlEvent) => {
    const { name, value } = e.target;
    // 计算属性名 `[name]` 是 string，TS 无法证明它落在 keyof T 上，故 as T 收口（见上）。
    setValues((prev) => ({ ...prev, [name]: value }) as T);
    setErrors((prev) => withoutField(prev, name));
  }, []);

  const clearFieldError = useCallback((name: string) => {
    setErrors((prev) => withoutField(prev, name));
  }, []);

  return {
    values,
    setValues,
    errors,
    setErrors,
    isSubmitting,
    setIsSubmitting,
    handleChange,
    clearFieldError,
  };
}
