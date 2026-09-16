'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import LanguageSwitcher from '../LanguageSwitcher';
import { Menu, XMark } from '@/components/icons';
import { useAuth } from '@/lib/auth';
import { hasDarkHero } from '@/lib/navTheme';

const Navbar: React.FC = () => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { t } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const { user, isAuthenticated, isAdmin, logout } = useAuth();

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname.startsWith(href);
  };

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 50);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  /* 透明态的前提是"背后有深色 hero"，否则白字落在浅底上不可见
     （实测 /privacy 与 /products/[id] 上只有 1.03:1）。
     所以实底是**默认**，透明是登记在 lib/navTheme.ts 里的那几个路由的特权——
     反过来写（默认透明、浅色页开例外）会让新页面"忘了登记"直接坏掉。 */
  const solid = scrolled || !hasDarkHero(pathname);

  const navLinks = [
    { name: t('nav.home'), href: '/' },
    { name: t('nav.about'), href: '/about' },
    { name: t('nav.products'), href: '/products' },
    { name: t('nav.cases'), href: '/cases' },
    { name: t('nav.news'), href: '/news' },
    { name: t('nav.contact'), href: '/contact' },
    { name: t('nav.download'), href: '/download' },
  ];

  const handleLogout = () => {
    logout();
    router.push('/');
    setIsMenuOpen(false);
  };

  return (
    <nav aria-label="Main navigation" className={`fixed top-0 start-0 end-0 z-50 transition-all duration-500 ${
      solid
        ? 'bg-primary/95 backdrop-blur-md shadow-lg py-3' 
        : 'bg-transparent py-5'
    }`}>
      <div className="max-w-7xl mx-auto px-6 lg:px-8">
        <div className="flex justify-between items-center h-14">
          <Link href="/" className="text-xl font-bold tracking-widest transition-colors duration-300 text-white">
            KLEARVOY
          </Link>

          <div className="hidden md:flex items-center space-x-8">
            {navLinks.map((link) => (
              <Link
                key={link.name}
                href={link.href}
                aria-current={isActive(link.href) ? 'page' : undefined}
                className={`text-sm font-medium tracking-wider transition-all duration-300 relative group cursor-pointer ${
                  isActive(link.href)
                    ? 'text-white'
                    : solid
                      ? 'text-zinc-300 hover:text-white'
                      : 'text-white/90 hover:text-white'
                }`}
              >
                {link.name}
                <span aria-hidden="true" className={`absolute -bottom-1 start-0 h-0.5 transition-all duration-300 bg-accent ${
                  isActive(link.href) ? 'w-full' : 'w-0 group-hover:w-full'
                }`}></span>
              </Link>
            ))}
          </div>

          <div className="hidden md:flex items-center gap-6">
            <LanguageSwitcher />

            {isAuthenticated && (
              <div className="flex items-center gap-4">
                <span className={`text-sm ${solid ? 'text-zinc-400' : 'text-white/80'}`}>
                  {t('nav.welcome', { name: user?.name })}
                </span>
                {isAdmin && (
                  /* 黄铜底上的文字必须是深色：白字落在 --accent (#C4A484) 上只有 2.34:1，
                     远低于 WCAG AA 的 4.5:1（用 WCAG 公式实测，不是估的）；换成 zinc-900
                     后是 7.58:1，hover 到 --accent-hover (#A8895F) 时仍有 5.41:1。
                     这也正是把高饱和的 --accent-dark 收敛成同色相加深档的原因之一。 */
                  <Link
                    href="/admin"
                    className="bg-accent text-zinc-900 px-4 py-2 text-sm font-semibold tracking-wide hover:bg-accent-hover transition-all duration-300 cursor-pointer rounded-full hover:shadow-lg hover:shadow-accent/25"
                  >
                    {t('nav.admin')}
                  </Link>
                )}
                <button
                  onClick={handleLogout}
                  className="text-sm font-medium text-accent hover:text-white transition-smooth cursor-pointer"
                >
                  {t('nav.logout')}
                </button>
              </div>
            )}
          </div>

          {/* 汉堡按钮此前是 `focus:outline-none` 且**没有任何替代**——键盘用户 Tab 到这里
              看不到焦点在哪（WCAG 2.4.7）。这里补 `focus-visible:ring-2`：鼠标点击不显示、
              键盘导航显示。同时把命中区从 40px（p-2 + 24px 图标）提到 44px（WCAG 2.5.5），
              与 `.btn-*` 三档口径一致。 */}
          <button
            onClick={() => setIsMenuOpen(!isMenuOpen)}
            className="md:hidden text-white cursor-pointer p-2.5 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            aria-label="Toggle menu"
            aria-expanded={isMenuOpen}
            aria-controls="mobile-menu"
          >
            {isMenuOpen ? <XMark size={24} /> : <Menu size={24} />}
          </button>
        </div>
      </div>

      {isMenuOpen && (
        <div id="mobile-menu" className="md:hidden bg-primary/98 backdrop-blur-lg border-t border-white/10">
          <div className="px-4 py-6">
            {/* 导航项本就是一组链接，用 ul/li 让读屏能播报"列表，共 N 项"——
                此前是一串裸 div，语义上只是"一堆链接"，项数无从得知。 */}
            <ul className="space-y-1">
              {navLinks.map((link) => (
                <li key={link.name}>
                  <Link
                    href={link.href}
                    className={`block text-base font-medium transition-smooth cursor-pointer py-3 px-4 rounded-2xl ${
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
            <div className="flex flex-col gap-4 mt-6 pt-4 border-t border-white/10">
              <div className="flex items-center gap-4">
                <LanguageSwitcher />
              </div>

              {isAuthenticated && (
                <div className="space-y-3">
                  <p className="text-sm text-zinc-400 px-4">
                    {t('nav.welcome', { name: user?.name })}
                  </p>
                  {isAdmin && (
                    /* 同桌面端：黄铜底配深色字（白字 2.34:1 → zinc-900 7.58:1） */
                    <Link
                      href="/admin"
                      className="w-full text-center bg-accent text-zinc-900 px-6 py-3 text-sm font-semibold transition-smooth cursor-pointer rounded-full hover:bg-accent-hover"
                      onClick={() => setIsMenuOpen(false)}
                    >
                      {t('nav.admin')}
                    </Link>
                  )}
                  <button
                    onClick={handleLogout}
                    className="w-full text-center bg-white/10 text-white px-6 py-3 text-sm font-medium transition-smooth cursor-pointer rounded-full hover:bg-white/20"
                  >
                    {t('nav.logout')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </nav>
  );
};

export default Navbar;
