// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useAdminNarrow } from './useAdminNarrow';

function stubMatchMedia(matches: boolean) {
  vi.stubGlobal('matchMedia', () => ({
    matches,
    media: '(max-width: 767px)',
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
  }));
}

describe('useAdminNarrow', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('没有 matchMedia 时保持桌面表格（false）', () => {
    vi.stubGlobal('matchMedia', undefined);
    const { result } = renderHook(() => useAdminNarrow());
    expect(result.current).toBe(false);
  });

  it('视口低于 md 时为 true', () => {
    stubMatchMedia(true);
    const { result } = renderHook(() => useAdminNarrow());
    expect(result.current).toBe(true);
  });

  it('视口达到 md 时为 false', () => {
    stubMatchMedia(false);
    const { result } = renderHook(() => useAdminNarrow());
    expect(result.current).toBe(false);
  });
});
