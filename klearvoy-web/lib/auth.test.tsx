// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { AuthProvider, useAuth } from './auth';

/**
 * `lib/auth.tsx` 的会话状态机（本轮回归）。
 *
 * 这个文件此前**没有专门测试**，而它守着一条真实的认证事故面：
 *
 * 1. **OP-125：`login(null, user)` 绝不能写 localStorage。**
 *    生产（同域 Cookie）下后端不回传 `accessToken`，`token` 是 `null`。若把
 *    `authUser` 写进 localStorage 而 `authToken` 留空，下次启动 `boot()` 的
 *    `savedToken && savedUser` 判定失败尚可自愈，但 `checkAuthInternal` 会无条件
 *    刷新 `authUser`，最终形成「有 user、没 token」的**伪登录态**。
 * 2. **同域模式只看 user，开发跨端口模式还要 token**（`authenticated` 的判定）。
 *    这条判反了，要么生产下永远登不上，要么本地模式在丢 token 后仍然显示已登录。
 * 3. **boot 期间失败必须保持登出**（未登录 / 会话过期不是错误）。
 *
 * 用 `vi.mock` 把 `./api` 换成可控替身 —— `isLocalAuthMode` 是同一模块的具名导出，
 * 直接 mock 掉就不必再靠 `NEXT_PUBLIC_API_URL` 间接切换模式。
 */

const getCurrentUser = vi.fn();
const logoutApi = vi.fn();
let localAuthMode = true;

vi.mock('./api', () => ({
  get apiClient() {
    return { getCurrentUser, logout: logoutApi };
  },
  isLocalAuthMode: () => localAuthMode,
  // KV-41：AuthProvider 监听这个事件名来清理会话（真实值由 lib/api.ts 导出）。
  UNAUTHORIZED_EVENT: 'kv:unauthorized',
}));

/** 探针组件：把 AuthProvider 的 context 摊平成可断言的文本。 */
function Probe() {
  const { user, token, isAuthenticated, isAdmin, isLoading, login, logout, checkAuth } = useAuth();
  return (
    <div>
      <span data-testid="loading">{String(isLoading)}</span>
      <span data-testid="authenticated">{String(isAuthenticated)}</span>
      <span data-testid="admin">{String(isAdmin)}</span>
      <span data-testid="user">{user ? user.email : 'null'}</span>
      <span data-testid="token">{token ?? 'null'}</span>
      <button onClick={() => login('tok-1', { id: 1, email: 'a@b.c', name: 'n', role: 'ADMIN', createdAt: '2026-01-01T00:00:00Z' })}>login-tok</button>
      <button onClick={() => login(null, { id: 2, email: 'c@d.e', name: 'n', role: 'USER', createdAt: '2026-01-01T00:00:00Z' })}>login-null</button>
      <button onClick={() => void logout()}>logout</button>
      <button onClick={() => void checkAuth()}>checkAuth</button>
    </div>
  );
}

function renderAuth() {
  return render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
}

const read = (id: string) => screen.getByTestId(id).textContent;

beforeEach(() => {
  localAuthMode = true;
  localStorage.clear();
  getCurrentUser.mockReset();
  logoutApi.mockReset();
  logoutApi.mockResolvedValue(undefined);
  getCurrentUser.mockResolvedValue({ success: true, data: null });
});

