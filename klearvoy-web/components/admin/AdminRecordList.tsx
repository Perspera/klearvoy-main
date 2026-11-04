'use client';

import type { ReactNode } from 'react';
import { useAdminNarrow } from '@/lib/useAdminNarrow';

/**
 * 同一份数据在桌面画表格、在 `<md` 画卡片。
 *
 * 两套都挂进 DOM 会让「删除 / 恢复」出现两次：jsdom 不计算 Tailwind，
 * 测试里的 `getByRole` 会直接报重复。所以窄屏只挂卡片、宽屏只挂表格。
 * 宽屏分支仍带 `hidden md:block`，水合前手机不会先闪出一张被挤扁的表。
 */
export function AdminWide({ children }: { children: ReactNode }) {
  const narrow = useAdminNarrow();
  if (narrow) return null;
  return <div className="hidden md:block">{children}</div>;
}

export function AdminNarrow({ children }: { children: ReactNode }) {
  const narrow = useAdminNarrow();
  if (!narrow) return null;
  return <ul className="md:hidden">{children}</ul>;
}

/** 窄屏卡片上的操作钮：字号仍小，命中区拉到 44px，方便手指点。 */
export const adminCardActionClass =
  'inline-flex min-h-11 items-center justify-center rounded-2xl px-3 text-xs font-medium cursor-pointer';

export function AdminRecordCard({
  leading,
  media,
  title,
  subtitle,
  badge,
  fields,
  actions,
}: {
  leading?: ReactNode;
  media?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  badge?: ReactNode;
  fields?: { label: string; value: ReactNode; wrap?: boolean }[];
  actions?: ReactNode;
}) {
  return (
    <li className="px-4 py-4" style={{ borderBottom: '1px solid var(--admin-border)' }}>
      <div className="flex items-start gap-3">
        {leading}
        {media}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold" style={{ color: 'var(--admin-text)' }}>{title}</p>
              {subtitle != null && subtitle !== '' && (
                <p className="truncate text-xs" style={{ color: 'var(--admin-text-muted)' }}>{subtitle}</p>
              )}
            </div>
            {badge}
          </div>
          {fields && fields.length > 0 && (
            <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2">
              {fields.map((field) => (
                <div key={field.label} className={field.wrap ? 'col-span-2 min-w-0' : 'min-w-0'}>
                  <dt className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--admin-text-muted)' }}>{field.label}</dt>
                  <dd
                    className={field.wrap ? 'text-sm break-words' : 'truncate text-sm'}
                    style={{ color: 'var(--admin-text-secondary)' }}
                  >
                    {field.value}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>
      {actions && <div className="mt-3 flex flex-wrap items-center gap-2">{actions}</div>}
    </li>
  );
}
