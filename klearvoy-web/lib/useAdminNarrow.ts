'use client';

import { useSyncExternalStore } from 'react';

/**
 * Tailwind `md` 是 768px。后台列表在更窄的宽度改用卡片，
 * 避免 8～10 列表格被压成横向滚动条。
 *
 * 用 `useSyncExternalStore` 而不是 effect 里 setState：
 * 服务端与水合第一帧固定返回 false（桌面表格），客户端再按真实宽度切换。
 * 宽表外包一层 `hidden md:block`，手机在切换前也不会先看到被挤扁的表。
 * 测试环境没有 `matchMedia` 时保持 false，既有「按表格查询按钮」的用例不用改。
 */
export const ADMIN_NARROW_QUERY = '(max-width: 767px)';

function matchNarrow(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(ADMIN_NARROW_QUERY).matches;
}

function subscribe(onStoreChange: () => void) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const media = window.matchMedia(ADMIN_NARROW_QUERY);
  media.addEventListener('change', onStoreChange);
  return () => media.removeEventListener('change', onStoreChange);
}

export function useAdminNarrow(): boolean {
  return useSyncExternalStore(subscribe, matchNarrow, () => false);
}
