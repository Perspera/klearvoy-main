'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import LanguageSwitcher from '../LanguageSwitcher';
import { useAuth } from '@/lib/auth';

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
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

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
    <nav aria-label="Main navigation" className={`fixed top-0 left-0 right-0 z-50 transition-all duration-500 ${
      scrolled 
        ? 'bg-primary/95 backdrop-blur-md shadow-lg py-3' 
        : 'bg-transparent py-5'
    }`}>
      <div className="max-w-7xl mx-auto px-6 lg:px-8">
        <div className="flex justify-between items-center h-14">
          <Link href="/" className={`text-xl font-heading font-bold tracking-widest transition-colors duration-300 ${
            scrolled ? 'text-white' : 'text-white'
          }`}>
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
                    : scrolled
                      ? 'text-gray-300 hover:text-white'
                      : 'text-white/90 hover:text-white'
                }`}
              >
                {link.name}
                <span aria-hidden="true" className={`absolute -bottom-1 left-0 h-0.5 transition-all duration-300 bg-accent ${
                  isActive(link.href) ? 'w-full' : 'w-0 group-hover:w-full'
                }`}></span>
              </Link>
            ))}
          </div>

          <div className="hidden md:flex items-center gap-6">
            <LanguageSwitcher />

            {isAuthenticated ? (
              <div className="flex items-center gap-4">
                <span className={`text-sm ${scrolled ? 'text-gray-400' : 'text-white/80'}`}>
                  {t('nav.welcome', { name: user?.name })}
                </span>
                {isAdmin && (
                  <Link
                    href="/admin"
                    className="bg-accent text-white px-4 py-2 text-sm font-medium tracking-wide hover:bg-accent-dark transition-all duration-300 cursor-pointer rounded-full hover:shadow-lg hover:shadow-accent/25"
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
            ) : (
              <div className="flex items-center gap-3">
                <Link href="/login" className={`text-sm font-medium ${scrolled ? 'text-gray-400' : 'text-white/80'} hover:text-white transition-colors`}>
                  {t('nav.login')}
                </Link>
                <Link href="/register" className="bg-accent text-white px-4 py-2 text-sm font-medium rounded-full hover:bg-accent-dark transition-all">
                  {t('nav.register')}
                </Link>
              </div>
            )}
          </div>

          <button
            onClick={() => setIsMenuOpen(!isMenuOpen)}
            className="md:hidden text-white focus:outline-none cursor-pointer p-2"
            aria-label="Toggle menu"
          >
            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              {isMenuOpen ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              )}
            </svg>
          </button>
        </div>
      </div>

      {isMenuOpen && (
        <div className="md:hidden bg-primary/98 backdrop-blur-lg border-t border-white/10">
          <div className="px-4 py-6 space-y-1">
            {navLinks.map((link) => (
              <Link
                key={link.name}
                href={link.href}
                className={`block text-base font-medium transition-smooth cursor-pointer py-3 px-4 rounded-lg ${
                  isActive(link.href)
                    ? 'text-white bg-white/10 border-l-2 border-accent'
                    : 'text-gray-300 hover:text-white hover:bg-white/10'
                }`}
                onClick={() => setIsMenuOpen(false)}
              >
                {link.name}
              </Link>
            ))}
            <div className="flex flex-col gap-4 mt-6 pt-4 border-t border-white/10">
              <div className="flex items-center gap-4">
                <LanguageSwitcher />
              </div>

              {isAuthenticated ? (
                <div className="space-y-3">
                  <p className="text-sm text-gray-400 px-4">
                    {t('nav.welcome', { name: user?.name })}
                  </p>
                  {isAdmin && (
                    <Link
                      href="/admin"
                      className="w-full text-center bg-accent text-white px-6 py-3 text-sm font-medium transition-smooth cursor-pointer rounded-full hover:bg-accent-dark"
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
              ) : (
                <div className="space-y-3">
                  <Link href="/login" onClick={() => setIsMenuOpen(false)}
                    className="block w-full text-center bg-white/10 text-white px-6 py-3 text-sm font-medium rounded-full hover:bg-white/20 transition-colors">
                    {t('nav.login')}
                  </Link>
                  <Link href="/register" onClick={() => setIsMenuOpen(false)}
                    className="block w-full text-center bg-accent text-white px-6 py-3 text-sm font-medium rounded-full hover:bg-accent-dark transition-colors">
                    {t('nav.register')}
                  </Link>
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
