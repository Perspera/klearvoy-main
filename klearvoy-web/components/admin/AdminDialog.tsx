'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useFocusTrap } from '@/lib/useFocusTrap';
import { adminErrorStyle, adminText } from '@/lib/admin-theme';
import { XMark } from '@/components/icons';

/**
 * 后台弹窗原语（OP-18 顺带抽出）。
 *
 * **为什么要有它**：后台此前有 3 个手写弹窗（`admin/contacts`、`admin/cases`、`admin/news`），
 * 每个都只做了"点遮罩关闭 + 停止冒泡"两件事——没有 `role="dialog"` / `aria-modal`，
 * 没有 Escape 关闭，也没有焦点管理（打开后 Tab 会跑到背景页、关闭后焦点丢到 `<body>`）。
 * 这些缺失**肉眼完全看不出来**，所以每加一个弹窗就再缺一次。把壳收敛到一处后，
 * 新弹窗默认就是可访问的，不必再指望"这次记得写"。
 *
 * 焦点行为交给 `lib/useFocusTrap`（与案例 / 新闻 / EmailCaptureModal 同一套）：
 * 打开时焦点进容器、Tab 首尾循环、关闭时归还给打开者。
 *
 * 迁移现状：本文件先服务"重置密码"这一处；把上面 3 个既有弹窗迁过来是独立一步
 * （它们各自的字段与提交逻辑都不一样，逐个迁比一次性重写安全）。
 */

interface AdminDialogProps {
  open: boolean;
  /** 弹窗标题，同时作为可访问名（`aria-labelledby`）。 */
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** 底部操作区（取消 / 保存等）。 */
  footer?: ReactNode;
  /** 提交中：禁止 Escape 与点遮罩关闭，避免把进行中的请求留在半途。 */
  busy?: boolean;
  /**
   * 当前这次操作失败的文案。渲染在弹窗内（`role="alert"`）。
   * 页面横幅在整屏遮罩后面，焦点出不去，失败时不能只写到横幅上。
   */
  error?: string;
  /** 面板宽度类。居中对话框默认 `max-w-md`。右侧抽屉固定约 520px，忽略这个宽度。 */
  panelClassName?: string;
  /**
   * `center` 是确认框。`end` 是新建/编辑：右侧滑出，列表留在浅遮罩后面。
   * 窄屏抽屉铺满。关闭仍是 ×、取消、点遮罩、Escape。
   */
  placement?: 'center' | 'end';
}

export default function AdminDialog({ open, title, onClose, children, footer, busy = false, panelClassName = 'max-w-md', error = '', placement = 'center' }: AdminDialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useFocusTrap(panelRef, open);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onClose]);

  // 打开期间锁背景滚动：否则滚轮会带着弹窗底下的表格一起滚，视觉上像两层页面在动。
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  if (!open) return null;

  const closeButton = (
    <button
      type="button"
      onClick={onClose}
      disabled={busy}
      aria-label="关闭"
      className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors disabled:cursor-default disabled:opacity-40"
      style={{ color: 'var(--muted)' }}>
      <XMark size={18} />
    </button>
  );

  if (placement === 'end') {
    return (
      <div className="admin-drawer-root">
        <button
          type="button"
          className="admin-drawer-overlay"
          aria-label="关闭面板"
          disabled={busy}
          onClick={() => {
            if (!busy) onClose();
          }}
        />
        <div
          ref={panelRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          className="admin-drawer">
          <div className="admin-drawer-head">
            <h2 id={titleId}>{title}</h2>
            {closeButton}
          </div>
          <div className="admin-drawer-body">
            {children}
            {error ? (
              <p role="alert" className="mt-4 rounded-2xl p-3 text-sm" style={adminErrorStyle}>{error}</p>
            ) : null}
          </div>
          {footer ? <div className="admin-drawer-foot">{footer}</div> : null}
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(36, 48, 44, 0.16)' }}
      onClick={() => {
        if (!busy) onClose();
      }}>
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`admin-card max-h-[90vh] w-full ${panelClassName} overflow-y-auto p-6`}
        onClick={(event) => event.stopPropagation()}>
        <div className="mb-5 flex items-start justify-between gap-4">
          <h2 id={titleId} className="text-lg font-semibold" style={adminText}>
            {title}
          </h2>
          {closeButton}
        </div>

        {children}

        {error ? (
          <p role="alert" className="mt-4 rounded-2xl p-3 text-sm" style={adminErrorStyle}>{error}</p>
        ) : null}

        {footer && <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">{footer}</div>}
      </div>
    </div>
  );
}
