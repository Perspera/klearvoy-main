'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import type { ProductResponse } from '@/lib/api';
import { productDisplayName, productImages } from '@/lib/catalog';

/**
 * 前台产品卡片（产品中心网格与详情页"相关产品"共用）。
 *
 * 为什么抽出来：列表页与详情页此前各写了一份卡片，两边的取名、取图、缺图兜底、尺寸声明
 * 都不同——详情页的"相关产品"一直漏掉多图字段（只用 imagePath），且取名没有回退。
 * 共用一份实现后，改一处两边同时生效。
 *
 * 结构上修掉的缺陷：此前整张卡是一个 <Link>，里面又嵌了"定制"<button>。交互元素嵌套
 * 属于无效 HTML，读屏会把整卡内容念成链接名，"定制"按钮也无法用键盘单独聚焦。
 * 现在卡片里只有一个链接——产品标题本身；"查看详情"退化为纯视觉引导（aria-hidden 的
 * <span>），"定制"是独立按钮。这样 Tab 顺序里每个目标只出现一次，语义也合法。
 *
 * 注意：这里刻意**没有**用"绝对定位伪元素铺满整卡"的常见做法——那会让伪元素盖住
 * "定制"按钮，要么得给按钮加 z-index 再叠一层，要么就会出现"看起来能点、实际被覆盖"
 * 的问题。可点击范围收敛到标题，是更诚实的交互。
 */

interface ProductCardProps {
  product: ProductResponse;
  /** 当前语言（由调用方从 i18n 传入，避免卡片内重复读一次）。 */
  lang: string;
  /** 缺图时的兜底文案；不传则用 products.defaultDescription。 */
  fallbackDescription?: string;
  /** 点"定制"时回调；不传则只渲染"查看详情"入口。 */
  onCustomize?: (product: ProductResponse) => void;
  /** 图片尺寸声明，两处版式的实际渲染盒不同。 */
  imageSizes?: string;
}

export default function ProductCard({
  product,
  lang,
  fallbackDescription,
  onCustomize,
  imageSizes = '(min-width: 1024px) 224px, 40vw',
}: ProductCardProps) {
  const { t } = useTranslation();

  const name = productDisplayName(product, lang);
  const images = productImages(product);
  const materialLabel = (product.materialName || product.material || '').trim();

  // 只显示真的有值的元信息，不做占位——空 chip 比没有 chip 更差。
  const meta = [materialLabel, (product.subtype || '').trim()].filter((v) => v !== '');
  const description =
    (fallbackDescription || '').trim() || meta.join(' · ') || t('products.defaultDescription');

  return (
    <article className="group relative flex flex-col gap-5 rounded-2xl border border-zinc-100 bg-white p-4 transition-shadow duration-300 focus-within:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.12)] hover:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.08)] sm:flex-row">
      <div className="relative h-52 w-full shrink-0 overflow-hidden rounded-xl bg-zinc-50 sm:h-52 sm:w-52 lg:w-56">
        {images.length > 0 ? (
          <>
            <Image
              src={images[0]}
              alt={name}
              fill
              className="object-cover transition-transform duration-500 group-hover:scale-105"
              sizes={imageSizes}
              quality={85}
              loading="lazy"
              /* 远程图（OSS）走 unoptimized：服务端优化远程图有 7s 超时风险，
                 上一轮引入时未留理由，这里保持现状不做行为变更，待有真实网络测量再议。 */
              unoptimized={images[0].startsWith('http')}
            />
            {images.length > 1 && (
              <span
                aria-hidden="true"
                className="absolute bottom-2 right-2 rounded-full bg-black/60 px-2 py-0.5 text-xs tabular-nums text-white"
              >
                +{images.length - 1}
              </span>
            )}
          </>
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <svg aria-hidden="true" className="h-10 w-10 text-zinc-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col justify-center py-1">
        <h3 className="mb-2 text-lg font-semibold text-zinc-900">
          <Link
            href={`/products/${product.id}`}
            className="line-clamp-2 rounded underline-offset-4 transition-colors hover:text-zinc-600 hover:underline focus-visible:underline"
          >
            {name}
          </Link>
        </h3>

        {meta.length > 0 && (
          <div className="mb-2 flex flex-wrap items-center gap-2">
            {(product.seriesName || '').trim() !== '' && (
              <span className="rounded bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-600">
                {product.seriesName}
              </span>
            )}
            {materialLabel !== '' && <span className="text-xs text-zinc-500">{materialLabel}</span>}
          </div>
        )}

        <p className="mb-4 line-clamp-2 text-sm leading-relaxed text-zinc-600">{description}</p>

        <div className="flex items-center gap-2">
          {/* 视觉上是"查看详情"按钮，语义上不重复可聚焦：真正的链接是上面的标题，
              这里只做视觉引导（aria-hidden），避免同一目标在 Tab 顺序里出现两次。 */}
          <span
            aria-hidden="true"
            className="min-h-11 flex-1 rounded-xl border border-zinc-200 py-2.5 text-center text-sm font-medium text-zinc-700 transition-colors group-hover:border-zinc-900 group-hover:bg-zinc-900 group-hover:text-white"
          >
            {t('products.viewDetails')}
          </span>
          {onCustomize && (
            <button
              type="button"
              onClick={() => onCustomize(product)}
              aria-label={`${t('products.customize')} — ${name}`}
              className="relative z-10 min-h-11 cursor-pointer rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-700"
            >
              {t('products.customize')}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
