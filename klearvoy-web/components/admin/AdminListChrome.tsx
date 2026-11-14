import type { KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { ChevronEnd, ChevronStart } from '@/components/icons';
import { adminErrorStyle, adminSuccessStyle } from '@/lib/admin-theme';

export type AdminListView = 'table' | 'cards';

/** 点在链接、按钮或表单控件上时，不把整行当成「打开」。 */
export function isAdminControlTarget(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest('a,button,input,label,select,textarea');
}

/** 单击打开。没有批量接口的列表不进入多选。 */
export function adminRowOpenProps(onOpen: () => void) {
  return {
    tabIndex: 0 as const,
    onClick: (event: MouseEvent) => {
      if (isAdminControlTarget(event.target)) return;
      onOpen();
    },
    onKeyDown: (event: KeyboardEvent) => {
      if (isAdminControlTarget(event.target)) return;
      if (event.key === 'Enter') {
        event.preventDefault();
        onOpen();
      }
    },
  };
}

/** 样卡工具条右侧的状态芯片。计数留在按钮里，筛选仍走原来的服务端参数。 */
export function AdminStatusChips({
  label,
  options,
}: {
  label: string;
  options: {
    key: string;
    label: string;
    count?: number | string | null;
    pressed: boolean;
    onClick: () => void;
  }[];
}) {
  return (
    <div className="admin-seg" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          className="cursor-pointer"
          aria-pressed={option.pressed}
          onClick={option.onClick}
        >
          {option.label}
          {option.count !== undefined && option.count !== null && option.count !== '' ? (
            <span className="admin-status-count">{option.count}</span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

export function AdminViewSeg({
  view,
  narrow,
  onChange,
}: {
  view: AdminListView;
  narrow: boolean;
  onChange: (view: AdminListView) => void;
}) {
  return (
    <div className="admin-seg" role="group" aria-label="视图">
      <button type="button" className="hide-sm cursor-pointer" aria-pressed={!narrow && view === 'table'} onClick={() => onChange('table')}>表格</button>
      <button type="button" className="cursor-pointer" aria-pressed={narrow || view === 'cards'} onClick={() => onChange('cards')}>卡片</button>
    </div>
  );
}

export function AdminPager({
  page,
  totalPages,
  totalElements,
  pageSize,
  onPage,
}: {
  page: number;
  totalPages: number;
  totalElements?: number;
  pageSize?: number;
  onPage: (page: number) => void;
}) {
  if (totalPages <= 1) return null;
  const ranged = totalElements != null && pageSize != null && totalElements > 0;
  const from = ranged ? page * pageSize + 1 : 0;
  const to = ranged ? Math.min((page + 1) * pageSize, totalElements) : 0;
  return (
    <div className="admin-pager">
      <span className="text-body-sm" style={{ color: 'var(--muted)' }}>
        {ranged ? `第 ${from}–${to} 条，共 ${totalElements} 条` : `第 ${page + 1} / ${totalPages} 页`}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => onPage(page - 1)} disabled={page <= 0} className="cursor-pointer">
          <ChevronStart size={16} />上一页
        </button>
        <span className="font-display text-body-sm" style={{ color: 'var(--muted)' }}>{page + 1} / {totalPages}</span>
        <button type="button" onClick={() => onPage(page + 1)} disabled={page >= totalPages - 1} className="cursor-pointer">
          下一页<ChevronEnd size={16} />
        </button>
      </div>
    </div>
  );
}

export function AdminEmpty({ title, hint, icon }: { title: string; hint?: string; icon?: ReactNode }) {
  return (
    <div className="admin-empty">
      {icon ? <div className="admin-empty-ico" aria-hidden>{icon}</div> : null}
      <h3>{title}</h3>
      {hint ? <p>{hint}</p> : null}
    </div>
  );
}

export function AdminPill({ tone = 'on', children }: { tone?: 'on' | 'draft' | 'off' | 'danger'; children: ReactNode }) {
  const extra = tone === 'on' ? '' : ` is-${tone}`;
  return <span className={`admin-pill${extra}`}>{children}</span>;
}

export function AdminBanner({
  tone,
  children,
  onClose,
}: {
  tone: 'ok' | 'err';
  children: ReactNode;
  onClose?: () => void;
}) {
  return (
    <div
      role={tone === 'err' ? 'alert' : 'status'}
      className="mb-3 flex items-center gap-2 rounded-2xl p-3 text-sm"
      style={tone === 'ok' ? adminSuccessStyle : adminErrorStyle}
    >
      <span className="min-w-0 flex-1">{children}</span>
      {onClose ? (
        <button type="button" onClick={onClose} className="cursor-pointer text-xs underline">关闭</button>
      ) : null}
    </div>
  );
}
