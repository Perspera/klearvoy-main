'use client';

import React, { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import '../i18n';

interface LanguageOption {
  code: string;
  label: string;
  flag: React.ReactNode;
}

/** 中国国旗 SVG - 红色底 + 黄色五角星 */
const FlagCN = () => (
  <svg viewBox="0 0 30 20" className="w-5 h-3.5 rounded-sm shadow-sm flex-shrink-0">
    <rect width="30" height="20" fill="#DE2910" />
    <path
      d="M5 3l.8 2.5H8.5L6.3 7l.8 2.5L5 8l-2.1 1.5.8-2.5L1.5 5.5h2.7L5 3z"
      fill="#FFDE00"
    />
    <path d="M11 1l.3.7h.7l-.5.4.2.7-.5-.4-.5.4.2-.7-.5-.4h.7L11 1z" fill="#FFDE00" />
    <path d="M13 3l.3.7h.7l-.5.4.2.7-.5-.4-.5.4.2-.7-.5-.4h.7L13 3z" fill="#FFDE00" />
    <path d="M12 5l.3.7h.7l-.5.4.2.7-.5-.4-.5.4.2-.7-.5-.4h.7L12 5z" fill="#FFDE00" />
    <path d="M13 7l.3.7h.7l-.5.4.2.7-.5-.4-.5.4.2-.7-.5-.4h.7L13 7z" fill="#FFDE00" />
  </svg>
);

/** 英国国旗 SVG - 米字旗 */
const FlagGB = () => (
  <svg viewBox="0 0 30 20" className="w-5 h-3.5 rounded-sm shadow-sm flex-shrink-0">
    <rect width="30" height="20" fill="#012169" />
    {/* White diagonals */}
    <path d="M0 0l30 20M30 0L0 20" stroke="#fff" strokeWidth="4" />
    {/* Red diagonals */}
    <path d="M0 0l30 20M30 0L0 20" stroke="#C8102E" strokeWidth="2" />
    {/* White cross */}
    <path d="M15 0v20M0 10h30" stroke="#fff" strokeWidth="6" />
    {/* Red cross */}
    <path d="M15 0v20M0 10h30" stroke="#C8102E" strokeWidth="3" />
  </svg>
);

const languages: LanguageOption[] = [
  { code: 'zh', label: '中文', flag: <FlagCN /> },
  { code: 'en', label: 'English', flag: <FlagGB /> },
  { code: 'ru', label: 'Русский', flag: <span className="text-lg leading-none">🇷🇺</span> },
  { code: 'es', label: 'Español', flag: <span className="text-lg leading-none">🇪🇸</span> },
  { code: 'pt', label: 'Português', flag: <span className="text-lg leading-none">🇧🇷</span> },
  { code: 'ar', label: 'العربية', flag: <span className="text-lg leading-none">🇸🇦</span> },
  { code: 'he', label: 'עברית', flag: <span className="text-lg leading-none">🇮🇱</span> },
  { code: 'pl', label: 'Polski', flag: <span className="text-lg leading-none">🇵🇱</span> },
  { code: 'sr', label: 'Srpski', flag: <span className="text-lg leading-none">🇷🇸</span> },
  { code: 'uk', label: 'Українська', flag: <span className="text-lg leading-none">🇺🇦</span> },
];

interface LanguageSwitcherProps {
  variant?: 'dark' | 'light';
}

const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({ variant = 'dark' }) => {
  const { i18n } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const isDark = variant === 'dark';

  const currentLanguage = languages.find((l) => l.code === i18n.language) || languages[1];

  // 点击外部关闭
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelect = (code: string) => {
    i18n.changeLanguage(code);
    localStorage.setItem('language', code);
    // 同步设置 cookie，确保 SSR 能读取到正确语言
    document.cookie = `language=${code};path=/;max-age=${60 * 60 * 24 * 365};SameSite=Lax`;
    setIsOpen(false);
  };

  return (
    <div ref={dropdownRef} className="relative inline-flex">
      {/* 触发按钮 */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-sm font-medium transition-colors cursor-pointer rounded-lg ${
          isDark
            ? 'text-white/90 hover:text-white hover:bg-white/10'
            : 'text-gray-600 hover:text-primary hover:bg-gray-100'
        }`}
        aria-label="Switch language"
        aria-expanded={isOpen}
      >
        {currentLanguage.flag}
        <span className="uppercase tracking-wider text-xs leading-none">
          {currentLanguage.code}
        </span>
        <svg
          className={`w-3 h-3 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {/* 下拉菜单 */}
      {isOpen && (
        <div className="absolute top-full right-0 mt-2 w-44 bg-white rounded-xl shadow-xl border border-gray-100 overflow-hidden z-50 animate-in fade-in duration-150">
          {languages.map((lang) => (
            <button
              key={lang.code}
              onClick={() => handleSelect(lang.code)}
              className={`w-full flex items-center gap-3 px-4 py-3 text-sm transition-colors cursor-pointer ${
                lang.code === i18n.language
                  ? 'bg-accent/10 text-accent-dark font-semibold'
                  : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              <span className="flex-shrink-0">{lang.flag}</span>
              <span>{lang.label}</span>
              {lang.code === i18n.language && (
                <svg
                  className="w-4 h-4 ml-auto text-accent-dark flex-shrink-0"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2.5}
                    d="M5 13l4 4L19 7"
                  />
                </svg>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default LanguageSwitcher;
