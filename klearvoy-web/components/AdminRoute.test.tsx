// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { AuthProvider } from '@/lib/auth';
import AdminRoute from './AdminRoute';

/**
 * 后台鉴权的**水合时序**守卫（OP-80）。
 *
 * <p>OP-80 的缺陷不是"判错了"，而是"判早了"：React 的 effect 是**子先父后**，`AdminRoute`
 * 的 effect 会跑在 `AuthProvider` 的 effect 之前。生产走 httpOnly Cookie 时，父组件得先向后端
 * 查一次当前用户才知道会话有没有效，而那个窗口里 `isAuthenticated` 必然是 `false`——于是硬刷新
 * 任何后台页都会被踢回 `/login`，哪怕会话完全有效。修法是让判定**等 `isLoading` 落地**。
 *
 * <p>为什么这条测试必须挂**真实的 `AuthProvider`**、而不是 mock 一个 `useAuth` 返回
 * `{ isLoading: true }`：把 `isLoading` 当成一个可以随手传的入参，就正好绕开了要锁的东西——
 * "谁先跑"。这里用 `deferred` 把"还在等后端"变成一个**可观察的真实状态**，断言的是那一刻
 * **一次跳转都没发生**，而不是"没跳去某个地址"。
 *
 * <p>两条反证不能省：只断言"不许踢人"的话，一个干脆不做判定的实现也能通过。所以另配
 * "会话确实无效 → 必须 push('/admin/login?next=…')"与"已登录但不是管理员 → 必须 push('/')"。
 *
 * <p>`isLocalAuthMode` 默认给 `false`（生产同域 Cookie）——OP-80 就是在这条路径上炸的；本地跨端口
 * 那条同步恢复的路径另有单独用例，两条分支都不能只靠另一条来代表。
 */

const mocks = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() },
  isLocalAuthMode: vi.fn(() => false),
  apiClient: { getCurrentUser: vi.fn(), logout: vi.fn() },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => mocks.router,
  usePathname: () => '/admin/products',
}));
vi.mock('@/lib/api', () => ({
  isLocalAuthMode: mocks.isLocalAuthMode,
  apiClient: mocks.apiClient,
  // KV-41：真实 AuthProvider 会 import 它做 401 监听；mock 必须提供同名导出。
  UNAUTHORIZED_EVENT: 'kv:unauthorized',
}));

const ADMIN = { id: 1, email: 'admin@klearvoy.test', name: '管理员', role: 'ADMIN' };
const PLAIN_USER = { id: 2, email: 'user@klearvoy.test', name: '普通用户', role: 'USER' };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderAdmin() {
  return render(
    <AuthProvider>
      <AdminRoute>
        <div>后台内容</div>
      </AdminRoute>
    </AuthProvider>,
  );
}

describe('AdminRoute 水合时序（OP-80）', () => {
  // vitest 没开 globals，RTL 的自动 cleanup 不会生效；不清会串场。
  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
    localStorage.clear();
  });

  beforeEach(() => {
    mocks.isLocalAuthMode.mockReturnValue(false);
    // 默认给一个**永不返回**的请求：哪个用例忘了设定，就会停在"正在验证权限"上，
    // 于是断言会明确地红，而不是静默地退化成"未登录"。
    mocks.apiClient.getCurrentUser.mockReturnValue(new Promise(() => {}));
    mocks.apiClient.logout.mockResolvedValue(undefined);
  });

  it('还在等后端返回当前用户时：不判定为未登录，一次跳转都不发生', () => {
    const boot = deferred<{ success: boolean; data: typeof ADMIN }>();
    mocks.apiClient.getCurrentUser.mockReturnValue(boot.promise);

    renderAdmin();

    // 这就是 OP-80 的回归点：此刻 isAuthenticated 还是 false，但**不能**当成未登录处理
    expect(mocks.router.push).not.toHaveBeenCalled();
    // 期间给的是"正在验证权限"，既不是后台内容、也不是被踢走的登录页
    expect(screen.getByText('正在验证权限...')).toBeTruthy();
    expect(screen.queryByText('后台内容')).toBeNull();
  });

  it('后端确认会话有效后放行，且全程没有跳转（修复前这里会跳去 /login）', async () => {
    const boot = deferred<{ success: boolean; data: typeof ADMIN }>();
    mocks.apiClient.getCurrentUser.mockReturnValue(boot.promise);
    renderAdmin();

    await act(async () => {
      boot.resolve({ success: true, data: ADMIN });
    });

    expect(mocks.router.push).not.toHaveBeenCalled();
    expect(screen.getByText('后台内容')).toBeTruthy();
    expect(screen.queryByText('正在验证权限...')).toBeNull();
  });

  it('反证：会话确实无效时必须踢回 /admin/login（否则"干脆不判定"也能骗过上面两条）', async () => {
    const boot = deferred<never>();
    mocks.apiClient.getCurrentUser.mockReturnValue(boot.promise);
    renderAdmin();

    await act(async () => {
      boot.reject(new Error('401'));
    });

    expect(mocks.router.push).toHaveBeenCalledWith('/admin/login?next=%2Fadmin%2Fproducts');
    expect(screen.queryByText('后台内容')).toBeNull();
  });

  it('反证：已登录但不是管理员时踢回首页，而不是留在后台', async () => {
    const boot = deferred<{ success: boolean; data: typeof PLAIN_USER }>();
    mocks.apiClient.getCurrentUser.mockReturnValue(boot.promise);
    renderAdmin();

    await act(async () => {
      boot.resolve({ success: true, data: PLAIN_USER });
    });

    expect(mocks.router.push).toHaveBeenCalledWith('/');
    expect(mocks.router.push).not.toHaveBeenCalledWith('/admin/login');
    expect(screen.getByText('权限不足')).toBeTruthy();
    expect(screen.queryByText('后台内容')).toBeNull();
  });

  it('本地跨端口模式：凭证从 localStorage 同步恢复，同样不该被踢走', () => {
    mocks.isLocalAuthMode.mockReturnValue(true);
    localStorage.setItem('authToken', 'dev-token');
    localStorage.setItem('authUser', JSON.stringify(ADMIN));
    mocks.apiClient.getCurrentUser.mockRejectedValue(new Error('本地模式不该查后端'));

    renderAdmin();

    expect(mocks.router.push).not.toHaveBeenCalled();
    expect(screen.getByText('后台内容')).toBeTruthy();
  });
});
