// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { useFlashMessage } from './useFlashMessage';

/**
 * `useFlashMessage` 的三条口径（从 7 个后台页面收敛来的 setTimeout）：
 * 1. 到点自动清空；
 * 2. **连续两次提示**时前一个定时器必须被取消——否则第一条的旧定时器会提前清掉第二条；
 * 3. 卸载时清掉挂起的定时器，回调不会落到已卸载组件上。
 *
 * 用假定时器：真等 2 秒既慢又会让用例在不同机器上抖动。
 */

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('useFlashMessage', () => {
  it('默认 2 秒后自动清空', () => {
    const { result } = renderHook(() => useFlashMessage());
    expect(result.current.message).toBe('');

    act(() => result.current.show('已保存'));
    expect(result.current.message).toBe('已保存');

    act(() => vi.advanceTimersByTime(1999));
    expect(result.current.message).toBe('已保存');

    act(() => vi.advanceTimersByTime(1));
    expect(result.current.message).toBe('');
  });

  it('连续两次 show 会取消前一个定时器，第二条不会被旧定时器提前清掉', () => {
    const { result } = renderHook(() => useFlashMessage());

    act(() => result.current.show('第一条'));
    act(() => vi.advanceTimersByTime(1500));

    // 第二条出现在第一条的 2 秒窗口内，应当重新计时 2 秒
    act(() => result.current.show('第二条'));
    expect(result.current.message).toBe('第二条');

    act(() => vi.advanceTimersByTime(600));
    // 此时距第一条 show 已 2.1 秒：若旧定时器没被取消，这里会被清空
    expect(result.current.message).toBe('第二条');

    act(() => vi.advanceTimersByTime(1400));
    expect(result.current.message).toBe('');
  });

  it('单次可覆盖展示时长（文件库页用 4 秒）', () => {
    const { result } = renderHook(() => useFlashMessage());

    act(() => result.current.show('上传失败详情', 4000));
    act(() => vi.advanceTimersByTime(2000));
    expect(result.current.message).toBe('上传失败详情');

    act(() => vi.advanceTimersByTime(2000));
    expect(result.current.message).toBe('');
  });

  it('卸载时清掉挂起的定时器', () => {
    const { result, unmount } = renderHook(() => useFlashMessage());

    act(() => result.current.show('提示'));
    expect(vi.getTimerCount()).toBe(1);

    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
