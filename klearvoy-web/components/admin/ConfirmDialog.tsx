'use client';

import AdminDialog from './AdminDialog';
import { adminTextSecondary } from '@/lib/admin-theme';

/**
 * KV-45：站内确认弹窗。
 *
 * 后台已经有一批 `window.confirm`（未保存关闭、清除机翻 key、强制重译）。浏览器原生
 * confirm 无法显示后果说明、样式与站内弹窗不一致，键盘/读屏体验也依赖浏览器实现。
 * 这里复用 {@link AdminDialog} 的焦点陷阱、Escape、滚动锁与 `role="dialog"` 语义。
 */
interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** destructive 操作（放弃修改 / 清除配置）用红色按钮，降低误确认。 */
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = '确定',
  cancelLabel = '取消',
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <AdminDialog
      open={open}
      title={title}
      onClose={onCancel}
      busy={busy}
      footer={
        <>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="admin-btn-ghost cursor-pointer text-sm disabled:cursor-default disabled:opacity-50">
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`${danger ? 'admin-btn-danger' : 'admin-btn-primary'} cursor-pointer text-sm disabled:cursor-default disabled:opacity-50`}>
            {confirmLabel}
          </button>
        </>
      }>
      <p className="text-sm" style={adminTextSecondary}>{description}</p>
    </AdminDialog>
  );
}
