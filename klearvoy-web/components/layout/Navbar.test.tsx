// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import en from '@/i18n/locales/en';
import zh from '@/i18n/locales/zh';

/**
 * 移动菜单盖住页面时，Tab 不能走到菜单背后的链接；
 * Escape 关闭并把焦点还给汉堡按钮。关闭按钮必须在陷阱里面。
 * 按钮的可访问名称走 i18n，不再写死英文 "Toggle menu"。
 */

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => (key === 'nav.toggleMenu' ? '切换菜单' : key),
    i18n: { language: 'zh' },
  }),
}));

vi.mock('@/lib/auth', () => ({
  useAuth: () => ({
    user: null,
    isAuthenticated: false,
    isAdmin: false,
    logout: vi.fn(),
  }),
}));

vi.mock('../LanguageSwitcher', () => ({
  default: () => <button type="button">language</button>,
}));

import Navbar from './Navbar';

function renderNav() {
  return render(
    <>
      <Navbar />
      <a href="/behind">behind</a>
    </>,
  );
}

/** 汉堡按钮用 aria-expanded 标识，不依赖可访问名称（名称另测）。 */
function menuToggle() {
  return screen.getByRole('button', { expanded: false });
}

describe('移动菜单焦点', () => {
  afterEach(() => {
    cleanup();
  });

  it('汉堡按钮的可访问名称来自 nav.toggleMenu，中文不是英文原文', () => {
    renderNav();
    expect(screen.getByRole('button', { name: '切换菜单' })).toBeDefined();
    expect(en.nav.toggleMenu).toBe('Toggle menu');
    expect(zh.nav.toggleMenu).not.toBe(en.nav.toggleMenu);
  });

  it('展开后 Tab 在菜单内循环，关闭按钮在陷阱里，到不了背后的链接', () => {
    renderNav();
    const behind = screen.getByRole('link', { name: 'behind' });
    const toggle = menuToggle();
    toggle.focus();
    fireEvent.click(toggle);

    const dialog = screen.getByRole('dialog');
    expect(dialog.contains(toggle)).toBe(true);
    expect(dialog.contains(behind)).toBe(false);

    const focusables = Array.from(
      dialog.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'),
    );
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    expect(first).toBe(toggle);
    last!.focus();
    fireEvent.keyDown(document, { key: 'Tab' });

    expect(document.activeElement).toBe(toggle);
    expect(document.activeElement).not.toBe(behind);
  });

  it('Escape 关闭菜单并把焦点还给汉堡按钮', () => {
    renderNav();
    const toggle = menuToggle();
    toggle.focus();
    fireEvent.click(toggle);

    const dialog = screen.getByRole('dialog');
    dialog.querySelector('a')!.focus();
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(toggle);
  });

  it('已被内层控件处理的 Escape 不关掉菜单', () => {
    renderNav();
    fireEvent.click(menuToggle());
    const stop = (event: KeyboardEvent) => {
      event.preventDefault();
    };
    document.addEventListener('keydown', stop, true);
    fireEvent.keyDown(document, { key: 'Escape' });
    document.removeEventListener('keydown', stop, true);

    expect(screen.getByRole('dialog')).toBeDefined();
  });
});

describe('未登录导航', () => {
  afterEach(() => {
    cleanup();
  });

  it('没有公开案例和新闻时，它们不在主行，获取报价是主按钮', () => {
    render(<Navbar casesPublished={false} newsPublished={false} />);

    expect(screen.queryByRole('link', { name: 'nav.cases' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'nav.news' })).toBeNull();
    expect(screen.getAllByRole('link', { name: 'nav.getQuote' })[0]).toHaveProperty('getAttribute');
    const quote = screen.getAllByRole('link', { name: 'nav.getQuote' })[0]!;
    expect(quote.getAttribute('href')).toBe('/contact');
    expect(quote.className).toContain('btn-on-ink');

    fireEvent.click(screen.getByRole('button', { name: 'nav.more' }));
    expect(screen.getByRole('link', { name: 'nav.cases' }).getAttribute('href')).toBe('/cases');
    expect(screen.getByRole('link', { name: 'nav.news' }).getAttribute('href')).toBe('/news');
  });

  it('栏目有内容时，案例和新闻回到主行，不再收进更多', () => {
    render(<Navbar casesPublished newsPublished />);
    expect(screen.getAllByRole('link', { name: 'nav.cases' }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'nav.more' })).toBeNull();
  });
});
