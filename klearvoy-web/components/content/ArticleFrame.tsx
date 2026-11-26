import Image from 'next/image';
import Link from 'next/link';
import { BADGE_STYLE } from '@/lib/design';
import { unoptimizeImage } from '@/lib/image-optimization';

export interface ArticleCrumb {
  label: string;
  href?: string;
}

export interface ArticleLink {
  href: string;
  label: string;
}

interface ArticleFrameProps {
  breadcrumbLabel: string;
  crumbs: ArticleCrumb[];
  badge?: string;
  /** 已格式化的日期。`dateTime` 是 ISO 日期部分，给 `<time>` 用。 */
  dateLabel?: string;
  dateTime?: string;
  title: string;
  /** 摘要。与正文相同则不要传，避免同一段出现两次。 */
  lede?: string;
  image?: { src: string; alt: string } | null;
  body?: string;
  relatedTitle?: string;
  related?: ArticleLink[];
  back: ArticleLink;
  primary: ArticleLink;
}

const crumbLinkClass =
  'rounded-2xl underline-offset-4 transition-colors hover:text-ink hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2';

const relatedLinkClass =
  'flex min-h-11 items-center rounded-2xl border border-[var(--border)] bg-white px-4 text-body-sm font-medium text-ink transition-colors hover:border-accent hover:text-accent-deep focus:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2';

/**
 * 案例 / 新闻详情共用的正文版式。
 *
 * 配图用 4:3 镜框和 `object-contain`：内容图比例不固定，裁切会把主体切掉。
 * 没有图就不画占位照片。相关链接由调用方传入——有同栏目条目时是那些条目，
 * 没有时是产品与联系，不在这里编标题。
 */
export default function ArticleFrame({
  breadcrumbLabel,
  crumbs,
  badge,
  dateLabel,
  dateTime,
  title,
  lede,
  image,
  body,
  relatedTitle,
  related = [],
  back,
  primary,
}: ArticleFrameProps) {
  return (
    <div className="min-h-dvh bg-[var(--surface)]">
      <section className="bg-white">
        <div className="mx-auto max-w-4xl px-6 lg:px-8">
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

          <article className="pb-16">
            <header className="pb-8">
              {(badge || dateLabel) && (
                <div className="mb-4 flex flex-wrap items-center gap-3">
                  {badge && (
                    <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${BADGE_STYLE}`}>
                      {badge}
                    </span>
                  )}
                  {dateLabel && (
                    <time dateTime={dateTime} suppressHydrationWarning className="text-sm tabular-nums text-zinc-500">
                      {dateLabel}
                    </time>
                  )}
                </div>
              )}
              <span aria-hidden="true" className="mb-4 block h-[3px] w-9 rounded-full bg-accent" />
              <h1 className="text-h2 text-ink md:text-h2-lg">{title}</h1>
              {lede && <p className="mt-6 max-w-[65ch] text-body leading-relaxed text-[var(--slate)]">{lede}</p>}
            </header>

            {image && (
              <div className="relative mb-10 aspect-[4/3] overflow-hidden rounded-2xl border border-[var(--border-soft)] bg-[var(--surface)]">
                <Image
                  src={image.src}
                  alt={image.alt}
                  fill
                  className="object-contain"
                  sizes="(min-width: 1024px) 896px, 100vw"
                  quality={85}
                  unoptimized={unoptimizeImage(image.src)}
                />
              </div>
            )}

            {body && (
              <div className="max-w-[65ch] whitespace-pre-line text-body leading-relaxed text-[var(--slate)]">{body}</div>
            )}

            {relatedTitle && related.length > 0 && (
              <section aria-labelledby="article-related" className="mt-12">
                <h2
                  id="article-related"
                  className="mb-4 font-display text-caption font-semibold uppercase tracking-[0.1em] text-zinc-500"
                >
                  {relatedTitle}
                </h2>
                <ul className="grid gap-3 sm:grid-cols-2">
                  {related.map((item) => (
                    <li key={item.href}>
                      <Link href={item.href} className={relatedLinkClass}>
                        {item.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <footer className="mt-12 flex flex-col-reverse gap-3 border-t border-[var(--border-soft)] pt-8 sm:flex-row sm:items-center sm:justify-between">
              <Link href={back.href} className="btn-secondary">
                {back.label}
              </Link>
              <Link href={primary.href} className="btn-primary">
                {primary.label}
              </Link>
            </footer>
          </article>
        </div>
      </section>
    </div>
  );
}
