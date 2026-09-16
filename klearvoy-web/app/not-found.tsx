'use client';

import Link from 'next/link';
import { useTranslation } from 'react-i18next';

export default function NotFound() {
  const { t } = useTranslation();

  return (
    <div className="min-h-dvh bg-[#f9fafb] flex items-center justify-center">
      <div className="text-center px-6">
        <h1 className="text-8xl md:text-9xl font-semibold text-zinc-200 select-none">
          404
        </h1>
        <div className="-mt-12 mb-8">
          <h2 className="text-2xl md:text-3xl font-semibold text-zinc-900 mb-4">
            {t('notFound.title')}
          </h2>
          <p className="text-zinc-500 max-w-md mx-auto mb-8">
            {t('notFound.description')}
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link
              href="/"
              className="btn-primary"
            >
              {t('notFound.backHome')}
            </Link>
            <Link
              href="/products"
              className="btn-secondary"
            >
              {t('notFound.browseProducts')}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
