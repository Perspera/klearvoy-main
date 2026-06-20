'use client';

import Link from 'next/link';
import { useTranslation } from 'react-i18next';

export default function NotFound() {
  const { t, i18n } = useTranslation();
  const isZh = i18n.language === 'zh';

  return (
    <div className="min-h-screen bg-[#f9fafb] flex items-center justify-center">
      <div className="text-center px-6">
        <h1 className="text-8xl md:text-9xl font-semibold text-zinc-200 select-none">
          404
        </h1>
        <div className="-mt-12 mb-8">
          <h2 className="text-2xl md:text-3xl font-semibold text-zinc-900 mb-4">
            {isZh ? '页面未找到' : 'Page Not Found'}
          </h2>
          <p className="text-zinc-500 max-w-md mx-auto mb-8">
            {isZh ? '您访问的页面不存在或已被移动。' : "The page you are looking for doesn't exist or has been moved."}
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link
              href="/"
              className="inline-flex items-center bg-zinc-900 text-white px-8 py-3 text-sm font-semibold rounded-2xl hover:bg-zinc-800 transition-all active:scale-[0.98]"
            >
              {isZh ? '返回首页' : 'Back to Home'}
            </Link>
            <Link
              href="/products"
              className="inline-flex items-center border border-zinc-200 text-zinc-900 px-8 py-3 text-sm font-semibold rounded-2xl hover:bg-zinc-50 transition-all"
            >
              {isZh ? '浏览产品' : 'Browse Products'}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
