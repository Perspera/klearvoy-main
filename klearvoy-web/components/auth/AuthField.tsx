'use client';

import React from 'react';

interface AuthFieldProps {
  id: string;
  label: string;
  /** 必填时在标签后补一个红色星号。 */
  req?: boolean;
  err?: string | null;
  children: React.ReactNode;
}

/**
 * "标签 + 子控件 + 错误行"三件套（从 `register/page.tsx` 的局部 `Field` 提升为共享组件）。
 *
 * 可访问性（OP-36）：label `htmlFor` ↔ 控件 `id` 关联，错误行 `role="alert"` + 稳定 id
 * （`${id}-error`）供控件的 `aria-describedby` 引用。此前 8 个输入框全部没有 label 关联，
 * 读屏用户不知道焦点落在哪个字段上；把结构收敛到一处，就不会再出现"某个表单漏挂"。
 */
export default function AuthField({ id, label, req, err, children }: AuthFieldProps) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-zinc-700 mb-2">
        {label}
        {req && <span className="text-[var(--danger)] ms-0.5">*</span>}
      </label>
      {children}
      {err && (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-xs text-[var(--danger)]">
          {err}
        </p>
      )}
    </div>
  );
}
