// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/products',
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/lib/auth', () => ({
  useAuth: () => ({
    user: { name: '青砚', email: 'ink@klearvoy.test', role: 'ADMIN' },
    logout: vi.fn(),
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
  afterEach(() => cleanup());

  it('顶栏常显账号和退出，侧栏分成内容与系统', () => {
    render(<AdminLayout><p>列表</p></AdminLayout>);

    const header = screen.getByRole('banner');
    const logout = within(header).getByRole('button', { name: '退出' });
    expect(logout.className.split(/\s+/)).not.toContain('hidden');
    expect(within(header).getByText('青砚').className.split(/\s+/)).not.toContain('hidden');

    const nav = screen.getByRole('navigation', { name: '后台导航' });
    const text = nav.textContent ?? '';
    expect(text).toContain('内容');
    expect(text).toContain('系统');
    expect(text.indexOf('内容')).toBeLessThan(text.indexOf('产品管理'));
    expect(text.indexOf('产品管理')).toBeLessThan(text.indexOf('系统'));
    expect(text.indexOf('系统')).toBeLessThan(text.indexOf('用户管理'));
    expect(screen.queryByText('Menu')).toBeNull();
  });
});
