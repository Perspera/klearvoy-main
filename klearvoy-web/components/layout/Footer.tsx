'use client';

import React from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { fetchSeries, seriesDisplayName, seriesKeyFromGroup, type SeriesItem } from '@/lib/catalog';
import { Envelope, LinkedinLogo, MapPin, Phone, WhatsappLogo } from '@/components/icons';

/**
 * 页脚产品列。
 *
 * 有系列时列系列名（最多 6 条）。没有系列时列类目，并且丢掉和「快速链接」同名的
 * 「产品中心」——那一条已经在旁边。
 */
export function productColumnLinks(
  seriesLinks: { name: string; href: string }[],
  categoryLinks: { name: string; href: string }[],
  productsLabel: string,
): { name: string; href: string }[] {
  const named = seriesLinks.filter(
    (link) => link.name !== '' && link.href !== '' && link.name !== productsLabel,
  );
  if (named.length > 0) return named.slice(0, 6);
  return categoryLinks.filter((link) => link.name !== '' && link.name !== productsLabel);
}

interface FooterProps {
  /** 公开列表为空时，案例 / 新闻不再和产品、联系同一字号。缺省 true。 */
  casesPublished?: boolean;
  newsPublished?: boolean;
}

const Footer: React.FC<FooterProps> = ({ casesPublished = true, newsPublished = true }) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [series, setSeries] = React.useState<SeriesItem[]>([]);

  /**
   * 产品列只展示系列字典的名称和链接（`GET /api/series`）。
   *
   * 不在这里拉产品列表：页脚不需要封面和产品数，全量 `/api/products` 只为了知道
   * "这个系列有没有产品"太重。2026 导入的产品 `series_id` 又多数为空，按产品数过滤
   * 会把字典里的系列全部藏掉。链接键优先 slug，名称按当前语言取。
   * 下拉不到数据时回退成拉手、铰链、滑轨。快速链接里已经有「产品中心」。
   */
  React.useEffect(() => {
    let cancelled = false;
    fetchSeries().then((items) => {
      if (!cancelled) setSeries(items);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const quickLinks = [
    { name: t('nav.about'), href: '/about', quiet: false },
    { name: t('nav.products'), href: '/products', quiet: false },
    { name: t('nav.cases'), href: '/cases', quiet: !casesPublished },
    { name: t('nav.news'), href: '/news', quiet: !newsPublished },
    { name: t('nav.contact'), href: '/contact', quiet: false },
    { name: t('nav.download'), href: '/download', quiet: false },
  ];
  const prominentLinks = quickLinks.filter((link) => !link.quiet);
  const quietLinks = quickLinks.filter((link) => link.quiet);

  const productsLabel = t('nav.products');
  const seriesLinks = series.flatMap((item) => {
    const key = seriesKeyFromGroup(item);
    const name = seriesDisplayName(item, lang);
    if (key === '' || name === '' || name === productsLabel) return [];
    return [{ name, href: `/series/${encodeURIComponent(key)}` }];
  });
  // 系列字典空着时用类目入口。不要再放一条「产品中心」：快速链接里已经有了。
  const productLinks = productColumnLinks(
    seriesLinks,
    [
      { name: t('productCategories.handle.title'), href: '/products?category=HANDLE' },
      { name: t('productCategories.hinge.title'), href: '/products?category=HINGE' },
      { name: t('productCategories.slide.title'), href: '/products?category=SLIDE' },
    ],
    productsLabel,
  );

  return (
    <footer className="bg-ink text-white">
      <div className="mx-auto max-w-7xl px-6 lg:px-8">
        <div className="h-0.5 max-w-7xl bg-gradient-to-r from-accent to-transparent" />
        <div className="grid grid-cols-1 gap-12 py-block md:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-1">
            <Link href="/" className="mb-6 inline-block rounded-2xl text-lg font-bold uppercase tracking-[0.08em] transition-colors hover:text-accent-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
              KLEARVOY
            </Link>
            <p className="text-body-sm text-zinc-400 mb-6">
              {t('footer.description')}
            </p>
            {/* 青瓷填充上白字约 4.55:1；zinc-900 落在 #4F7F72 上只有 3.89:1。 */}
            <div className="flex gap-4">
              <a href="mailto:info@klearvoy.com" aria-label="Email" className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-zinc-800 text-white transition-colors duration-300 hover:bg-accent hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
                <Envelope size={20} />
              </a>
              <a href="https://wa.me/8619878599413" target="_blank" rel="noopener noreferrer" aria-label="WhatsApp" className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-zinc-800 text-white transition-colors duration-300 hover:bg-accent hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
                <WhatsappLogo size={20} />
              </a>
              <a href="https://www.linkedin.com/company/klearvoy" target="_blank" rel="noopener noreferrer" aria-label="LinkedIn" className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-zinc-800 text-white transition-colors duration-300 hover:bg-accent hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
                <LinkedinLogo size={20} />
              </a>
            </div>
          </div>

          <div>
            <h2 className="mb-6 font-display text-caption font-semibold uppercase tracking-[0.1em] text-white">{t('footer.quickLinks')}</h2>
            <ul className="space-y-3">
              {prominentLinks.map((link) => (
                <li key={link.name}>
                  <Link
                    href={link.href}
                    className="cursor-pointer text-body-sm text-zinc-400 underline-offset-4 transition-colors duration-300 hover:text-accent-soft hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                  >
                    {link.name}
                  </Link>
                </li>
              ))}
            </ul>
            {quietLinks.length > 0 && (
              <ul className="mt-6 space-y-2">
                {quietLinks.map((link) => (
                  <li key={link.name}>
                    <Link
                      href={link.href}
                      className="cursor-pointer text-caption text-zinc-400 underline-offset-4 transition-colors duration-300 hover:text-accent-soft hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                    >
                      {link.name}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h2 className="mb-6 font-display text-caption font-semibold uppercase tracking-[0.1em] text-white">{t('nav.products')}</h2>
            <ul className="space-y-3">
              {productLinks.map((link) => (
                <li key={link.name}>
                  <Link
                    href={link.href}
                    className="cursor-pointer text-body-sm text-zinc-400 underline-offset-4 transition-colors duration-300 hover:text-accent-soft hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                  >
                    {link.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="mb-6 font-display text-caption font-semibold uppercase tracking-[0.1em] text-white">{t('footer.contactInfo').toUpperCase()}</h2>
            <ul className="space-y-4 text-body-sm text-zinc-400">
              <li className="flex items-start gap-3">
                <MapPin size={20} className="text-accent-soft mt-0.5 flex-shrink-0" />
                <span>
                  {t('contact.address')
                    .split(/<br\s*\/?>/i)
                    .map((line) => line.trim())
                    .filter((line) => line !== '')
                    .map((line) => (
                      <span key={line} className="block">
                        {line}
                      </span>
                    ))}
                </span>
              </li>
              <li className="flex items-center gap-3">
                <Phone size={20} className="text-accent-soft flex-shrink-0" />
                <span className="text-white">+86 198 7859 9413</span>
              </li>
              <li className="flex items-center gap-3">
                <Envelope size={20} className="text-accent-soft flex-shrink-0" />
                <span>info@klearvoy.com</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="flex flex-col items-center justify-between gap-4 border-t border-white/10 py-8 md:flex-row">
          <p className="text-caption text-zinc-500">{t('footer.copyright')}</p>
          <div className="flex items-center gap-6 md:pe-16">
            <Link href="/download" className="cursor-pointer text-caption text-zinc-400 underline-offset-4 transition-colors duration-300 hover:text-accent-soft hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
              {t('footer.downloads')}
            </Link>
            <Link href="/contact" className="cursor-pointer text-caption text-zinc-400 underline-offset-4 transition-colors duration-300 hover:text-accent-soft hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
              {t('footer.contact')}
            </Link>
            {/* OP-39：privacyPolicy 此前是无链接的死 <span>——隐私政策页 /privacy 现已存在 */}
            <Link href="/privacy" className="cursor-pointer text-caption text-zinc-400 underline-offset-4 transition-colors duration-300 hover:text-accent-soft hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
              {t('footer.privacyPolicy')}
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
