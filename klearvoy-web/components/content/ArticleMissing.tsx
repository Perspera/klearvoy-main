import Link from 'next/link';

export interface ArticleMissingCrumb {
  label: string;
  href?: string;
}

interface ArticleMissingProps {
  breadcrumbLabel: string;
  crumbs: ArticleMissingCrumb[];
  title: string;
  hint: string;
  contactLabel: string;
  productsLabel: string;
}

const crumbLinkClass =
  'rounded-2xl underline-offset-4 transition-colors hover:text-ink hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2';

/**
 * 案例 / 新闻详情找不到文章时的空态。
 *
 * 和列表页的空态同一张卡片：说明、联系我们、浏览产品。不放配图，也不编一篇文章。
 */
export default function ArticleMissing({
  breadcrumbLabel,
  crumbs,
  title,
  hint,
  contactLabel,
  productsLabel,
}: ArticleMissingProps) {
  return (
    <div className="min-h-dvh bg-[var(--surface)]">
      <section className="bg-white">
        <div className="mx-auto max-w-4xl px-6 pb-16 lg:px-8">
          <nav aria-label={breadcrumbLabel} className="py-6 text-body-sm text-zinc-600">
            <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {crumbs.map((crumb, index) => {
                const last = index === crumbs.length - 1;
                return (
                  <li key={`${crumb.label}-${index}`} className="flex min-w-0 items-center gap-x-2">
                    {index > 0 && (
                      <span aria-hidden="true" className="text-zinc-300">
                        /
                      </span>
                    )}
                    {last || !crumb.href ? (
                      <span aria-current={last ? 'page' : undefined} className="min-w-0 text-ink">
                        {crumb.label}
                      </span>
                    ) : (
                      <Link href={crumb.href} className={crumbLinkClass}>
                        {crumb.label}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>

          <div className="mx-auto max-w-xl rounded-2xl border border-[var(--border-soft)] bg-[var(--surface)] px-8 py-10 text-center">
            <h1 className="mb-3 text-h4 text-ink">{title}</h1>
            <p className="mb-6 text-body-sm leading-relaxed text-[var(--slate)]">{hint}</p>
            <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link href="/contact" className="btn-primary">
                {contactLabel}
              </Link>
              <Link href="/products" className="btn-secondary">
                {productsLabel}
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
