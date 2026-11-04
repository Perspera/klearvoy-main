'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useTranslation } from 'react-i18next';
import { motion, useReducedMotion } from 'framer-motion';
import { seriesDisplayName, type HomeShowcaseGroup } from '../../lib/catalog';
import { unoptimizeImage } from '@/lib/image-optimization';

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
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {tiles.map((tile, i) => (
        <motion.div
          key={i}
          data-reveal
          initial={reduceMotion ? false : { opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-40px' }}
          transition={reduceMotion ? { duration: 0 } : { delay: i * 0.06, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}>
          <Link
            href={tile.href}
            className="group flex flex-col sm:flex-row gap-6 bg-white rounded-2xl border border-zinc-100 p-4 hover:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.08)] transition-all duration-300">
            <div className="sm:w-48 h-48 sm:h-auto shrink-0 rounded-2xl overflow-hidden bg-zinc-100">
              <Image
                src={tile.image}
                alt={tile.title}
                width={200}
                height={200}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                sizes="200px"
                quality={85}
                loading="lazy"
                unoptimized={tile.unoptimized}
              />
            </div>
            <div className="flex flex-col justify-center py-2">
              <h3 className="text-lg font-semibold text-zinc-900 mb-1">{tile.title}</h3>
              <p className="text-sm text-zinc-500 leading-relaxed line-clamp-2">{tile.meta}</p>
              <span className="inline-flex items-center text-sm font-medium text-zinc-900 mt-3 group-hover:underline">
                {t('products.viewDetails')} &rarr;
              </span>
            </div>
          </Link>
        </motion.div>
      ))}
    </div>
  );
}
