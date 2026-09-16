'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth';
import AdminRoute from '@/components/AdminRoute';
import AdminSidebar from '@/components/admin/Sidebar';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const { user, logout } = useAuth();

  return (
    <AdminRoute>
      <div className="admin-dark min-h-dvh flex">
        {/* Desktop sidebar — in flex flow, doesn't cover content */}
        <div className="hidden lg:block shrink-0">
          <AdminSidebar isOpen={true} onClose={() => {}} />
        </div>

        {/* Mobile sidebar — fixed overlay */}
        {sidebarOpen && (
          <>
            <div className="drawer-overlay lg:hidden" onClick={() => setSidebarOpen(false)} />
            <div className="fixed top-0 start-0 h-full z-50 lg:hidden">
              <AdminSidebar isOpen={true} onClose={() => setSidebarOpen(false)} />
            </div>
          </>
        )}

        {/* Main area */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Top bar */}
          <header className="sticky top-0 z-40 flex items-center h-14 px-4 shrink-0"
            style={{ background: 'var(--admin-bg)', borderBottom: '1px solid var(--admin-border)' }}>
            {/* Hamburger — mobile only */}
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-2xl transition-colors cursor-pointer -ms-1 me-2"
              style={{ color: 'var(--admin-text-secondary)' }}>
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>

            <div className="flex-1" />

            {/* User info */}
            <div className="flex items-center gap-3">
              <Link href="/" className="hidden sm:inline-flex text-xs px-3 py-1.5 rounded-2xl transition-colors"
                style={{ color: 'var(--admin-text-muted)' }}
                onMouseEnter={e => { e.currentTarget.style.background = 'var(--admin-bg-hover)'; }}
                onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
                返回网站
              </Link>
              <div className="hidden sm:block text-end">
                <p className="text-sm font-medium leading-tight" style={{ color: 'var(--admin-text)' }}>{user?.name || '管理员'}</p>
                <p className="text-xs" style={{ color: 'var(--admin-text-muted)' }}>{user?.role === 'ADMIN' ? '管理员' : '用户'}</p>
              </div>
              <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0"
                style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text)' }}>
                {(user?.name || 'A')[0].toUpperCase()}
              </div>
              <button onClick={() => setConfirmLogout(true)}
                className="text-xs px-3 py-1.5 rounded-2xl transition-colors cursor-pointer hidden sm:inline-flex"
                style={{ color: 'var(--admin-text-muted)' }}
                onMouseEnter={e => { e.currentTarget.style.background = 'var(--admin-bg-hover)'; }}
                onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
                退出
              </button>
            </div>
          </header>

          {/* Page content */}
          <main className="flex-1 p-4 md:p-6 lg:p-8 animate-pageEnter max-w-[1440px] w-full">
            {children}
          </main>
        </div>

        {/* Logout confirm modal */}
        {confirmLogout && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center" style={{ background: 'rgba(0,0,0,0.4)', backdropFilter: 'blur(2px)' }}>
            <div className="admin-card p-6 max-w-sm w-full mx-4 animate-pageEnter">
              <h3 className="text-lg font-semibold mb-2" style={{ color: 'var(--admin-text)' }}>确认退出</h3>
              <p className="text-sm mb-6" style={{ color: 'var(--admin-text-secondary)' }}>确定要退出登录吗？</p>
              <div className="flex justify-end gap-3">
                <button onClick={() => setConfirmLogout(false)}
                  className="px-4 py-2 text-sm rounded-2xl transition-colors cursor-pointer"
                  style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>
                  取消
                </button>
                <button onClick={() => { logout(); window.location.href = '/'; }}
                  className="px-4 py-2 text-sm font-medium rounded-2xl transition-colors cursor-pointer"
                  style={{ background: '#ef4444', color: '#fff' }}>
                  确认退出
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminRoute>
  );
}
