'use client';

import React, { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { persistLanguage, resolveLang } from '@/lib/lang';
import { loadLocale } from '@/i18n/loadLocale';
import { Check, ChevronDown } from '@/components/icons';

interface LanguageOption {
  code: string;
  label: string;
  flag: React.ReactNode;
}

/** 中国国旗 SVG - 红色底 + 黄色五角星 */
const FlagCN = () => (
  <svg viewBox="0 0 30 20" aria-hidden="true" className="w-5 h-3.5 rounded-full shadow-sm flex-shrink-0">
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
  <svg viewBox="0 0 30 20" aria-hidden="true" className="w-5 h-3.5 rounded-full shadow-sm flex-shrink-0">
    <rect width="30" height="20" fill="#012169" />
    <path d="M0 0l30 20M30 0L0 20" stroke="#fff" strokeWidth="4" />
    <path d="M0 0l30 20M30 0L0 20" stroke="#C8102E" strokeWidth="2" />
    <path d="M15 0v20M0 10h30" stroke="#fff" strokeWidth="6" />
    <path d="M15 0v20M0 10h30" stroke="#C8102E" strokeWidth="3" />
  </svg>
);

/** 俄罗斯国旗 — 白蓝红三色 */
const FlagRU = () => (
  <svg viewBox="0 0 30 20" aria-hidden="true" className="w-5 h-3.5 rounded-full shadow-sm flex-shrink-0">
    <rect y="0" width="30" height="6.67" fill="#fff" />
    <rect y="6.67" width="30" height="6.67" fill="#0039A6" />
    <rect y="13.33" width="30" height="6.67" fill="#D52B1E" />
  </svg>
);

/** 西班牙国旗 — 红黄红 */
const FlagES = () => (
  <svg viewBox="0 0 30 20" aria-hidden="true" className="w-5 h-3.5 rounded-full shadow-sm flex-shrink-0">
    <rect width="30" height="20" fill="#C60B1E" />
    <rect y="5" width="30" height="10" fill="#FFC400" />
  </svg>
);

/** 巴西国旗 — 绿底黄菱形蓝球 */
const FlagBR = () => (
  <svg viewBox="0 0 30 20" aria-hidden="true" className="w-5 h-3.5 rounded-full shadow-sm flex-shrink-0">
    <rect width="30" height="20" fill="#009B3A" />
    <polygon points="15,2 25,10 15,18 5,10" fill="#FEDF00" />
    <circle cx="15" cy="10" r="5" fill="#002776" />
  </svg>
);

/** 沙特阿拉伯国旗 — 绿底白字 */
const FlagSA = () => (
  <svg viewBox="0 0 30 20" aria-hidden="true" className="w-5 h-3.5 rounded-full shadow-sm flex-shrink-0">
    <rect width="30" height="20" fill="#006C35" />
    <text x="15" y="14" textAnchor="middle" fontSize="8" fill="#fff" fontWeight="bold">الله</text>
  </svg>
);

/** 以色列国旗 — 白底蓝条+大卫星 */
const FlagIL = () => (
  <svg viewBox="0 0 30 20" aria-hidden="true" className="w-5 h-3.5 rounded-full shadow-sm flex-shrink-0">
    <rect width="30" height="20" fill="#fff" />
    <rect y="0" width="30" height="3.5" fill="#0038B8" />
    <rect y="16.5" width="30" height="3.5" fill="#0038B8" />
    <polygon points="15,4 17,9 22,9 18,12 19.5,17 15,14 10.5,17 12,12 8,9 13,9" fill="none" stroke="#0038B8" strokeWidth="0.8" />
  </svg>
);

/** 波兰国旗 — 白红双色 */
const FlagPL = () => (
  <svg viewBox="0 0 30 20" aria-hidden="true" className="w-5 h-3.5 rounded-full shadow-sm flex-shrink-0">
    <rect y="0" width="30" height="10" fill="#fff" />
    <rect y="10" width="30" height="10" fill="#DC143C" />
  </svg>
);

/** 塞尔维亚国旗 — 红蓝白三色 */
const FlagRS = () => (
  <svg viewBox="0 0 30 20" aria-hidden="true" className="w-5 h-3.5 rounded-full shadow-sm flex-shrink-0">
    <rect y="0" width="30" height="6.67" fill="#C6363C" />
    <rect y="6.67" width="30" height="6.67" fill="#0C4076" />
    <rect y="13.33" width="30" height="6.67" fill="#fff" />
  </svg>
);

/** 乌克兰国旗 — 蓝黄双色 */
const FlagUA = () => (
  <svg viewBox="0 0 30 20" aria-hidden="true" className="w-5 h-3.5 rounded-full shadow-sm flex-shrink-0">
    <rect y="0" width="30" height="10" fill="#0057B7" />
    <rect y="10" width="30" height="10" fill="#FFD700" />
  </svg>
);

const languages: LanguageOption[] = [
  { code: 'zh', label: '中文', flag: <FlagCN /> },
  { code: 'en', label: 'English', flag: <FlagGB /> },
  { code: 'ru', label: 'Русский', flag: <FlagRU /> },
  { code: 'es', label: 'Español', flag: <FlagES /> },
  { code: 'pt', label: 'Português', flag: <FlagBR /> },
  { code: 'ar', label: 'العربية', flag: <FlagSA /> },
  { code: 'he', label: 'עברית', flag: <FlagIL /> },
  { code: 'pl', label: 'Polski', flag: <FlagPL /> },
  { code: 'sr', label: 'Srpski', flag: <FlagRS /> },
  { code: 'uk', label: 'Українська', flag: <FlagUA /> },
];

interface LanguageSwitcherProps {
  variant?: 'dark' | 'light';
  /**
   * 下拉展开方向。桌面导航栏的触发器在右上角，用默认 bottom-end（向下+末侧对齐）；
   * 移动端菜单的触发器在左下角且贴近视口底边，必须传 top-start —
   * 否则 end-0 会让 176px 面板向左溢出屏幕、top-full 会让 10 项列表超出底边被裁，
   * 表现就是"翻译点不到"。
   */
  placement?: 'bottom-end' | 'top-start';
}

const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({ variant = 'dark', placement = 'bottom-end' }) => {
  const { i18n, t } = useTranslation();
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  /** 仅当由键盘打开时才把焦点移进列表；鼠标点开时焦点应留在触发按钮上。 */
  const focusOptionOnOpen = useRef(false);

  const isDark = variant === 'dark';

  /**
   * 当前语言的展示项；`i18n.language` 不在列表里时回落到英文项（`languages[1]`，即 `en`）。
   *
   * `languages[1]!`：该数组是上面的字面量、恒有 10 项，索引 1 就是 `en`；非空断言在此是事实。
   * 与下一行 `selectedIndex` 的 `Math.max(0, ...)` 是同一套回落口径（两边必须一致，
   * 否则高亮项与显示项会指向不同语言）。
   */
  const currentLanguage = languages.find((l) => l.code === i18n.language) || languages[1]!;
  const selectedIndex = Math.max(0, languages.findIndex((l) => l.code === i18n.language));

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

  // 键盘打开后把焦点落到当前语言上（要在 DOM 渲染出来之后，所以放 effect 里）
  useEffect(() => {
    if (isOpen && focusOptionOnOpen.current) {
      focusOptionOnOpen.current = false;
      optionRefs.current[selectedIndex]?.focus();
    }
  }, [isOpen, selectedIndex]);

  const handleSelect = async (code: string) => {
    const target = resolveLang(code);
    // D7：首屏只加载了「当前语言 + en」。切到尚未加载的语言时，按需动态加载该语言包再切换，
    // 避免把 10 个语言包全部打进首屏；切换是罕见的主动操作，异步加载可接受。
    if (!i18n.hasResourceBundle(target, 'translation')) {
      try {
        const mod = await loadLocale(target);
        i18n.addResourceBundle(target, 'translation', mod.default, true, true);
      } catch {
        // 加载失败则回落到 en（fallbackLng），不阻断切换
      }
    }
    i18n.changeLanguage(target);
    // localStorage 给客户端 i18n，cookie 给 SSR（见 lib/lang.ts 的 persistLanguage 注释）
    persistLanguage(target);
    // KV-30：服务端组件（新闻/案例详情、系列页、首页最新动态）用的是请求里的 cookie。
    // 只改客户端 i18n 不会让它们重渲染 —— 必须 refresh 一次，否则正文/H1/面包屑停在旧语言。
    router.refresh();
    setIsOpen(false);
  };

  /** 关闭并把焦点还给触发按钮——否则焦点会随被卸载的选项一起丢到 body。 */
  const closeAndReturnFocus = () => {
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  /** 在选项之间移动焦点，首尾循环。 */
  const moveFocus = (step: number | 'first' | 'last') => {
    const items = optionRefs.current.filter((el): el is HTMLButtonElement => el !== null);
    if (items.length === 0) {
      return;
    }
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    let next: number;
    if (step === 'first') {
      next = 0;
    } else if (step === 'last') {
      next = items.length - 1;
    } else if (current === -1) {
      next = step > 0 ? 0 : items.length - 1;
    } else {
      next = (current + step + items.length) % items.length;
    }
    items[next]?.focus();
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (isOpen) {
        moveFocus(e.key === 'ArrowDown' ? 1 : -1);
      } else {
        focusOptionOnOpen.current = true;
        setIsOpen(true);
      }
    } else if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      closeAndReturnFocus();
    }
  };

  const handleListKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        moveFocus(1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        moveFocus(-1);
        break;
      case 'Home':
        e.preventDefault();
        moveFocus('first');
        break;
      case 'End':
        e.preventDefault();
        moveFocus('last');
        break;
      case 'Escape':
        e.preventDefault();
        closeAndReturnFocus();
        break;
      case 'Tab':
        // 列表是浮层，Tab 离开即收起，避免浮层留在页面上却已失去焦点
        setIsOpen(false);
        break;
      default:
        break;
    }
  };

  return (
    <div ref={dropdownRef} className="relative inline-flex">
      {/* 触发按钮 */}
      <button
        ref={triggerRef}
        onClick={() => setIsOpen(!isOpen)}
        onKeyDown={handleTriggerKeyDown}
        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-2xl px-2.5 py-1.5 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 ${
          isDark
            ? 'text-white/90 hover:text-white hover:bg-white/10 focus-visible:ring-white/70'
            : 'text-zinc-600 hover:border-ink hover:bg-[var(--surface)] hover:text-ink focus-visible:ring-ink'
        }`}
        aria-label={t('a11y.switchLanguage')}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls="language-listbox"
      >
        {currentLanguage.flag}
        <span className="uppercase tracking-wider text-xs leading-none">
          {currentLanguage.code}
        </span>
        <ChevronDown size={12} className={`transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {/* 下拉菜单 */}
      {isOpen && (
        <div
          id="language-listbox"
          role="listbox"
          aria-label={t('a11y.switchLanguage')}
          onKeyDown={handleListKeyDown}
          className={`absolute ${placement === 'top-start' ? 'bottom-full start-0 mb-2' : 'top-full end-0 mt-2'} w-44 max-h-[min(70vh,22rem)] overflow-y-auto bg-white rounded-2xl shadow-xl border border-zinc-100 z-50 animate-in fade-in duration-150`}
        >
          {languages.map((lang, index) => {
            const isSelected = lang.code === i18n.language;
            return (
              <button
                key={lang.code}
                ref={(el) => {
                  optionRefs.current[index] = el;
                }}
                role="option"
                aria-selected={isSelected}
                onClick={() => handleSelect(lang.code)}
                className={`w-full flex items-center gap-3 px-4 py-3 text-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-accent/15 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-hover ${
                  isSelected
                    ? 'bg-accent/10 text-accent-hover font-semibold'
                    : 'text-zinc-700 hover:bg-zinc-50'
                }`}
              >
                <span className="flex-shrink-0">{lang.flag}</span>
                <span>{lang.label}</span>
                {isSelected && (
                  <Check size={16} className="ms-auto text-accent-hover flex-shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default LanguageSwitcher;
