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
  return 'decided'; // 非 null → 服务端与首帧隐藏，水合后再显现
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

  // 非模态横幅没有焦点陷阱，不能用 dialog。可访问名指向正文节点，
  // 不把「隐私政策」链接文案算进去——那是链接自己的名字。
  return (
    <div
      role="region"
      aria-labelledby="cookie-consent-message"
      className="cookie-consent px-4 py-4 sm:px-6"
    >
      <div className="mx-auto flex max-w-7xl flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm leading-relaxed text-zinc-600">
          <span id="cookie-consent-message">{t('cookieConsent.message')}</span>{' '}
          <Link href="/privacy" className="text-zinc-900 underline hover:text-zinc-600">
            {t('cookieConsent.learnMore')}
          </Link>
        </p>
        <div className="flex shrink-0 gap-3">
          <button
            onClick={() => decide('granted')}
            className="btn-primary"
          >
            {t('cookieConsent.accept')}
          </button>
          <button
            onClick={() => decide('denied')}
            className="btn-secondary"
          >
            {t('cookieConsent.decline')}
          </button>
        </div>
      </div>
    </div>
  );
}
