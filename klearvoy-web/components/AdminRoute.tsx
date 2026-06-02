'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';

interface AdminRouteProps {
  children: React.ReactNode;
}

export default function AdminRoute({ children }: AdminRouteProps) {
  const { user, isAuthenticated, isAdmin, logout } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isAuthenticated) {
      router.push('/login');
    } else if (!isAdmin) {
      router.push('/');
    }
  }, [isAuthenticated, isAdmin, router]);

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--admin-bg)' }}>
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
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--admin-bg)' }}>
        <div className="text-center">
          <h2 className="text-2xl font-heading font-bold mb-4" style={{ color: 'var(--admin-text)' }}>权限不足</h2>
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
