import type { ReactNode } from 'react';

/**
 * 后台页题：一行标题、计数和右侧操作。
 * eyebrow / meta 仍可传入，避免各页一起改调用；现代工作台样卡不再把它们画成眉题和导语。
 */
export function AdminPageHead({
  title,
  count,
  actions,
}: {
  eyebrow?: string;
  title: string;
  count?: number | string;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="admin-top">
      <h1 className="admin-page-title">
        {title}
        {count !== undefined && count !== '' && <span className="admin-count">{count}</span>}
      </h1>
      {actions ? <div className="admin-top-actions">{actions}</div> : null}
    </div>
  );
}
