'use client';

import { useState, useSyncExternalStore } from 'react';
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

/**
 * 存储不可用时按「已决定」处理，不显示横幅。
 *
 * useSyncExternalStore 在**渲染期同步调用** getSnapshot，这里若让 localStorage 的
 * SecurityError 冒泡（Safari 隐私模式、sandbox opaque origin、企业策略禁用站点数据），
 * 整个 ClientLayout 子树会被 app/error.tsx 替换——不是横幅不显示，是整页挂掉。
 * 返回非 null 与 getServerSnapshot 同义：静默隐藏，不打断浏览。
 */
function getSnapshot(): string | null {
  try {
    return localStorage.getItem(CONSENT_KEY);
  } catch {
    return 'decided';
  }
}

function getServerSnapshot(): string | null {
  return 'decided'; // 非 null → 服务端与首帧隐藏，水合后再显现
}

export default function CookieConsent() {
  const { t } = useTranslation();
  const consent = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  // 写入失败时只在本标签页内收起横幅。用组件状态而非模块级变量：
  // 后者会跨测试/跨挂载实例泄漏（乱序跑测试时前一条用例的"同意"会让后面的横幅不显示）。
  const [dismissedWithoutStorage, setDismissedWithoutStorage] = useState(false);

  const decide = (value: 'granted' | 'denied') => {
    // 写入失败（存储禁用 / 配额满）不能拦住用户收起横幅：
    // 本标签页靠下面的状态收起，下次访问重新问——比"点了没反应"好。
    try {
      localStorage.setItem(CONSENT_KEY, value);
    } catch {
      setDismissedWithoutStorage(true);
    }
    // 本标签页内通知订阅者（storage 事件只跨标签页触发）
    window.dispatchEvent(new Event(CONSENT_EVENT));
  };

  // null = 未做选择 → 显示横幅；'granted'/'denied' 或存储失败已收起 → 隐藏
  if (consent !== null || dismissedWithoutStorage) return null;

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
