'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { CONSENT_KEY } from './CookieConsent';

// 同意状态订阅（与 CookieConsent 共享事件；无状态更新，仅触发 effect 重跑）
function subscribe(callback: () => void) {
  window.addEventListener('consent-changed', callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener('consent-changed', callback);
    window.removeEventListener('storage', callback);
  };
}

function getSnapshot(): boolean {
  return localStorage.getItem(CONSENT_KEY) === 'granted';
}

function getServerSnapshot(): boolean {
  return false;
}

/**
 * GA4 测量 ID 的白名单格式：`G-` + 大写字母/数字（例：`G-XXXXXXXXXX`）。
 *
 * 为什么必须校验：这个值来自 `NEXT_PUBLIC_GA_ID`，最终会被拼进 `<script>` 的**源码文本**。
 * 不校验的话，一个被污染的配置（例如 `x');alert(1);//`）就是一段可执行脚本（XSS）。
 * 格式不符时宁可不加载统计，也不要把未知字符串塞进脚本。
 */
const GA_ID_PATTERN = /^G-[A-Z0-9]+$/;

/**
 * OP-39：同意门控的 Google Analytics。此前 layout.tsx 在 <head> 无条件注入 gtag——
 * 现在只有 cookie-consent === 'granted' 时才注入；拒绝/未选择不影响任何站点功能。
 * 同意后即时生效（useSyncExternalStore 订阅 consent-changed / storage 事件）。
 */
export default function GoogleAnalytics({ gaId }: { gaId: string }) {
  const granted = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    if (!granted) return;
    if (!GA_ID_PATTERN.test(gaId)) {
      // 配置错误要说出来（否则"统计一直没数据"无从排查），但不能继续注入。
      console.warn('GoogleAnalytics: 无效的 GA4 测量 ID，已跳过注入:', gaId);
      return;
    }

    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${gaId}`;
    document.head.appendChild(script);

    // 内联脚本用 `JSON.stringify` 插入参数：即便上面的格式校验将来被放宽，
    // 引号/反斜杠/换行也会被正确转义，不会提前闭合字符串。
    const inline = document.createElement('script');
    inline.innerHTML = `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config',${JSON.stringify(gaId)});`;
    document.head.appendChild(inline);

    return () => {
      script.remove();
      inline.remove();
    };
  }, [granted, gaId]);

  return null;
}
