'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useTranslation } from 'react-i18next';
import { motion, useReducedMotion } from 'framer-motion';
import { seriesDisplayName, type HomeShowcaseGroup } from '../../lib/catalog';
import { unoptimizeImage } from '@/lib/image-optimization';
import { productCardGridClassName } from '@/components/products/product-card-grid';

/**
 * 首页「Featured Products」网格。
 *
 * 数据由服务端 `fetchHomeTiles()` 算好再传进来（首屏 HTML 里就是这些链接，不在
 * `useEffect` 里补）。分组选择见 `homeShowcaseGroups`：2026 导入后多数产品没有
 * `series_id`，按类目链到 `/products?category=<code>`；多数仍有结构系列时链到
 * `/series/<slug>`。
 *
 * 后端不可用或不足 6 张时，用静态营销分类补足；卡片数量**恒为 6**。
 * 静态回退只指向 /products，不带假的筛选参数。
 */

const TILE_COUNT = 6;

/** 静态回退分类：与 i18n 的 productCategories.* 一一对应。 */
const STATIC_TILES = [
  { id: 'wardrobe', image: '/assets/images/products/wardrobe-handle-butterfly.png' },
  { id: 'board', image: '/assets/images/products/premium-board-materials.png' },
  { id: 'engineering', image: '/assets/images/products/engineering-solution-scene.png' },
  { id: 'handle', image: '/assets/images/products/wardrobe-handle-butterfly.png' },
  { id: 'hinge', image: '/assets/images/products/soft-close-hinge.jpg' },
  { id: 'slide', image: '/assets/images/products/engineering-solution-scene.png' },
];

interface Tile {
  image: string;
  href: string;
  title: string;
  meta: string;
  unoptimized: boolean;
}

export default function ProductShowcase({ groups = [] }: { groups?: HomeShowcaseGroup[] }) {
  const { t, i18n } = useTranslation();
  const reduceMotion = useReducedMotion();
  const lang = i18n.language;

  const seriesTiles: Tile[] = groups.slice(0, TILE_COUNT).map((group) => ({
    image: group.image || '/assets/images/products/wardrobe-handle-butterfly.png',
    href: group.href,
    title: seriesDisplayName(group, lang) || group.key,
    meta: t('home.seriesCount', { total: group.count }),
    unoptimized: unoptimizeImage(group.image),
  }));

  const fillerTiles: Tile[] = STATIC_TILES.slice(0, Math.max(0, TILE_COUNT - seriesTiles.length)).map((tile) => ({
    image: tile.image,
    href: '/products',
    title: t(`productCategories.${tile.id}.title`),
    meta: t(`productCategories.${tile.id}.subtitle`),
    unoptimized: unoptimizeImage(tile.image),
  }));

  const tiles = [...seriesTiles, ...fillerTiles];

  return (
    <div className={productCardGridClassName}>
      {tiles.map((tile, i) => (
        <motion.div
          key={i}
          data-reveal
          className="h-full"
          initial={reduceMotion ? false : { opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-40px' }}
          transition={reduceMotion ? { duration: 0 } : { delay: i * 0.06, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}>
          <Link
            href={tile.href}
            className="group flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-[var(--border-soft)] bg-white transition-[border-color,box-shadow] duration-300 hover:border-[var(--border)] hover:shadow-[var(--shadow-md)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/40 focus-visible:ring-offset-2">
            <div className="relative aspect-[4/3] w-full shrink-0 overflow-hidden bg-[var(--surface)]">
              <Image
                src={tile.image}
                alt={tile.title}
                fill
                className="object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                quality={85}
                loading="lazy"
                unoptimized={tile.unoptimized}
              />
            </div>
            <div className="flex min-w-0 flex-1 flex-col px-4 pb-5 pt-4">
              <h3 className="mb-2 line-clamp-2 text-base font-semibold text-ink">{tile.title}</h3>
              <p className="line-clamp-2 text-[13px] leading-relaxed text-[var(--muted)]">{tile.meta}</p>
              <span className="mt-auto inline-flex min-h-11 items-center pt-3.5 font-display text-xs font-semibold text-accent-deep">
                {tile.href.startsWith('/series/')
                  ? t('home.browseSeries')
                  : tile.href.includes('category=')
                    ? t('home.browseCategory')
                    : t('home.browseProducts')}
              </span>
            </div>
          </Link>
        </motion.div>
      ))}
    </div>
  );
}
