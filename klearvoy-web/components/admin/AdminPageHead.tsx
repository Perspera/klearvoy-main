import type { ReactNode } from 'react';

/** 后台页题：标题 + 说明 + 主操作，对齐样卡 v4 的 admin-top。眉题留下作分区，不再用青瓷刻线。 */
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
    <div className="admin-top">
      <div className="min-w-0">
        <p className="admin-eyebrow">{eyebrow}</p>
        <div className="admin-top-title">
          <h1 className="m-0 text-h3 font-bold">{title}</h1>
          {count !== undefined && count !== '' && <span className="admin-count">{count}</span>}
        </div>
        {meta ? <p className="admin-top-meta">{meta}</p> : null}
      </div>
      {actions ? <div className="admin-top-actions">{actions}</div> : null}
    </div>
  );
}
