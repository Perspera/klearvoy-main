'use client';

import Link from 'next/link';
import { useTranslation } from 'react-i18next';

export default function NotFound() {
  const { t } = useTranslation();

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[var(--surface)]">
      <div className="px-6 text-center">
        <h1 className="select-none font-display text-8xl font-semibold text-[var(--border)] md:text-9xl">
          404
        </h1>
        <div className="-mt-12 mb-8">
          <span aria-hidden="true" className="mx-auto mb-6 block h-[3px] w-9 rounded-full bg-accent" />
          <h2 className="mb-4 text-h2 text-ink md:text-h2-lg">
            {t('notFound.title')}
          </h2>
          <p className="mx-auto mb-8 max-w-md text-zinc-600">
            {t('notFound.description')}
          </p>
          <div className="flex flex-col justify-center gap-3 sm:flex-row">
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
