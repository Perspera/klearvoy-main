'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';

// 路由级 error boundary（app/error.tsx）。组件原名 GlobalError，与根级 app/global-error.tsx
// （本仓不存在）易混淆，改名 RouteError。样式此前是 #0a0a0f 底 + 青紫渐变按钮
// （linear-gradient(#06d6f0, #a855f7)）的另一套主题残留，与全站 zinc + 黄铜语言割裂（OP-40），
// 现对齐 not-found.tsx 的 zinc 写法；文案此前整页硬编码英文，现接入 i18n（error.* ×10 语言）。
export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useTranslation();

  useEffect(() => {
    console.error('Route error boundary:', error);
  }, [error]);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[var(--surface)]">
      <div className="px-6 text-center">
        <h1 className="select-none font-display text-8xl font-semibold text-[var(--border)] md:text-9xl">
          500
        </h1>
        <div className="-mt-12 mb-8">
          <span aria-hidden="true" className="mx-auto mb-6 block h-[3px] w-9 rounded-full bg-accent" />
          <h2 className="mb-4 text-h2 text-ink md:text-h2-lg">
            {t('error.title')}
          </h2>
          <p className="mx-auto mb-8 max-w-md text-zinc-600">
            {t('error.description')}
          </p>
          <div className="flex flex-col justify-center gap-3 sm:flex-row">
            <button
              onClick={reset}
              className="btn-primary"
            >
              {t('error.tryAgain')}
            </button>
            {/* 用 next/link 而不是裸 <a>：裸 <a href="/"> 是整页刷新，
                既丢掉客户端路由状态，也被 @next/next/no-html-link-for-pages 判为错误。 */}
            <Link
              href="/"
              className="btn-secondary"
            >
              {t('error.backHome')}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
