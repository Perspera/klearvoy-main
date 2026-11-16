import type { CSSProperties } from 'react';
import { CELADON_INK } from './design';

/** Admin dark theme shared style constants — use instead of repeating inline styles */

export const adminText: CSSProperties = { color: 'var(--admin-text)' };
export const adminTextSecondary: CSSProperties = { color: 'var(--admin-text-secondary)' };
export const adminTextMuted: CSSProperties = { color: 'var(--admin-text-muted)' };

/** 必填星号与单行错误字。浅粉底上不要再写 #fca5a5 / #f87171 / #b91c1c。 */
export const adminDangerText: CSSProperties = { color: 'var(--danger)' };

/** 单行成功字。不要再写 Tailwind 翠绿 `#047857`。 */
export const adminSuccessText: CSSProperties = { color: 'var(--success)' };

/** 单行警告字。不要再写 Tailwind 琥珀 `#b45309`。 */
export const adminWarningText: CSSProperties = { color: 'var(--warning)' };

/**
 * 草稿 / 警告徽章。样卡 `.status.draft`：字 `--warning`，底 `--warning-soft`。
 * 不要再写 `rgba(245,158,11,0.12)` + `#b45309`。
 */
export const adminWarningBadgeStyle: CSSProperties = {
  background: 'var(--warning-soft)',
  color: 'var(--warning)',
};

/** 危险软底（清除、下架一类操作）。样卡 `.status.off`：字 `--danger`，底 `--danger-soft`。 */
export const adminDangerBadgeStyle: CSSProperties = {
  background: 'var(--danger-soft)',
  color: 'var(--danger)',
};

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
 * 现在与样卡对齐：错误 `#B42318` 落在 `#FEE4E2` 上约 5.45:1，成功 `#067647` 落在 `#DCFAE6` 上约 5.11:1。
 *
 * 判据是实测的计算对比度，不是观感——这类"深色主题改浅色后遗留的浅色字"肉眼很容易
 * 被当成"设计如此"，只有把数字算出来才知道它其实看不见。
 */
export const adminErrorStyle: CSSProperties = {
  background: CELADON_INK.dangerSoft,
  border: `1px solid ${CELADON_INK.danger}`,
  color: CELADON_INK.danger,
};

export const adminSuccessStyle: CSSProperties = {
  background: CELADON_INK.successSoft,
  border: `1px solid ${CELADON_INK.success}`,
  color: CELADON_INK.success,
};
