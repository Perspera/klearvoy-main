import type { ReactNode } from 'react';

/** 后台页题：眉题 + 标题 + 计数，和样卡同一行节奏。 */
export function AdminPageHead({
  eyebrow,
  title,
  count,
  meta,
  actions,
}: {
  eyebrow: string;
  title: string;
  count?: number | string;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <p className="admin-eyebrow">{eyebrow}</p>
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="m-0 text-h3 font-bold">{title}</h1>
          {count !== undefined && count !== '' && <span className="admin-count">{count}</span>}
        </div>
        {meta ? <p className="mt-1.5 text-body-sm" style={{ color: 'var(--muted)' }}>{meta}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
