'use client';

import React from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { fetchSeriesGroups, seriesDisplayName, seriesKeyFromGroup, type SeriesGroup } from '@/lib/catalog';
import { Envelope, LinkedinLogo, Phone, WhatsappLogo } from '@/components/icons';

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
                <Envelope size={20} />
              </a>
              <a href="https://wa.me/8619878599413" target="_blank" rel="noopener noreferrer" aria-label="WhatsApp" className="w-10 h-10 bg-zinc-800 rounded-full flex items-center justify-center hover:bg-accent hover:text-zinc-900 transition-colors duration-300 cursor-pointer">
                <WhatsappLogo size={20} />
              </a>
              <a href="https://www.linkedin.com/company/klearvoy" target="_blank" rel="noopener noreferrer" aria-label="LinkedIn" className="w-10 h-10 bg-zinc-800 rounded-full flex items-center justify-center hover:bg-accent hover:text-zinc-900 transition-colors duration-300 cursor-pointer">
                <LinkedinLogo size={20} />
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
                <Phone size={20} className="text-accent flex-shrink-0" />
                <span className="text-white">+86 198 7859 9413</span>
              </li>
              <li className="flex items-center gap-3">
                <Envelope size={20} className="text-accent flex-shrink-0" />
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
