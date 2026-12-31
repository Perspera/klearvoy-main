import type { CSSProperties } from 'react';

/** 后台共用样式。色值走 CSS 变量，具体 hex 在 .admin-dark。 */

export const adminText: CSSProperties = { color: 'var(--admin-text)' };
export const adminTextSecondary: CSSProperties = { color: 'var(--admin-text-secondary)' };
export const adminTextMuted: CSSProperties = { color: 'var(--admin-text-muted)' };

/** 必填星号与单行错误字。浅粉底上不要再写 #fca5a5 / #f87171。 */
export const adminDangerText: CSSProperties = { color: 'var(--danger)' };

/**
 * 浅色后台的 `<option>`。原生下拉面板会画出这里的底色；
 * 深底 #111118 会在浅色后台里变成一块孤岛。
 */
export const adminOptionStyle: CSSProperties = {
  background: 'var(--surface-raised)',
  color: 'var(--ink)',
};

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
 * 现在与浅色工作台样卡对齐：错误 `#C63B32` 落在 `#FDECEC` 上约 4.51:1，成功 `#1B7A4A` 落在 `#E5F7EC` 上约 4.80:1。
 *
 * 判据是实测的计算对比度，不是观感——这类"深色主题改浅色后遗留的浅色字"肉眼很容易
 * 被当成"设计如此"，只有把数字算出来才知道它其实看不见。
 */
/**
 * 浅色工作台样卡（docs/design/klearvoy-ui-design-system.html 后台产品 Admin 段）的反馈色。
 * 前台仍用 CELADON_INK。后台 `.admin-dark` 里的同名 CSS 变量必须是同一组 hex。
 */
export const ADMIN_WORKBENCH = {
  danger: '#C63B32',
  dangerSoft: '#FDECEC',
  success: '#1B7A4A',
  successSoft: '#E5F7EC',
} as const;

export const adminErrorStyle: CSSProperties = {
  background: ADMIN_WORKBENCH.dangerSoft,
  border: `1px solid ${ADMIN_WORKBENCH.danger}`,
  color: ADMIN_WORKBENCH.danger,
};

export const adminSuccessStyle: CSSProperties = {
  background: ADMIN_WORKBENCH.successSoft,
  border: `1px solid ${ADMIN_WORKBENCH.success}`,
  color: ADMIN_WORKBENCH.success,
};
