'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * 后台「操作成功 → 显示一条绿色提示 → N 秒后自动消失」的统一实现。
 *
 * ## 为什么要有这个 hook
 *
 * 7 个后台页面各自写了 `setSuccessMsg(m); setTimeout(() => setSuccessMsg(''), 2000)`：
 * 定时器 id 没人持有，于是
 * - **组件卸载后定时器仍会执行**（对已卸载组件 setState；切页/关弹窗后残留回调）；
 * - **连续两次提示时前一个定时器不取消**，第一条的旧定时器会提前清掉第二条提示；
 * - 各页超时时间离散（2s / 4s），想改口径要改 N 处。
 *
 * 这里把「消息 + 定时器 id」收在一处：新一次 `show()` 先清掉上一次的定时器，
 * 卸载时清理挂起的定时器。
 *
 * @param defaultDurationMs 默认展示时长；单次可 `show(msg, duration)` 覆盖（文件库页 4s）。
 */
export interface FlashMessage {
  message: string;
  show: (message: string, durationMs?: number) => void;
  clear: () => void;
}

export function useFlashMessage(defaultDurationMs = 2000): FlashMessage {
  const [message, setMessage] = useState('');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const clear = useCallback(() => {
    clearTimer();
    setMessage('');
  }, [clearTimer]);

  const show = useCallback((next: string, durationMs = defaultDurationMs) => {
    clearTimer();
    setMessage(next);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setMessage('');
    }, durationMs);
  }, [clearTimer, defaultDurationMs]);

  // 卸载时清掉挂起的定时器：否则回调会在已卸载组件上 setState（React 警告 + 无意义工作）。
  useEffect(() => clearTimer, [clearTimer]);

  return { message, show, clear };
}
