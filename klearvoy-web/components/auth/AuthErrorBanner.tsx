'use client';

interface AuthErrorBannerProps {
  /** 表单级错误文案；空值时整条不渲染。 */
  message?: string | null;
}

/**
 * 表单级错误条（login / register 此前各写一份、逐字相同）。
 *
 * `role="alert"` 是这里唯一有实质意义的部分：校验失败或接口报错时，读屏需要被主动告知，
 * 而不是等用户再 Tab 过去才发现。
 */
export default function AuthErrorBanner({ message }: AuthErrorBannerProps) {
  if (!message) return null;
  return (
    <div role="alert" className="mb-6 p-4 bg-[var(--danger-soft)] border border-[color-mix(in_srgb,var(--danger)_30%,transparent)] text-[var(--danger)] rounded-2xl text-sm">
      {message}
    </div>
  );
}
