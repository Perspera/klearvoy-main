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
 * OP-39：同意门控的 Google Analytics。此前 layout.tsx 在 <head> 无条件注入 gtag——
 * 现在只有 cookie-consent === 'granted' 时才注入；拒绝/未选择不影响任何站点功能。
 * 同意后即时生效（useSyncExternalStore 订阅 consent-changed / storage 事件）。
 */
export default function GoogleAnalytics({ gaId }: { gaId: string }) {
  const granted = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    if (!granted) return;

    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${gaId}`;
    document.head.appendChild(script);

    const inline = document.createElement('script');
    inline.innerHTML = `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${gaId}');`;
    document.head.appendChild(inline);

    return () => {
      script.remove();
      inline.remove();
    };
  }, [granted, gaId]);

  return null;
}
