'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import type { ProductResponse } from '@/lib/api';
import { productDescription, productDisplayName, productFinishLabels, productImages, productMaterialLabels, productTitleRepeatsModel, productsFilterPath, seriesLabelFromProduct, summarizeFinishLabels } from '@/lib/catalog';
import { unoptimizeImage } from '@/lib/image-optimization';
import { Photo } from '@/components/icons';

export { productCardGridClassName } from './product-card-grid';

/**
 * 前台产品卡片（产品中心网格与详情页"相关产品"共用）。
 *
 * 为什么抽出来：列表页与详情页此前各写了一份卡片，两边的取名、取图、缺图兜底、尺寸声明
 * 都不同——详情页的"相关产品"一直漏掉多图字段（只用 imagePath），且取名没有回退。
 * 共用一份实现后，改一处两边同时生效。系列落地页也走这一份。
 *
 * 版式是样卡 v4 的竖卡：图在上（4:3），型号 / 标题 / 简介在下。
 * 图文不再左右并排——横卡进多列会被挤扁。「查看详情」始终画在卡片上，
 * 不放进只在悬停时出现的层。
 *
 * 可点击范围为什么是"整卡"：
 * 此前卡片里只有标题一个链接，而视觉上的"查看详情"是一个 aria-hidden 的 <span>——
 * 它看起来像按钮、点下去却没有任何反应（实测点击后 URL 不变），用户会以为"产品中心
 * 看不了详情"。现在改成 stretched-link 模式：一张绝对定位的 <Link> 铺满整卡（最后
 * 一个子元素、z 序在普通内容之上），点击图片 / 卡片主体 / "查看详情" 任意位置都进详情页。
 * "定制"按钮保持 `relative z-10`，压在链接之上，仍是独立可点的按钮——不产生 `<a>` 嵌套
 * 交互元素。
 *
 * 为什么卡片里还有第二个链接（材质，B12/OP-70）：
 * 列表页一直有可用的材质筛选，但入口只在筛选条上，而卡片里读到的材质是一段死文本——
 * 这个能力"存在但不可发现"。把材质链到 `?category=<后端材质码>`（口径见
 * `lib/catalog.ts#productsFilterPath`）之后，从卡片就能顺着一个维度继续逛。
 *
 * 三条取舍（写下来，免得下次被当成 bug "修"掉）：
 * ① 焦点停靠点由 2 个变成 **3 个**（材质链接 → 定制按钮 → 整卡链接）。这是**有意**的第二个
 *    目的地，与"同一个目标出现两个焦点"那种缺陷不是一回事；`ProductCard.test.tsx` 的焦点流
 *    守卫按新形状锁死，而不是放宽成"至少 2 个"。
 * ② 有意**不拦截**这个链接的导航。卡片在列表页、详情页"相关产品"、系列落地页三处共用，
 *    只有真链接在三处都成立（若改成拦截 + pushState，在另两处点了会毫无反应）。
 *    代价是：从列表页点它会走一次**真实导航**，服务端组件按 URL 重跑一次取数——但列表页已改为
 *    **服务端分页**，只取当前页（`PRODUCTS_PAGE_SIZE = 12`，请求路径由
 *    `lib/products-query.ts#buildProductsApiPath` 拼），**不再有 `size=500` 的全量拉取**。
 *    `cache:'no-store'` 口径不变（`lib/server-api.ts#fetchApi` 默认就是 `no-store`，本批未传 cache）。
 *    筛选条上的 chip 仍是"不重取数"的快路径，这里是有意的例外——它还得同时承担"从别的页面进来"
 *    与"新标签页打开"。
 * ③ 没有材质码（只有显示名）时退回纯文本，不渲染一个指向空筛选的链接。
 */

interface ProductCardProps {
  product: ProductResponse;
  /** 当前语言（由调用方从 i18n 传入，避免卡片内重复读一次）。 */
  lang: string;
  /** 缺图时的兜底文案；不传则用 products.defaultDescription。 */
  fallbackDescription?: string;
  /** 点"定制"时回调；不传则只渲染"查看详情"入口。 */
  onCustomize?: (product: ProductResponse) => void;
  /**
   * 列表页有吸顶筛选时，焦点滚入要多让出筛选条的高度。
   * 导航高度由 html 的 scroll-padding 负责，这里只补筛选条，两者会相加。
   */
  clearSticky?: boolean;
  /** 图片尺寸声明。竖卡的图是整卡宽，默认按 1 / 2 / 3 列估算。 */
  imageSizes?: string;
}

