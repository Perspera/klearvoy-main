'use client';

import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { ChevronEnd, ChevronStart } from '@/components/icons';

/**
 * 列表页分页（`/products`、`/news`、`/cases` 共用）。
 *
 * ## 为什么抽出来
 *
 * 三页的分页是同一段 40 行 JSX 抄了三份：`nav` + 上一页 + 页码状态 + 下一页，
 * 连 className 都一模一样。抄三份的直接代价不是行数，而是**改一处必须记得改三处**——
 * 分页链接的可点区域（`min-h-11`）与禁用态语义（`aria-hidden` 的 span 而不是 disabled 按钮）
 * 都属于"只改了一页也看不出坏"的那类细节。
 *
 * ## 本组件刻意**不**承担的两件事
 *
 * - **不拼 URL**：`hrefFor` 由调用方传入。三页的筛选维度完全不同（产品页七个维度、新闻页
 *   分类、案例页行业），把 URL 语义塞进来只会造出一个参数更多的组件。
 * - **不判断"有没有内容"**：`totalPages > 1` 才渲染是本组件自己的事，但"列表为空/取数失败时
 *   连分页都不该出现"是各页自己的口径（新闻/案例要求 `hasArticles`/`hasCases`），留在调用方。
 */

/** 三个列表页的分页键名一致：`paginationLabel` / `prevPage` / `nextPage` / `pageStatus`。 */
export type PaginationNamespace = 'products' | 'news' | 'cases';

interface PaginationProps {
  /** 当前页（**1 起**，与 URL `?page=` 同口径）。 */
  page: number;
  totalPages: number;
  /** 取哪一组文案（`products` / `news` / `cases` 三个命名空间的键名相同）。 */
  namespace: PaginationNamespace;
  /** 目标页码 → 链接。调用方负责把当前筛选状态拼进去。 */
  hrefFor: (page: number) => string;
}

const LINK_CLASS =
  'inline-flex min-h-11 items-center gap-1.5 rounded-2xl border border-[var(--border)] bg-white px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:border-ink hover:bg-[var(--surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2';

/** 禁用态：用 `aria-hidden` 的 span 占位，而不是 `disabled` 按钮 —— 这里没有可点的东西。 */
const DISABLED_CLASS =
  'inline-flex min-h-11 items-center gap-1.5 rounded-2xl border border-transparent bg-[var(--surface)] px-4 py-2.5 text-sm font-medium text-zinc-500';

export default function Pagination({ page, totalPages, namespace, hrefFor }: PaginationProps) {
  const { t } = useTranslation();

  // 只有一页时不渲染分页条：它此时不提供任何操作，只是占掉一行高度。
  if (totalPages <= 1) return null;

  const hasPrev = page > 1;
  const hasNext = page < totalPages;

  return (
    <nav
      aria-label={t(`${namespace}.paginationLabel`)}
      className="mt-12 flex items-center justify-center gap-4 border-t border-zinc-100 pt-8"
    >
      {hasPrev ? (
        <Link href={hrefFor(page - 1)} className={LINK_CLASS}>
          <ChevronStart size={16} />
          {t(`${namespace}.prevPage`)}
        </Link>
      ) : (
        <span aria-hidden="true" className={DISABLED_CLASS}>
          <ChevronStart size={16} />
          {t(`${namespace}.prevPage`)}
        </span>
      )}
      {/* `aria-live="polite"`：翻页是导航，读屏需要被告知"现在是第几页"。 */}
      <p aria-live="polite" className="text-sm tabular-nums text-zinc-600">
        {t(`${namespace}.pageStatus`, { page, total: totalPages })}
      </p>
      {hasNext ? (
        <Link href={hrefFor(page + 1)} className={LINK_CLASS}>
          {t(`${namespace}.nextPage`)}
          <ChevronEnd size={16} />
        </Link>
      ) : (
        <span aria-hidden="true" className={DISABLED_CLASS}>
          {t(`${namespace}.nextPage`)}
          <ChevronEnd size={16} />
        </span>
      )}
    </nav>
  );
}
