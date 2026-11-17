// @vitest-environment jsdom
import React, { useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/products',
  useRouter: () => ({ push: vi.fn() }),
}));

const { logoutMock } = vi.hoisted(() => ({ logoutMock: vi.fn() }));

vi.mock('@/lib/auth', () => ({
  useAuth: () => ({
    user: { name: '青砚', email: 'ink@klearvoy.test', role: 'ADMIN' },
    logout: logoutMock,
    isAuthenticated: true,
    isAdmin: true,
    isLoading: false,
  }),
}));

vi.mock('@/lib/api', () => ({
  apiClient: {
    getContacts: vi.fn().mockResolvedValue({ success: true, data: { totalElements: 0, content: [] } }),
  },
}));

vi.mock('@/components/AdminRoute', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import AdminLayout from './layout';

describe('后台壳', () => {
  afterEach(() => {
    cleanup();
    logoutMock.mockReset();
    document.body.style.overflow = '';
    document.documentElement.lang = '';
    document.documentElement.dir = '';
  });

  it('跳转链接用现有 skip-link，指向后台主区，并排在桌面侧栏之前', () => {
    render(<AdminLayout><p>列表</p></AdminLayout>);

    const skip = screen.getByRole('link', { name: '跳到主要内容' });
    expect(skip.className.split(/\s+/)).toContain('skip-link');
    expect(skip.getAttribute('href')).toBe('#admin-main');

    const main = screen.getByRole('main');
    expect(main.id).toBe('admin-main');
    expect(main.tabIndex).toBe(-1);
    expect(main.contains(screen.getByText('列表'))).toBe(true);

    const nav = screen.getByRole('navigation', { name: '后台导航' });
    expect(skip.compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(nav.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('侧栏底部常显账号和退出，并分成内容、运营、系统', () => {
    render(<AdminLayout><p>列表</p></AdminLayout>);

    const nav = screen.getByRole('navigation', { name: '后台导航' });
    const text = nav.textContent ?? '';
    expect(nav.closest('aside')?.textContent).toContain('工作台');
    expect(text).toContain('内容');
    expect(text).toContain('运营');
    expect(text).toContain('系统');
    expect(text.indexOf('内容')).toBeLessThan(text.indexOf('产品'));
    expect(text.indexOf('产品')).toBeLessThan(text.indexOf('运营'));
    expect(text.indexOf('运营')).toBeLessThan(text.indexOf('用户'));
    expect(text.indexOf('用户')).toBeLessThan(text.indexOf('系统'));
    expect(text.indexOf('系统')).toBeLessThan(text.indexOf('字典'));
    expect(screen.getAllByText('青砚').length).toBeGreaterThan(0);
    expect(screen.getByText('Klearvoy 工作台')).toBeTruthy();
    expect(screen.getByRole('button', { name: '退出' })).toBeTruthy();
    expect(screen.queryByText('Menu')).toBeNull();
  });

  it('退出确认用纸面和主次按钮，取消不登出', () => {
    render(<AdminLayout><p>列表</p></AdminLayout>);

    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '退出' }));

    const dialog = screen.getByRole('dialog', { name: '确认退出' });
    expect(dialog.className).toContain('admin-paper');
    expect(dialog.className.split(/\s+/)).not.toContain('admin-card');
    expect(within(dialog).getByRole('button', { name: '取消' }).className).toContain('admin-btn-ghost');
    expect(within(dialog).getByRole('button', { name: '确认退出' }).className).toContain('admin-btn-primary');

    fireEvent.click(within(dialog).getByRole('button', { name: '取消' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(logoutMock).not.toHaveBeenCalled();
  });

  it('Escape 等于取消：焦点留在纸面内，背景不滚动，点遮罩不关闭', async () => {
    const user = userEvent.setup();
    render(<AdminLayout><p>列表</p></AdminLayout>);
    const opener = screen.getByRole('button', { name: '退出' });
    opener.focus();
    await user.click(opener);

    const dialog = screen.getByRole('dialog', { name: '确认退出' });
    expect(dialog.className).toContain('admin-paper');
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.click(dialog.parentElement!);
    expect(screen.getByRole('dialog', { name: '确认退出' })).toBeTruthy();
    expect(logoutMock).not.toHaveBeenCalled();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(logoutMock).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(opener);
    expect(document.body.style.overflow).toBe('');
  });

  it('窄屏抽屉把焦点关在里面，Escape 还给打开导航并还原滚动', () => {
    document.body.style.overflow = 'auto';
    render(
      <AdminLayout>
        <a href="/behind">behind</a>
      </AdminLayout>,
    );

    const opener = screen.getByRole('button', { name: '打开导航' });
    opener.focus();
    fireEvent.click(opener);

    const dialog = screen.getByRole('dialog', { name: '后台导航' });
    const close = within(dialog).getByRole('button', { name: '关闭导航' });
    const behind = screen.getByRole('link', { name: 'behind' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.contains(close)).toBe(true);
    expect(dialog.contains(opener)).toBe(false);
    expect(dialog.contains(behind)).toBe(false);
    expect(document.activeElement).toBe(close);
    expect(document.body.style.overflow).toBe('hidden');

    const focusables = Array.from(
      dialog.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'),
    );
    const last = focusables[focusables.length - 1]!;
    last.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(close);
    expect(document.activeElement).not.toBe(behind);
    expect(document.activeElement).not.toBe(opener);

    close.focus();
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
    expect(document.body.style.overflow).toBe('auto');
    // 桌面侧栏仍在文档流里，没有被收成对话框。
    expect(screen.getByRole('navigation', { name: '后台导航' }).closest('[role="dialog"]')).toBeNull();
  });

  it('挂载时把文档锁成中文从左到右，卸载后还原', async () => {
    document.documentElement.lang = 'ar';
    document.documentElement.dir = 'rtl';
    const { unmount } = render(<AdminLayout><p>列表</p></AdminLayout>);
    await Promise.resolve();

    expect(document.documentElement.lang).toBe('zh');
    expect(document.documentElement.dir).toBe('ltr');

    unmount();
    await Promise.resolve();
    expect(document.documentElement.lang).toBe('ar');
    expect(document.documentElement.dir).toBe('rtl');
  });

  it('父级随后按 cookie 写回 rtl 时，后台仍保持中文从左到右', async () => {
    document.documentElement.lang = 'he';
    document.documentElement.dir = 'rtl';

    function Parent({ children }: { children: React.ReactNode }) {
      useEffect(() => {
        document.documentElement.lang = 'he';
        document.documentElement.dir = 'rtl';
      }, []);
      return <>{children}</>;
    }

    const { unmount } = render(
      <Parent>
        <AdminLayout><p>列表</p></AdminLayout>
      </Parent>,
    );
    await Promise.resolve();

    expect(document.documentElement.lang).toBe('zh');
    expect(document.documentElement.dir).toBe('ltr');

    unmount();
    await Promise.resolve();
    expect(document.documentElement.lang).toBe('he');
    expect(document.documentElement.dir).toBe('rtl');
  });
});