afterEach(() => {
  // 本项目没有配 vitest `globals: true`，@testing-library 的自动清理不生效，
  // 必须自己 cleanup —— 否则上一个用例的 DOM 留在 document 里，
  // 下一个用例的 getByTestId 会撞上 "Found multiple elements"。
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('OP-125：登录写入与否取决于 token 是否为空', () => {
  it('本地模式 + 有 token：写 localStorage（跨端口靠 Bearer 活着）', async () => {
    renderAuth();
    await waitFor(() => expect(read('loading')).toBe('false'));

    act(() => screen.getByText('login-tok').click());

    expect(localStorage.getItem('authToken')).toBe('tok-1');
    expect(JSON.parse(localStorage.getItem('authUser')!)).toMatchObject({ email: 'a@b.c' });
    expect(read('authenticated')).toBe('true');
  });

  it('本地模式 + token 为 null：不写 localStorage（否则留下半残状态）', async () => {
    renderAuth();
    await waitFor(() => expect(read('loading')).toBe('false'));

    act(() => screen.getByText('login-null').click());

    expect(localStorage.getItem('authToken')).toBeNull();
    expect(localStorage.getItem('authUser')).toBeNull();
  });

  it('生产同域 + token 为 null：仍然算已认证，且不碰 localStorage', async () => {
    localAuthMode = false;
    renderAuth();
    await waitFor(() => expect(read('loading')).toBe('false'));

    act(() => screen.getByText('login-null').click());

    // 同域只看 user —— 这正是 OP-125 敢让 token 为 null 的前提
    expect(read('authenticated')).toBe('true');
    expect(read('token')).toBe('null');
    expect(localStorage.getItem('authToken')).toBeNull();
    expect(localStorage.getItem('authUser')).toBeNull();
  });
});

describe('认证判定：本地模式还要 token，同域只看 user', () => {
  it('本地模式恢复出的会话若没有 token 则不算已认证', async () => {
    // 只有 authUser 没有 authToken：boot() 的 savedToken && savedUser 判定失败，保持登出
    localStorage.setItem('authUser', JSON.stringify({ id: 1, email: 'a@b.c', name: 'n', role: 'ADMIN' }));
    renderAuth();
    await waitFor(() => expect(read('loading')).toBe('false'));

    expect(read('user')).toBe('null');
    expect(read('authenticated')).toBe('false');
  });

  it('本地模式 token+user 齐全则恢复会话，且能识别 ADMIN', async () => {
    localStorage.setItem('authToken', 'tok-saved');
    localStorage.setItem('authUser', JSON.stringify({ id: 1, email: 'a@b.c', name: 'n', role: 'ADMIN' }));
    renderAuth();
    await waitFor(() => expect(read('loading')).toBe('false'));

    expect(read('user')).toBe('a@b.c');
    expect(read('authenticated')).toBe('true');
    expect(read('admin')).toBe('true');
  });

  it('USER 角色不是管理员', async () => {
    localStorage.setItem('authToken', 'tok-saved');
    localStorage.setItem('authUser', JSON.stringify({ id: 1, email: 'a@b.c', name: 'n', role: 'USER' }));
    renderAuth();
    await waitFor(() => expect(read('loading')).toBe('false'));

    expect(read('authenticated')).toBe('true');
    expect(read('admin')).toBe('false');
  });

  it('localStorage 里的 user 形状不对（缺 role）时清空并要求重新登录', async () => {
    localStorage.setItem('authToken', 'tok-saved');
    localStorage.setItem('authUser', JSON.stringify({ id: 1, email: 'a@b.c' }));
    renderAuth();
    await waitFor(() => expect(read('loading')).toBe('false'));

    expect(read('user')).toBe('null');
    expect(localStorage.getItem('authToken')).toBeNull();
    expect(localStorage.getItem('authUser')).toBeNull();
  });

  it('localStorage 里的 user 不是合法 JSON 时清空（不让启动崩溃）', async () => {
    localStorage.setItem('authToken', 'tok-saved');
    localStorage.setItem('authUser', '{ 坏掉的 json');
    renderAuth();
    await waitFor(() => expect(read('loading')).toBe('false'));

    expect(read('user')).toBe('null');
    expect(localStorage.getItem('authToken')).toBeNull();
  });
});

describe('boot：同域模式向后端问一次当前用户', () => {
  it('拿到用户则水合（不需要 token）', async () => {
    localAuthMode = false;
    getCurrentUser.mockResolvedValue({
      success: true,
      data: { id: 1, email: 'c@d.e', name: 'n', role: 'ADMIN' },
    });
    renderAuth();
    await waitFor(() => expect(read('loading')).toBe('false'));

    expect(read('user')).toBe('c@d.e');
    expect(read('authenticated')).toBe('true');
    expect(read('admin')).toBe('true');
  });

  it('后端抛错（会话过期）时保持登出，而不是把页面卡在 loading', async () => {
    localAuthMode = false;
    getCurrentUser.mockRejectedValue(new Error('401'));
    renderAuth();
    await waitFor(() => expect(read('loading')).toBe('false'));

    expect(read('user')).toBe('null');
    expect(read('authenticated')).toBe('false');
  });
});

describe('checkAuth / logout', () => {
  it('checkAuth 未登录时是 no-op（不该白打一次接口）', async () => {
    localAuthMode = false;
    renderAuth();
    await waitFor(() => expect(read('loading')).toBe('false'));
    getCurrentUser.mockClear();

    act(() => screen.getByText('checkAuth').click());

    expect(getCurrentUser).not.toHaveBeenCalled();
  });

  it('checkAuth 在已登录时会重新确认', async () => {
    getCurrentUser.mockResolvedValue({
      success: true,
      data: { id: 1, email: 'a@b.c', name: 'n', role: 'ADMIN' },
    });
    renderAuth();
    await waitFor(() => expect(read('loading')).toBe('false'));
    act(() => screen.getByText('login-tok').click());
    getCurrentUser.mockClear();

    await act(async () => screen.getByText('checkAuth').click());

    expect(getCurrentUser).toHaveBeenCalledTimes(1);
  });

  it('logout 调后端并清空会话（两种模式都清）', async () => {
    renderAuth();
    await waitFor(() => expect(read('loading')).toBe('false'));
    act(() => screen.getByText('login-tok').click());
    expect(read('authenticated')).toBe('true');

    await act(async () => screen.getByText('logout').click());

    expect(logoutApi).toHaveBeenCalledTimes(1);
    expect(read('authenticated')).toBe('false');
    expect(read('user')).toBe('null');
    expect(localStorage.getItem('authToken')).toBeNull();
    expect(localStorage.getItem('authUser')).toBeNull();
  });

  it('收到 401 广播 → 清空会话（长驻标签页不用手动刷新才会被踢回登录）', async () => {
    renderAuth();
    await waitFor(() => expect(read('loading')).toBe('false'));
    act(() => screen.getByText('login-tok').click());
    expect(read('authenticated')).toBe('true');

    act(() => { window.dispatchEvent(new Event('kv:unauthorized')); });

    expect(read('authenticated')).toBe('false');
    expect(read('user')).toBe('null');
    expect(localStorage.getItem('authToken')).toBeNull();
  });

  it('后端 logout 失败也要本地清干净（不能因为网络问题退不出去）', async () => {
    renderAuth();
    await waitFor(() => expect(read('loading')).toBe('false'));
    act(() => screen.getByText('login-tok').click());
    logoutApi.mockRejectedValue(new Error('network down'));

    await act(async () => screen.getByText('logout').click());

    expect(read('authenticated')).toBe('false');
    expect(localStorage.getItem('authToken')).toBeNull();
  });
});
