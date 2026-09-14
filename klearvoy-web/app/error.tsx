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
    <div className="min-h-screen bg-[#f9fafb] flex items-center justify-center">
      <div className="text-center px-6">
        <h1 className="text-8xl md:text-9xl font-semibold text-zinc-200 select-none">
          500
        </h1>
        <div className="-mt-12 mb-8">
          <h2 className="text-2xl md:text-3xl font-semibold text-zinc-900 mb-4">
            {t('error.title')}
          </h2>
          <p className="text-zinc-500 max-w-md mx-auto mb-8">
            {t('error.description')}
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <button
              onClick={reset}
              className="inline-flex items-center bg-zinc-900 text-white px-8 py-3 text-sm font-semibold rounded-2xl hover:bg-zinc-800 transition-all active:scale-[0.98] cursor-pointer"
            >
              {t('error.tryAgain')}
            </button>
            {/* 用 next/link 而不是裸 <a>：裸 <a href="/"> 是整页刷新，
                既丢掉客户端路由状态，也被 @next/next/no-html-link-for-pages 判为错误。 */}
            <Link
              href="/"
              className="inline-flex items-center border border-zinc-200 text-zinc-900 px-8 py-3 text-sm font-semibold rounded-2xl hover:bg-zinc-50 transition-all"
            >
              {t('error.backHome')}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
