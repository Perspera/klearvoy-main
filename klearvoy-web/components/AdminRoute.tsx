'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';

interface AdminRouteProps {
  children: React.ReactNode;
}

export default function AdminRoute({ children }: AdminRouteProps) {
  const { user, isAuthenticated, isAdmin, isLoading, logout } = useAuth();
  const router = useRouter();

  useEffect(() => {
    /* 必须先等 isLoading 落地再判定。
       React 的 effect 是**子先父后**：本组件的 effect 会跑在 AuthProvider 读
       localStorage（本地跨端口）或向后端查当前用户（生产 Cookie）**之前**，
       那一瞬间 isAuthenticated 必然是 false。不等的后果是**硬刷新任何后台页
       都会被踢回 /login**，哪怕会话完全有效——生产还要等一次网络请求，更容易撞上。 */
    if (isLoading) return;
    if (!isAuthenticated) {
      router.push('/login');
    } else if (!isAdmin) {
      router.push('/');
    }
  }, [isLoading, isAuthenticated, isAdmin, router]);

  // 水合期间显示 spinner（此时还不知道是否已登录，不能当成"未登录"处理）
  if (isLoading || !isAuthenticated) {
    return (
      <div className="min-h-dvh flex items-center justify-center" style={{ background: 'var(--admin-bg)' }}>
        <div className="text-center">
          <div
            className="animate-spin rounded-full h-12 w-12 border-b-2 mx-auto mb-4"
            style={{ borderColor: 'var(--admin-cyan)', borderBottomColor: 'transparent' }}
          />
          <p style={{ color: 'var(--admin-text-secondary)' }}>正在验证权限...</p>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="min-h-dvh flex items-center justify-center" style={{ background: 'var(--admin-bg)' }}>
        <div className="text-center">
          <h2 className="text-2xl font-semibold mb-4" style={{ color: 'var(--admin-text)' }}>权限不足</h2>
          <p className="mb-6" style={{ color: 'var(--admin-text-secondary)' }}>您没有权限访问此页面</p>
          <button
            onClick={logout}
            className="px-6 py-3 rounded-full transition-all duration-300 cursor-pointer"
            style={{ background: 'rgba(239,68,68,0.8)', color: '#fff' }}
            onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(239,68,68,1)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(239,68,68,0.8)'; }}
          >
            退出登录
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
