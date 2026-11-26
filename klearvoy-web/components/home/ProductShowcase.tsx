'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useTranslation } from 'react-i18next';
import { motion, useReducedMotion } from 'framer-motion';
import { seriesDisplayName, type HomeShowcaseGroup } from '../../lib/catalog';
import { unoptimizeImage } from '@/lib/image-optimization';

/**
 * 首页「精选产品」：非对称磁贴。
 *
 * 款数最多的一组做主磁贴（导入数据里是拉手，约百余款；以传入的 count 为准，不写死类目）。
 * 并列时留在原顺序更靠前的那组（类目 sortOrder）。没有实数时，静态回退把「拉手」放主位。
 * 其余磁贴保持原顺序，补到恒为 6 张。
 *
 * 数据由服务端 `fetchHomeTiles()` 算好再传进来。分组选择见 `homeShowcaseGroups`。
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

const HANDLE_FALLBACK_ID = 'handle';

interface Tile {
  id: string;
  image: string;
  href: string;
  title: string;
  meta: string;
  unoptimized: boolean;
}

/**
 * 主磁贴下标：count 严格更大才替换，所以并列时保留更靠前的一组。
 * 全是 0（或空）返回 -1，调用方改走静态主位。
 */
export function showcaseLeadIndex(counts: readonly number[]): number {
  let lead = -1;
  let best = 0;
  for (let i = 0; i < counts.length; i += 1) {
    const count = counts[i] ?? 0;
    if (count > best) {
      best = count;
      lead = i;
    }
  }
  return lead;
}

export default function ProductShowcase({ groups = [] }: { groups?: HomeShowcaseGroup[] }) {
  const { t, i18n } = useTranslation();
  const reduceMotion = useReducedMotion();
  const lang = i18n.language;

  const lead = showcaseLeadIndex(groups.map((group) => group.count));
  const ordered =
    lead < 0 ? groups : [groups[lead]!, ...groups.filter((_, index) => index !== lead)];

  const seriesTiles: Tile[] = ordered.slice(0, TILE_COUNT).map((group) => ({
    id: group.key,
    image: group.image || '/assets/images/products/wardrobe-handle-butterfly.png',
    href: group.href,
    title: seriesDisplayName(group, lang) || group.key,
    meta: t('home.seriesCount', { total: group.count }),
    unoptimized: unoptimizeImage(group.image),
  }));

  const fillerTiles: Tile[] = STATIC_TILES.slice(0, Math.max(0, TILE_COUNT - seriesTiles.length)).map((tile) => ({
    id: tile.id,
    image: tile.image,
    href: '/products',
    title: t(`productCategories.${tile.id}.title`),
    meta: t(`productCategories.${tile.id}.subtitle`),
    unoptimized: unoptimizeImage(tile.image),
  }));

  const tiles = [...seriesTiles, ...fillerTiles];
  const arranged = (() => {
    if (seriesTiles.length > 0) return tiles;
    const handleAt = tiles.findIndex((tile) => tile.id === HANDLE_FALLBACK_ID);
    if (handleAt <= 0) return tiles;
    const handle = tiles[handleAt]!;
    return [handle, ...tiles.filter((_, index) => index !== handleAt)];
  })();

  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {arranged.map((tile, i) => {
        const isLead = i === 0;
        const cta = tile.href.startsWith('/series/')
          ? t('home.browseSeries')
          : tile.href.includes('category=')
            ? t('home.browseCategory')
            : t('home.browseProducts');
        return (
          <motion.div
            key={`${tile.id}-${i}`}
            data-reveal
            className={isLead ? 'h-full sm:col-span-2 lg:col-span-2 lg:row-span-2' : 'h-full'}
            initial={reduceMotion ? false : { opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-40px' }}
            transition={reduceMotion ? { duration: 0 } : { delay: i * 0.06, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}>
            <Link
              href={tile.href}
              className={
                isLead
                  ? 'showcase-lead group relative flex h-full min-h-96 min-w-0 flex-col overflow-hidden rounded-2xl border border-[var(--border-soft)] bg-[var(--surface)] transition-[border-color,box-shadow,transform] duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/40 focus-visible:ring-offset-2'
                  : 'group flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-[var(--border-soft)] bg-white transition-[border-color,box-shadow] duration-300 hover:border-accent hover:shadow-[var(--shadow-md)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/40 focus-visible:ring-offset-2'
              }>
              {isLead ? (
                <>
                  {/* 主图按原比例放进镜框。线条图用 object-cover 会被裁成糊墙纸；hover 也不再放大。 */}
                  <div className="relative min-h-72 w-full flex-1">
                    <Image
                      src={tile.image}
                      alt={tile.title}
                      fill
                      className="object-contain p-8"
                      sizes="(min-width: 1024px) 66vw, 100vw"
                      quality={85}
                      loading="lazy"
                      unoptimized={tile.unoptimized}
                    />
                  </div>
                  <div className="bg-ink px-6 pb-6 pt-6">
                    <h3 className="line-clamp-2 text-h4 font-semibold text-white">{tile.title}</h3>
                    <p className="mt-2 line-clamp-2 text-body-sm text-zinc-300">{tile.meta}</p>
                    <span className="inline-flex min-h-11 items-center pt-3 font-display text-xs font-semibold text-accent-soft">
                      {cta}
                    </span>
                  </div>
                </>
              ) : (
                <>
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
                      {cta}
                    </span>
                  </div>
                </>
              )}
            </Link>
          </motion.div>
        );
      })}
    </div>
  );
}
