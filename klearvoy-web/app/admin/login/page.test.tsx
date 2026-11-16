// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AdminLoginPage, { safeAdminNext } from './page';

const { pushMock, replaceMock, loginApiMock, authLoginMock, logoutMock, authState } = vi.hoisted(() => ({
  pushMock: vi.fn(),
  replaceMock: vi.fn(),
  loginApiMock: vi.fn(),
  authLoginMock: vi.fn(),
  logoutMock: vi.fn(),
  authState: { isAdmin: false, isLoading: false },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, replace: replaceMock }),
  useSearchParams: () => new URLSearchParams('next=/admin/products'),
}));

vi.mock('@/lib/api', () => ({ apiClient: { login: loginApiMock, logout: logoutMock } }));
vi.mock('@/lib/auth', () => ({
  useAuth: () => ({
    login: authLoginMock,
    logout: logoutMock,
    isAdmin: authState.isAdmin,
    isLoading: authState.isLoading,
  }),
}));

describe('后台登录', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    authState.isAdmin = false;
    authState.isLoading = false;
  });

  it('只接受站内后台回跳', () => {
    expect(safeAdminNext('/admin/products')).toBe('/admin/products');
    expect(safeAdminNext('/admin/login')).toBe('/admin');
    expect(safeAdminNext('https://evil.example')).toBe('/admin');
    expect(safeAdminNext('//evil.example')).toBe('/admin');
    expect(safeAdminNext(null)).toBe('/admin');
  });

  it('邮箱为空时不请求登录', async () => {
    const user = userEvent.setup();
    render(<AdminLoginPage />);
    await user.type(screen.getByLabelText('密码'), 'secret');
    await user.click(screen.getByRole('button', { name: '登录' }));
    expect(screen.getByRole('alert').textContent).toBe('请填写邮箱');
    expect(loginApiMock).not.toHaveBeenCalled();
  });

  it('管理员登录后回到 next', async () => {
    loginApiMock.mockResolvedValue({
      success: true,
      data: { accessToken: 'tok', user: { id: 1, email: 'a@klearvoy.test', name: '青砚', role: 'ADMIN' } },
    });
    const user = userEvent.setup();
    render(<AdminLoginPage />);
    await user.type(screen.getByLabelText('邮箱'), 'a@klearvoy.test');
    await user.type(screen.getByLabelText('密码'), 'secret');
    await user.click(screen.getByRole('button', { name: '登录' }));
    expect(loginApiMock).toHaveBeenCalledWith({ email: 'a@klearvoy.test', password: 'secret' });
    expect(authLoginMock).toHaveBeenCalled();
    expect(pushMock).toHaveBeenCalledWith('/admin/products');
  });

  it('采购商账号不进入工作台，并清掉刚写入的会话', async () => {
    logoutMock.mockResolvedValue(undefined);
    loginApiMock.mockResolvedValue({
      success: true,
      data: { accessToken: 'tok', user: { id: 2, email: 'b@klearvoy.test', name: '买家', role: 'USER' } },
    });
    const user = userEvent.setup();
    render(<AdminLoginPage />);
    await user.type(screen.getByLabelText('邮箱'), 'b@klearvoy.test');
    await user.type(screen.getByLabelText('密码'), 'secret');
    await user.click(screen.getByRole('button', { name: '登录' }));
    expect(logoutMock).toHaveBeenCalled();
    expect(authLoginMock).not.toHaveBeenCalled();
    expect(pushMock).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('不能进入管理后台');
  });

  it('已经是管理员时直接进入工作台', () => {
    authState.isAdmin = true;
    render(<AdminLoginPage />);
    expect(replaceMock).toHaveBeenCalledWith('/admin/products');
  });
});