export default function ProductCard({
  product,
  lang,
  fallbackDescription,
  onCustomize,
  clearSticky = false,
  imageSizes = '(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw',
}: ProductCardProps) {
  const { t } = useTranslation();

  const name = productDisplayName(product, lang);
  const images = productImages(product);
  // 系列名已迁到翻译表（seriesTranslations），按当前语言取（回退链见 lib/translations.ts）。
  const seriesLabel = seriesLabelFromProduct(product, lang);
  // 材质/表面处理有**两个来源**：结构化的 `materials`/`finishes`（T03 起，来自 M2M 表）优先，
  // 回退到遗留的扁平列（`material`/`materialName`，旧 demo 数据）。新导入的 209 条产品只填
  // M2M、不填遗留列，所以**必须**先读结构化维度，否则卡片上什么都不显示。
  const materialLabels = productMaterialLabels(product, lang);
  const finishLabels = productFinishLabels(product, lang);
  // 材质筛选链接要用**后端材质代码**（`?material=` 的语义就是它），显示名与筛选语义对不上。
  // 优先结构化第一条的 code，回退遗留 `material` 列。
  const legacyMaterialCode = (product.material || '').trim();
  const materialCode = (product.materials[0]?.code || '').trim() || legacyMaterialCode;
  const materialLabel =
    materialLabels.length > 0
      ? materialLabels.join(' · ')
      : (product.materialName || '').trim() || legacyMaterialCode;
  const finishLabel = summarizeFinishLabels(finishLabels);
  const finishFull = finishLabels.join(' · ');
  const stickyClear = clearSticky ? 'scroll-mt-below-filter' : '';
  const sku = (product.companyCode || '').trim();
  // 品名就是型号时（例如译文直接回了编码），型号行和标题会各写一遍。只留标题。
  const nameRepeatsModel = productTitleRepeatsModel(name, sku);
  const placeholderLabel = sku !== '' ? sku : name;

  const subtype = (product.subtype || '').trim();
  // 简介只用调用方文案或已审译文。没有译文时不把材质/工艺再抄进段落——那一行已经在卡片底部。
  const description = (fallbackDescription || '').trim() || productDescription(product, lang);

  return (
    <article className="group relative flex h-full min-w-0 flex-col rounded-2xl border border-[var(--border-soft)] bg-white transition-[border-color,box-shadow] duration-300 hover:border-[var(--border)] hover:shadow-[var(--shadow-md)] focus-within:border-[var(--border)] focus-within:shadow-[var(--shadow-md)]">
      {/* 圆角只裁在图上，不裁整张 article：整卡链接的焦点环画在盒子外侧，overflow-hidden 会把它剪掉。 */}
      <div className="relative aspect-[4/3] w-full shrink-0 overflow-hidden rounded-t-2xl bg-[var(--surface)]">
        {images.length > 0 ? (
          <Image
            // `images[0]!`：上面的 `images.length > 0` 已保证存在（非空断言在此是事实）。
            src={images[0]!}
            alt={name}
            fill
            className="object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
            sizes={imageSizes}
            quality={85}
            loading="lazy"
            /* 远程图（OSS）是否跳过优化，由 lib/image-optimization 的单一开关决定（OP-67）：
               Next 抓远程图的 7s 超时硬编码、不可配，需等预发受控 A/B 再定，故默认仍跳过。 */
            unoptimized={unoptimizeImage(images[0])}
          />
        ) : placeholderLabel !== '' ? (
          // 缺图用型号排印占位，不再只放一枚淡图标。文案给读屏的是下面的标题，这里隐藏避免念两遍。
          <div className="flex h-full w-full items-center justify-center px-6">
            <span
              aria-hidden="true"
              className="line-clamp-2 max-w-full text-center font-display text-h2 font-semibold uppercase tracking-[0.08em] text-ink"
            >
              {placeholderLabel}
            </span>
          </div>
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <Photo size={40} className="text-zinc-300" />
          </div>
        )}
        {seriesLabel !== '' && (
          <span className="absolute start-3 top-3 max-w-[75%] truncate rounded-full bg-ink/80 px-2.5 py-1 font-display text-[10px] font-semibold uppercase tracking-[0.06em] text-white">
            {seriesLabel}
          </span>
        )}
        {images.length > 1 && (
          <span
            aria-hidden="true"
            className="absolute bottom-2 end-2 rounded-full bg-black/60 px-2 py-0.5 text-xs tabular-nums text-white"
          >
            +{images.length - 1}
          </span>
        )}
      </div>

      {/* 文本列去掉 justify-center：栅格里同一行的卡片等高，`justify-center` 会让
          "描述长短不同"直接变成"CTA 高低不齐"。改成默认顶部对齐 + 操作簇上 `mt-auto`
          后，一行卡片的「查看详情」对齐在同一条线上。
          注：flex 里 auto margin 会先吸走全部剩余空间，`justify-*` 随之失效——两者同时写
          只会让人以为是 `justify-center` 在生效，故删掉。 */}
      <div className="flex min-w-0 flex-1 flex-col px-4 pb-5 pt-4">
        {sku !== '' && !nameRepeatsModel && (
          <p className="mb-1.5 font-display text-caption font-semibold uppercase tracking-[0.08em] text-accent tabular-nums">
            {sku}
          </p>
        )}
        {/* 标题不再是链接：整卡链接（下方 stretched link）负责导航，这里只保留标题语义。
            品名等于型号时：有图则这一行用青瓷字距单独呈现型号；缺图时型号已在图区排印，
            标题只留给读屏，避免同一串再出现一遍。 */}
        <h3
          className={
            nameRepeatsModel && images.length === 0
              ? 'sr-only'
              : nameRepeatsModel
                ? 'mb-2 line-clamp-2 font-display text-base font-semibold uppercase tracking-[0.08em] text-accent tabular-nums'
                : 'mb-2 line-clamp-2 text-base font-semibold text-ink'
          }
        >
          {name}
        </h3>

        {description !== '' && (
          <p className="line-clamp-2 text-[13px] leading-relaxed text-[var(--muted)]">{description}</p>
        )}

        <div className="mt-auto flex flex-col gap-3 pt-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-x-2 text-xs text-[var(--slate)]">
              {/* 材质链到"按材质筛选"（B12/OP-70；URL 参数是 `?material=<后端材质码>`）。下划线是唯一的
                  可点信号——元信息行里塞不下一个 44px 命中区（WCAG 2.5.8 对行内文本链接有豁免），硬撑会把
                  卡片的节奏撑坏；筛选条上的 chip 是独立控件，那边才用 min-h-11。
                  `relative z-10` 必须在 stretched link 之上，否则整卡链接会盖住它（同"定制"按钮）。
                  可访问名带上 `products.material` 前缀：单独念一个"steel"没有上下文，而前缀
                  不遮住可见文本（WCAG 2.5.3 要求可访问名包含可见标签）。 */}
              {materialLabel !== '' &&
                (materialCode !== '' ? (
                  <Link
                    href={productsFilterPath({ material: materialCode })}
                    aria-label={`${t('products.material')}: ${materialLabel}`}
                    className={`relative z-10 max-w-[45%] shrink-0 truncate text-xs text-[var(--slate)] underline underline-offset-4 transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2 ${stickyClear}`}
                  >
                    {materialLabel}
                  </Link>
                ) : (
                  <span className="max-w-[45%] shrink-0 truncate">{materialLabel}</span>
                ))}
              {/* 表面处理/颜色与 subtype 是次级规格：降到 11px + muted，让型号/材质先被看到。
                  斜杠墙先收成族名，再用 truncate 卡住剩余宽度，避免顶到「查看详情」。
                  不做筛选链接，避免卡片内出现第二个可聚焦的筛选目的地——
                  焦点流形状由 ProductCard.test.tsx 锁死为"材质链接 → 定制按钮 → 整卡链接"。 */}
              {finishLabel !== '' && (
                <span className="min-w-0 flex-1 truncate text-[11px] text-[var(--muted)]" title={finishFull !== finishLabel ? finishFull : undefined}>
                  {finishLabel}
                </span>
              )}
              {subtype !== '' && <span className="max-w-[30%] shrink-0 truncate text-[11px] text-[var(--muted)]">{subtype}</span>}
            </div>
            {/* 视觉上是「查看详情」，真实交互由覆盖整卡的 stretched link 提供（见下方）。
                始终渲染、不用 opacity-0 / group-hover：触屏没有悬停，关键操作不能藏起来。
                保持 aria-hidden：链接的可访问名来自其 aria-label，避免读屏重复念一遍。 */}
            <span
              aria-hidden="true"
              className="inline-flex min-h-11 shrink-0 items-center font-display text-xs font-semibold text-accent-deep"
            >
              {t('products.viewDetails')}
            </span>
          </div>
          {onCustomize && (
            <button
              type="button"
              onClick={() => onCustomize(product)}
              aria-label={`${t('products.customize')} — ${name}`}
              /* z-10 必须在 stretched link 之上：否则整卡链接会盖住"定制"按钮。
                 w-full：竖卡列宽窄，和「查看详情」并排会挤；独占一行且始终可见。
                 btn-secondary：列表一屏十二条，墨色实底会压过型号和品名。定制是次操作。 */
              className={`btn-secondary relative z-10 w-full ${stickyClear}`}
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
        className={`absolute inset-0 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/40 focus-visible:ring-offset-2 ${stickyClear}`}
      />
    </article>
  );
}
