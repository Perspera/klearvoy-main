'use client';

import React, { useState, useEffect, useRef, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import LanguageSwitcher from '../LanguageSwitcher';
import { Menu, XMark } from '@/components/icons';
import { useAuth } from '@/lib/auth';
import { hasDarkHero } from '@/lib/navTheme';
import { useFocusTrap } from '@/lib/useFocusTrap';

interface NavItem {
  name: string;
  href: string;
  /** 栏目还没有公开内容：不进主行，收进「更多」。 */
  quiet?: boolean;
  /** 未登录时由「获取报价」承担，不再占一个同等权重的文字链。 */
  authOnly?: boolean;
}

interface NavbarProps {
  /**
   * 公开列表有没有条目。根布局探测失败时传 true，避免接口抖动把栏目藏掉。
   * 缺省 true：单测与未接线的调用点保持原来的七个链接都在。
   */
  casesPublished?: boolean;
  newsPublished?: boolean;
}

function subscribeNavScroll(onStoreChange: () => void) {
  window.addEventListener('scroll', onStoreChange, { passive: true });
  return () => window.removeEventListener('scroll', onStoreChange);
}

/** 越过 hero 一小段就实底。不要等 CSS 把背景从透明淡 500ms——那一段白字会落在浅色区块上。 */
function navIsScrolled() {
  return window.scrollY > 50;
}

const Navbar: React.FC<NavbarProps> = ({ casesPublished = true, newsPublished = true }) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [quietOpen, setQuietOpen] = useState(false);
  const scrolled = useSyncExternalStore(subscribeNavScroll, navIsScrolled, () => false);
  const mobileRef = useRef<HTMLDivElement>(null);
  const quietRef = useRef<HTMLDivElement>(null);
  const { t } = useTranslation();
  // 菜单画在 fixed 导航里、盖住页面。陷阱必须包住汉堡按钮，否则键盘关不掉菜单。
  useFocusTrap(mobileRef, isMenuOpen);
  const router = useRouter();
  const pathname = usePathname();
  const { user, isAuthenticated, isAdmin, logout } = useAuth();

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname.startsWith(href);
  };

  useEffect(() => {
    if (!isMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      // 语言切换的下拉自己处理 Escape（并 preventDefault）。这里再关会把两层一起关掉。
      if (event.key === 'Escape' && !event.defaultPrevented) setIsMenuOpen(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isMenuOpen]);

  useEffect(() => {
    if (!quietOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) setQuietOpen(false);
    };
    const handlePointer = (event: PointerEvent) => {
      if (quietRef.current && !quietRef.current.contains(event.target as Node)) setQuietOpen(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointer);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointer);
    };
  }, [quietOpen]);

  /* 透明态的前提是"背后有深色 hero"，否则白字落在浅底上不可见
     （实测 /privacy 与 /products/[id] 上只有 1.03:1）。
     所以实底是**默认**，透明是登记在 lib/navTheme.ts 里的那几个路由的特权——
     反过来写（默认透明、浅色页开例外）会让新页面"忘了登记"直接坏掉。 */
  const solid = scrolled || !hasDarkHero(pathname);

  const allLinks: NavItem[] = [
    { name: t('nav.home'), href: '/' },
    { name: t('nav.about'), href: '/about' },
    { name: t('nav.products'), href: '/products' },
    { name: t('nav.cases'), href: '/cases', quiet: !casesPublished },
    { name: t('nav.news'), href: '/news', quiet: !newsPublished },
    { name: t('nav.contact'), href: '/contact', authOnly: true },
    { name: t('nav.download'), href: '/download' },
  ];
  const primaryLinks = allLinks.filter((link) => !link.quiet && (!link.authOnly || isAuthenticated));
  const quietLinks = allLinks.filter((link) => link.quiet);
  const quietActive = quietLinks.some((link) => isActive(link.href));

  const handleLogout = () => {
    logout();
    router.push('/');
    setIsMenuOpen(false);
  };

  const linkClass = (href: string) =>
    `group relative cursor-pointer rounded-2xl font-display text-[13px] font-medium tracking-wider transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${
      isActive(href)
        ? 'text-white'
        : solid
          ? 'text-zinc-300 hover:text-white'
          : 'text-white/80 hover:text-white'
    }`;

  return (
    <nav aria-label={t('a11y.mainNav')} className={`font-display fixed top-0 start-0 end-0 z-50 transition-[padding,box-shadow] duration-200 ${
      solid
        ? 'bg-ink py-3 shadow-[var(--shadow-sm)]'
        : 'bg-transparent py-5'
    }`}>
      <div className="max-w-7xl mx-auto px-6 lg:px-8">
        <div className="flex justify-between items-center h-14">
          <Link href="/" className="rounded-2xl text-lg font-bold uppercase tracking-[0.08em] text-white transition-colors duration-300 hover:text-accent-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
            KLEARVOY
          </Link>

          <div className="hidden lg:flex items-center gap-6">
            {primaryLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                aria-current={isActive(link.href) ? 'page' : undefined}
                className={linkClass(link.href)}
              >
                {link.name}
                <span aria-hidden="true" className={`absolute -bottom-1 start-0 h-0.5 bg-accent transition-all duration-300 ${
                  isActive(link.href) ? 'w-full' : 'w-0 group-hover:w-full'
                }`}></span>
              </Link>
            ))}
            {quietLinks.length > 0 && (
              <div className="relative" ref={quietRef}>
                <button
                  type="button"
                  aria-expanded={quietOpen}
                  aria-controls="nav-quiet-menu"
                  onClick={() => setQuietOpen((open) => !open)}
                  className={`cursor-pointer rounded-2xl font-display text-[13px] font-medium tracking-wider focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${
                    quietActive || quietOpen ? 'text-white' : 'text-white/60 hover:text-white'
                  }`}
                >
                  {t('nav.more')}
                </button>
                {quietOpen && (
                  <div id="nav-quiet-menu" className="absolute end-0 top-full z-10 mt-3 min-w-40 rounded-2xl border border-white/10 bg-ink p-2 shadow-[var(--shadow-md)]">
                    {quietLinks.map((link) => (
                      <Link
                        key={link.href}
                        href={link.href}
                        aria-current={isActive(link.href) ? 'page' : undefined}
                        onClick={() => setQuietOpen(false)}
                        className={`block rounded-2xl px-3 py-2 text-sm ${
                          isActive(link.href) ? 'bg-white/10 text-white' : 'text-zinc-300 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        {link.name}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="hidden lg:flex items-center gap-4">
            {!isAuthenticated && (
              <Link
                href="/contact"
                aria-current={isActive('/contact') ? 'page' : undefined}
                className="btn-on-ink rounded-full px-4"
              >
                {t('nav.getQuote')}
              </Link>
            )}
            <LanguageSwitcher />

            {isAuthenticated && (
              <div className="flex items-center gap-4">
                <span className={`text-sm ${solid ? 'text-zinc-400' : 'text-white/80'}`}>
                  {t('nav.welcome', { name: user?.name })}
                </span>
                {isAdmin && (
                  /* 导航底已经是 Ink。再叠 bg-ink 会和底色融在一起。深底上的操作用白底墨字。 */
                  <Link
                    href="/admin"
                    className="btn-on-ink rounded-full px-4"
                  >
                    {t('nav.admin')}
                  </Link>
                )}
                <button
                  onClick={handleLogout}
                  className="text-sm font-medium text-white/80 hover:text-white transition-colors cursor-pointer"
                >
                  {t('nav.logout')}
                </button>
              </div>
            )}
          </div>

        </div>
      </div>

      {/* 按钮与菜单同在一个容器里：useFocusTrap 只循环容器内的可聚焦元素。
          按钮用绝对定位贴在原来的行尾（实底 py-3 时 top-4，透明 py-5 时 top-6），
          不把桌面链接卷进陷阱。Escape 关掉菜单后，陷阱会把焦点还给打开它的按钮。 */}
      <div
        ref={mobileRef}
        className="lg:hidden"
        role={isMenuOpen ? 'dialog' : undefined}
        aria-modal={isMenuOpen ? true : undefined}
        aria-label={isMenuOpen ? t('nav.toggleMenu') : undefined}
        tabIndex={isMenuOpen ? -1 : undefined}
      >
        {/* 键盘焦点环：鼠标点击不显示，Tab 到这里显示。命中区 48px（p-3 + 24px 图标）。 */}
        <button
          onClick={() => setIsMenuOpen(!isMenuOpen)}
          className={`absolute end-6 z-10 text-white cursor-pointer p-3 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${
            solid ? 'top-4' : 'top-6'
          }`}
          aria-label={t('nav.toggleMenu')}
          aria-expanded={isMenuOpen}
          aria-controls="mobile-menu"
        >
          {isMenuOpen ? <XMark size={24} /> : <Menu size={24} />}
        </button>

        {isMenuOpen && (
          <div id="mobile-menu" className="lg:hidden border-t border-white/10 bg-ink">
            <div className="px-4 py-6">
              {/* 导航项本就是一组链接，用 ul/li 让读屏能播报"列表，共 N 项"——
                  此前是一串裸 div，语义上只是"一堆链接"，项数无从得知。 */}
              <ul className="space-y-1">
                {primaryLinks.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className={`block text-base font-medium transition-colors cursor-pointer py-3 px-4 rounded-2xl ${
                        isActive(link.href)
                          ? 'text-white bg-white/10 border-s-2 border-accent'
                          : 'text-zinc-300 hover:text-white hover:bg-white/10'
                      }`}
                      onClick={() => setIsMenuOpen(false)}
                    >
                      {link.name}
                    </Link>
                  </li>
                ))}
              </ul>
              {quietLinks.length > 0 && (
                <div className="mt-4 border-t border-white/10 pt-4">
                  <p className="px-4 pb-2 font-display text-caption uppercase tracking-[0.08em] text-white/60">{t('nav.more')}</p>
                  <ul className="space-y-1">
                    {quietLinks.map((link) => (
                      <li key={link.href}>
                        <Link
                          href={link.href}
                          className="block cursor-pointer rounded-2xl px-4 py-2 text-sm text-zinc-300 hover:bg-white/10 hover:text-white"
                          onClick={() => setIsMenuOpen(false)}
                        >
                          {link.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="flex flex-col gap-4 mt-6 pt-4 border-t border-white/10">
                {!isAuthenticated && (
                  <Link
                    href="/contact"
                    className="btn-on-ink w-full rounded-full"
                    onClick={() => setIsMenuOpen(false)}
                  >
                    {t('nav.getQuote')}
                  </Link>
                )}
              <div className="flex items-center gap-4">
                {/* 触发器在移动菜单左下角，下拉必须向上+起始对齐（top-start），
                    否则 176px 面板向左溢出、10 项列表超出视口底边，用户点不到。 */}
                <LanguageSwitcher placement="top-start" />
              </div>

                {isAuthenticated && (
                  <div className="space-y-3">
                    <p className="text-sm text-zinc-400 px-4">
                      {t('nav.welcome', { name: user?.name })}
                    </p>
                    {isAdmin && (
                      <Link
                        href="/admin"
                        className="btn-on-ink w-full rounded-full"
                        onClick={() => setIsMenuOpen(false)}
                      >
                        {t('nav.admin')}
                      </Link>
                    )}
                    <button
                      onClick={handleLogout}
                      className="w-full text-center bg-white/10 text-white px-6 py-3 text-sm font-medium transition-colors cursor-pointer rounded-full hover:bg-white/20"
                    >
                      {t('nav.logout')}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </nav>
  );
};

export default Navbar;
