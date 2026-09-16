'use client';

import React from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { fetchSeriesGroups, seriesDisplayName, seriesKeyFromGroup, type SeriesGroup } from '@/lib/catalog';

const Footer: React.FC = () => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [series, setSeries] = React.useState<SeriesGroup[]>([]);

  /**
   * 产品列显示**真实系列**。
   *
   * 此前这里写死了 6 个营销分类（`/products?category=wardrobe|board|…`），而 `?category=`
   * 的真实语义是**材质代码**（ProductsClient 拿它与 `product.material` 比对）——
   * 参数被静默忽略，点进去看到的是未筛选的完整列表，6 个链接全部形同虚设。
   *
   * 现在用系列磁贴同一份数据（`fetchSeriesGroups()`，与首页共用同一次请求、模块级 memo）：
   * 链接键优先 slug（各语言同一个 URL），名称按当前语言取。
   * 下拉不到数据时回退成一条"全部产品"，不再显示假筛选链接。
   */
  React.useEffect(() => {
    let cancelled = false;
    fetchSeriesGroups().then((groups) => {
      if (!cancelled) setSeries(groups);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const quickLinks = [
    { name: t('nav.about'), href: '/about' },
    { name: t('nav.products'), href: '/products' },
    { name: t('nav.cases'), href: '/cases' },
    { name: t('nav.news'), href: '/news' },
    { name: t('nav.contact'), href: '/contact' },
    { name: t('nav.download'), href: '/download' },
  ];

  const productLinks =
    series.length > 0
      ? series.slice(0, 6).map((group) => ({
          name: seriesDisplayName(group, lang),
          href: `/products?series=${encodeURIComponent(seriesKeyFromGroup(group))}`,
        }))
      : [{ name: t('nav.products'), href: '/products' }];

  return (
    <footer className="bg-zinc-900 text-white">
      <div className="max-w-7xl mx-auto px-6 lg:px-8">
        <div className="py-16 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-12">
          <div className="lg:col-span-1">
            <Link href="/" className="text-2xl font-bold tracking-widest mb-6 inline-block">
              KLEARVOY
            </Link>
            <p className="text-zinc-400 leading-relaxed mb-6">
              {t('footer.description')}
            </p>
            {/* hover 到黄铜时必须同时把图标转成深色：页脚是 text-white，图标用 currentColor，
                白图标落在 --accent (#C4A484) 上只有 2.34:1，低于非文本对比度要求的 3:1。
                加 hover:text-zinc-900 后是 7.58:1。 */}
            <div className="flex space-x-4">
              <a href="mailto:info@klearvoy.com" aria-label="Email" className="w-10 h-10 bg-zinc-800 rounded-full flex items-center justify-center hover:bg-accent hover:text-zinc-900 transition-colors duration-300 cursor-pointer">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/></svg>
              </a>
              <a href="https://wa.me/8619878599413" target="_blank" rel="noopener noreferrer" aria-label="WhatsApp" className="w-10 h-10 bg-zinc-800 rounded-full flex items-center justify-center hover:bg-accent hover:text-zinc-900 transition-colors duration-300 cursor-pointer">
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
              </a>
              <a href="https://www.linkedin.com/company/klearvoy" target="_blank" rel="noopener noreferrer" aria-label="LinkedIn" className="w-10 h-10 bg-zinc-800 rounded-full flex items-center justify-center hover:bg-accent hover:text-zinc-900 transition-colors duration-300 cursor-pointer">
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/>
                </svg>
              </a>
            </div>
          </div>

          <div>
            <h2 className="text-sm font-semibold tracking-wider mb-6 text-zinc-400 uppercase">{t('footer.quickLinks')}</h2>
            <ul className="space-y-3">
              {quickLinks.map((link) => (
                <li key={link.name}>
                  <Link 
                    href={link.href} 
                    className="text-zinc-400 hover:text-accent transition-colors duration-300 cursor-pointer text-sm"
                  >
                    {link.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="text-sm font-semibold tracking-wider mb-6 text-zinc-400 uppercase">{t('nav.products')}</h2>
            <ul className="space-y-3">
              {productLinks.map((link) => (
                <li key={link.name}>
                  <Link 
                    href={link.href} 
                    className="text-zinc-400 hover:text-accent transition-colors duration-300 cursor-pointer text-sm"
                  >
                    {link.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="text-sm font-semibold tracking-wider mb-6 text-zinc-400 uppercase">{t('footer.contactInfo').toUpperCase()}</h2>
            <ul className="space-y-4 text-sm text-zinc-400">
              <li className="flex items-start gap-3">
                <svg className="w-5 h-5 text-accent mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
                <span>Block B, No.168, Yihe Industrial Zone, Lishui Town, Nanhai District, Foshan</span>
              </li>
              <li className="flex items-center gap-3">
                <svg className="w-5 h-5 text-accent flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                </svg>
                <span className="text-white">+86 198 7859 9413</span>
              </li>
              <li className="flex items-center gap-3">
                <svg className="w-5 h-5 text-accent flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
                <span>info@klearvoy.com</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="border-t border-zinc-800 py-8 flex flex-col md:flex-row justify-between items-center gap-4">
          <p className="text-sm text-zinc-500">{t('footer.copyright')}</p>
          <div className="flex items-center gap-6">
            <Link href="/download" className="text-sm text-zinc-400 hover:text-accent transition-colors duration-300 cursor-pointer">
              {t('footer.downloads')}
            </Link>
            <Link href="/contact" className="text-sm text-zinc-400 hover:text-accent transition-colors duration-300 cursor-pointer">
              {t('footer.contact')}
            </Link>
            {/* OP-39：privacyPolicy 此前是无链接的死 <span>——隐私政策页 /privacy 现已存在 */}
            <Link href="/privacy" className="text-sm text-zinc-400 hover:text-accent transition-colors duration-300 cursor-pointer">
              {t('footer.privacyPolicy')}
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
