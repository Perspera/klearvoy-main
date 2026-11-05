// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { NAV_OFFSET_CLASS } from '@/lib/navTheme';

/**
 * 全站外层 main 与后台内层 main 不能叠成两个地标。
 * 登录/注册没有内层 main，外层必须留下，焦点环选择器才套得到输入框。
 */

const pathname = vi.hoisted(() => ({ current: '/' as string | null }));

vi.mock('next/navigation', () => ({
  usePathname: () => pathname.current,
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('../components/layout/Navbar', () => ({ default: () => <nav>nav</nav> }));
vi.mock('../components/layout/Footer', () => ({ default: () => <footer>footer</footer> }));
vi.mock('../components/BackToTop', () => ({ default: () => null }));
vi.mock('./CookieConsent', () => ({ default: () => null }));

import ClientLayout from './ClientLayout';

function mains(): HTMLElement[] {
  return Array.from(document.querySelectorAll('main'));
}

describe('ClientLayout 的 main 地标', () => {
  afterEach(() => {
    cleanup();
    pathname.current = '/';
  });

  it('公开页只包一层 main#main-content', () => {
    pathname.current = '/';
    render(<ClientLayout><p>首页</p></ClientLayout>);
    expect(mains()).toHaveLength(1);
    expect(mains()[0]?.id).toBe('main-content');
    expect(screen.getByText('首页').closest('main')?.id).toBe('main-content');
  });

  it('浅色公开页的外层 main 仍让出导航栏高度', () => {
    pathname.current = '/privacy';
    render(<ClientLayout><p>隐私</p></ClientLayout>);
    expect(mains()).toHaveLength(1);
    expect(mains()[0]?.className.split(/\s+/)).toContain(NAV_OFFSET_CLASS);
  });

  it('后台路由不再套外层 main，只保留调用方传入的内层', () => {
    for (const path of ['/admin', '/admin/products']) {
      pathname.current = path;
      const view = render(
        <ClientLayout>
          <main>后台正文</main>
        </ClientLayout>,
      );
      expect(mains(), path).toHaveLength(1);
      expect(mains()[0]?.id, path).toBe('');
      expect(mains()[0]?.textContent, path).toBe('后台正文');
      expect(document.getElementById('main-content'), path).toBeNull();
      view.unmount();
    }
  });

  it('登录和注册仍包外层 main', () => {
    for (const path of ['/login', '/register']) {
      pathname.current = path;
      const view = render(
        <ClientLayout>
          <input aria-label="邮箱" />
        </ClientLayout>,
      );
      expect(mains(), path).toHaveLength(1);
      expect(mains()[0]?.id, path).toBe('main-content');
      expect(screen.getByRole('textbox', { name: '邮箱' }).closest('main')?.id, path).toBe('main-content');
      view.unmount();
    }
  });
});
