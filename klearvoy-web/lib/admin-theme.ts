import type { CSSProperties } from 'react';

/** Admin dark theme shared style constants — use instead of repeating inline styles */

export const adminText: CSSProperties = { color: 'var(--admin-text)' };
export const adminTextSecondary: CSSProperties = { color: 'var(--admin-text-secondary)' };
export const adminTextMuted: CSSProperties = { color: 'var(--admin-text-muted)' };

export const gradientBtn: CSSProperties = {
  background: 'linear-gradient(135deg, #06d6f0, #a855f7)',
  color: '#fff',
};

export const adminInputStyle: CSSProperties = {
  background: 'var(--admin-bg-hover)',
  border: '1px solid var(--admin-border)',
  color: 'var(--admin-text)',
};

export const adminErrorStyle: CSSProperties = {
  background: 'rgba(239,68,68,0.1)',
  border: '1px solid rgba(239,68,68,0.2)',
  color: '#fca5a5',
};

export const adminSuccessStyle: CSSProperties = {
  background: 'rgba(16,185,129,0.1)',
  border: '1px solid rgba(16,185,129,0.2)',
  color: '#6ee7b7',
};
