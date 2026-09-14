'use client';

import { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';

export const CONSENT_KEY = 'cookie-consent';
const CONSENT_EVENT = 'consent-changed';

// 用 useSyncExternalStore 而非 useEffect+setState：后者会触发 set-state-in-effect 规则
// （OP-12 同款问题）。getServerSnapshot 返回非 null 让 SSR 渲染 null，客户端水合后
// 再按真实 localStorage 状态显示——这正是该 API 的水合安全模式。

function subscribe(callback: () => void) {
  window.addEventListener(CONSENT_EVENT, callback);
  window.addEventListener('storage', callback); // 跨标签页同步
  return () => {
    window.removeEventListener(CONSENT_EVENT, callback);
    window.removeEventListener('storage', callback);
  };
}

function getSnapshot(): string | null {
  return localStorage.getItem(CONSENT_KEY);
}

function getServerSnapshot(): string | null {
  return 'decided' as unknown as string; // 非 null → 服务端与首帧隐藏，水合后再显现
}

export default function CookieConsent() {
  const { t } = useTranslation();
  const consent = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const decide = (value: 'granted' | 'denied') => {
    localStorage.setItem(CONSENT_KEY, value);
    // 本标签页内通知订阅者（storage 事件只跨标签页触发）
    window.dispatchEvent(new Event(CONSENT_EVENT));
  };

  // null = 未做选择 → 显示横幅；'granted'/'denied' → 隐藏
  if (consent !== null) return null;

  return (
    <div
      role="dialog"
      aria-label={t('cookieConsent.learnMore')}
      className="fixed bottom-4 left-4 right-4 sm:left-6 sm:right-auto sm:max-w-md z-50 rounded-2xl bg-white shadow-[0_12px_32px_-12px_rgba(0,0,0,0.25)] border border-zinc-200 p-5"
    >
      <p className="text-sm text-zinc-600 leading-relaxed">
        {t('cookieConsent.message')}{' '}
        <Link href="/privacy" className="underline text-zinc-900 hover:text-zinc-600">
          {t('cookieConsent.learnMore')}
        </Link>
      </p>
      <div className="flex gap-3 mt-4">
        <button
          onClick={() => decide('granted')}
          className="inline-flex items-center bg-zinc-900 text-white px-5 py-2 text-sm font-semibold rounded-xl hover:bg-zinc-800 transition-all active:scale-[0.98] cursor-pointer"
        >
          {t('cookieConsent.accept')}
        </button>
        <button
          onClick={() => decide('denied')}
          className="inline-flex items-center border border-zinc-200 text-zinc-900 px-5 py-2 text-sm font-semibold rounded-xl hover:bg-zinc-50 transition-all cursor-pointer"
        >
          {t('cookieConsent.decline')}
        </button>
      </div>
    </div>
  );
}
