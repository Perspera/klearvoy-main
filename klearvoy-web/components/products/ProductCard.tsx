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
 * 可点击范围为什么是"整卡"：
 * 此前卡片里只有标题一个链接，而视觉上的"查看详情"是一个 aria-hidden 的 <span>——
 * 它看起来像按钮、点下去却没有任何反应（实测点击后 URL 不变），用户会以为"产品中心
 * 看不了详情"。现在改成 stretched-link 模式：一张绝对定位的 <Link> 铺满整卡（最后
 * 一个子元素、z 序在普通内容之上），点击图片 / 卡片主体 / "查看详情" 任意位置都进详情页。
 * "定制"按钮保持 `relative z-10`，压在链接之上，仍是独立可点的按钮——不产生 `<a>` 嵌套
 * 交互元素，也不破坏"一个目标只有一个焦点"（每卡 Tab 顺序 = 1 个链接 + 1 个按钮）。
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
      <div className="relative h-52 w-full shrink-0 overflow-hidden rounded-2xl bg-zinc-50 sm:h-52 sm:w-52 lg:w-56">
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
                className="absolute bottom-2 end-2 rounded-full bg-black/60 px-2 py-0.5 text-xs tabular-nums text-white"
              >
                +{images.length - 1}
              </span>
            )}
          </>
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <svg aria-hidden="true" className="h-10 w-10 text-zinc-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </div>
        )}
      </div>

      {/* 文本列去掉 justify-center：栅格里同一行的卡片等高，`justify-center` 会让
          "描述长短不同"直接变成"CTA 高低不齐"。改成默认顶部对齐 + CTA 上 `mt-auto`
          （与详情页 ProductDetailClient 的操作区同一口径）后，一行卡片的 CTA 对齐在同一条线上。
          注：flex 里 auto margin 会先吸走全部剩余空间，`justify-*` 随之失效——两者同时写
          只会让人以为是 `justify-center` 在生效，故删掉。 */}
      <div className="flex min-w-0 flex-1 flex-col py-1">
        {/* 标题不再是链接：整卡链接（下方 stretched link）负责导航，这里只保留标题语义。
            悬停时给一点颜色变化，保持"可点"的视觉引导。 */}
        <h3 className="mb-2 line-clamp-2 text-lg font-semibold text-zinc-900 transition-colors group-hover:text-zinc-700">
          {name}
        </h3>

        {meta.length > 0 && (
          <div className="mb-2 flex flex-wrap items-center gap-2">
            {(product.seriesName || '').trim() !== '' && (
              <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-600">
                {product.seriesName}
              </span>
            )}
            {materialLabel !== '' && <span className="text-xs text-zinc-500">{materialLabel}</span>}
          </div>
        )}

        <p className="mb-4 line-clamp-2 text-sm leading-relaxed text-zinc-600">{description}</p>

        <div className="mt-auto flex items-center gap-2">
          {/* 视觉上是"查看详情"按钮，真实交互由覆盖整卡的 stretched link 提供（见下方）。
              保持 aria-hidden：链接的可访问名来自其 aria-label，避免读屏重复念一遍。 */}
          <span
            aria-hidden="true"
            className="min-h-11 flex-1 rounded-2xl border border-zinc-200 py-2.5 text-center text-sm font-medium text-zinc-700 transition-colors group-hover:border-zinc-900 group-hover:bg-zinc-900 group-hover:text-white"
          >
            {t('products.viewDetails')}
          </span>
          {onCustomize && (
            <button
              type="button"
              onClick={() => onCustomize(product)}
              aria-label={`${t('products.customize')} — ${name}`}
              /* z-10 必须在 stretched link 之上：否则整卡链接会盖住"定制"按钮。 */
              className="btn-primary relative z-10"
            >
              {t('products.customize')}
            </button>
          )}
        </div>
      </div>

      {/* Stretched link：整卡可点，进详情页。
          作为 article 的最后一个子元素（绝对定位、z 序在普通内容之上）盖住图片与正文；
          "定制"按钮 z-10 仍在其上。焦点环跟随卡片形状。 */}
      <Link
        href={`/products/${product.id}`}
        aria-label={`${t('products.viewDetails')} — ${name}`}
        className="absolute inset-0 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/40 focus-visible:ring-offset-2"
      />
    </article>
  );
}
