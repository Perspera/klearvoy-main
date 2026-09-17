import type { CSSProperties } from 'react';

/** Admin dark theme shared style constants — use instead of repeating inline styles */

export const adminText: CSSProperties = { color: 'var(--admin-text)' };
export const adminTextSecondary: CSSProperties = { color: 'var(--admin-text-secondary)' };
export const adminTextMuted: CSSProperties = { color: 'var(--admin-text-muted)' };

export const adminInputStyle: CSSProperties = {
  background: 'var(--admin-bg-hover)',
  border: '1px solid var(--admin-border)',
  color: 'var(--admin-text)',
};

/**
 * 后台的反馈条配色。
 *
 * ⚠️ 这两个值此前是深色后台的**浅色字**（`#fca5a5` / `#6ee7b7`）。后台在 2026-09 的
 * 设计统一批里改成了浅色系（`--admin-bg: #f9fafb`），浅色字落到浅底上只剩
 * **1.66:1 / 1.39:1** —— 低于 WCAG AA 文本 4.5:1 一倍以上，等于把错误信息藏起来。
 * 现在换成同色相的深色档：错误 `#b91c1c` = 5.66:1，成功 `#047857` = 4.99:1。
 *
 * 判据是实测的计算对比度，不是观感——这类"深色主题改浅色后遗留的浅色字"肉眼很容易
 * 被当成"设计如此"，只有把数字算出来才知道它其实看不见。
 */
export const adminErrorStyle: CSSProperties = {
  background: 'rgba(239,68,68,0.1)',
  border: '1px solid rgba(239,68,68,0.2)',
  color: '#b91c1c',
};

export const adminSuccessStyle: CSSProperties = {
  background: 'rgba(16,185,129,0.1)',
  border: '1px solid rgba(16,185,129,0.2)',
  color: '#047857',
};
