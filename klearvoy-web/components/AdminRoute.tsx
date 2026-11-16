'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';

/** 只接受站内后台路径，避免把登录回跳做成开放重定向。 */
export function adminLoginHref(pathname: string | null): string {
  if (!pathname || pathname === '/admin' || !pathname.startsWith('/admin') || pathname.startsWith('/admin/login')) {
    return '/admin/login';
  }
  return `/admin/login?next=${encodeURIComponent(pathname)}`;
}

interface AdminRouteProps {
  children: React.ReactNode;
}

export default function AdminRoute({ children }: AdminRouteProps) {
  const { isAuthenticated, isAdmin, isLoading, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    /* 必须先等 isLoading 落地再判定。
       React 的 effect 是**子先父后**：本组件的 effect 会跑在 AuthProvider 读
       localStorage（本地跨端口）或向后端查当前用户（生产 Cookie）**之前**，
       那一瞬间 isAuthenticated 必然是 false。不等的后果是**硬刷新任何后台页
       都会被踢回 /admin/login**，哪怕会话完全有效——生产还要等一次网络请求，更容易撞上。 */
    if (isLoading) return;
    if (!isAuthenticated) {
      router.push(adminLoginHref(pathname));
    } else if (!isAdmin) {
      router.push('/');
    }
  }, [isLoading, isAuthenticated, isAdmin, pathname, router]);

  // 水合期间显示 spinner（此时还不知道是否已登录，不能当成"未登录"处理）
  if (isLoading || !isAuthenticated) {
    return (
      <div className="admin-dark flex min-h-dvh items-center justify-center" style={{ background: 'var(--surface)' }}>
        <p style={{ color: 'var(--muted)' }}>正在验证权限...</p>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="admin-dark flex min-h-dvh items-center justify-center px-6" style={{ background: 'var(--surface)' }}>
        <div className="admin-paper w-full max-w-md px-6 py-8 text-center">
          <p className="admin-eyebrow">工作台</p>
          <h1 className="m-0 text-h3">权限不足</h1>
          <p className="mt-2 text-sm" style={{ color: 'var(--muted)' }}>这个账号不能进入管理后台。</p>
          <button type="button" onClick={logout} className="admin-btn-danger mt-6 cursor-pointer">
            退出登录
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
