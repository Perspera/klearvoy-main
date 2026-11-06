/**
 * 后台列表页共用的加载/错误状态组件（纯展示，供各管理页复用）。
 * ListLoading：骨架条，替代“加载中…”文字，减少首屏白/空感；
 * InlineError：错误条 + 重试/关闭按钮（可选）。
 */

import { adminErrorStyle } from '@/lib/admin-theme';

export function ListLoading({ rows = 5 }: { rows?: number }) {
  return (
    <div className="p-4 space-y-3" aria-busy="true">
      <span className="sr-only">加载中</span>
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          className="h-10 rounded-2xl animate-pulse"
          style={{ background: 'var(--admin-bg-hover)' }}
        />
      ))}
    </div>
  );
}

export function InlineError({
  message,
  onRetry,
  onClose,
}: {
  message: string;
  onRetry?: () => void;
  onClose?: () => void;
}) {
  return (
    <div
      role="alert"
      className="p-3 rounded-2xl text-sm flex items-center gap-2"
      style={adminErrorStyle}
    >
      <span className="flex-1">{message}</span>
      {onRetry && (
        <button
          onClick={onRetry}
          className="text-xs underline cursor-pointer whitespace-nowrap"
        >
          重试
        </button>
      )}
      {onClose && (
        <button onClick={onClose} className="text-xs underline cursor-pointer whitespace-nowrap">
          关闭
        </button>
      )}
    </div>
  );
}
