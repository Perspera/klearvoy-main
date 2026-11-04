'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth';
import AdminRoute from '@/components/AdminRoute';
import AdminSidebar from '@/components/admin/Sidebar';
import { Menu } from '@/components/icons';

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
              type="button"
              aria-label="打开导航"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden inline-flex min-h-11 min-w-11 items-center justify-center rounded-2xl transition-colors cursor-pointer -ms-1 me-1"
              style={{ color: 'var(--admin-text-secondary)' }}>
              <Menu size={20} />
            </button>

            <div className="flex-1" />

            {/* 账号与退出在窄屏也常显。以前 `hidden sm:` 把它们藏掉，手机上只能看到头像。 */}
            <div className="flex min-w-0 items-center gap-2 sm:gap-3">
              <Link href="/" className="hidden sm:inline-flex text-xs px-3 py-1.5 rounded-2xl transition-colors hover:bg-[var(--admin-bg-hover)]"
                style={{ color: 'var(--admin-text-muted)' }}>
                返回网站
              </Link>
              <div className="min-w-0 text-end">
                <p className="max-w-[7.5rem] truncate text-sm font-medium leading-tight sm:max-w-[12rem]" style={{ color: 'var(--admin-text)' }}>{user?.name || '管理员'}</p>
                <p className="hidden truncate text-xs sm:block" style={{ color: 'var(--admin-text-muted)' }}>{user?.role === 'ADMIN' ? '管理员' : '用户'}</p>
              </div>
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold"
                style={{ background: 'var(--accent-soft)', color: 'var(--accent-deep)' }}
                aria-hidden>
                {(user?.name?.[0] ?? 'A').toUpperCase()}
              </div>
              <button
                type="button"
                onClick={() => setConfirmLogout(true)}
                className="inline-flex min-h-11 shrink-0 items-center rounded-2xl px-3 text-xs font-medium cursor-pointer"
                style={{ color: 'var(--admin-text)', background: 'var(--admin-bg-card)', border: '1px solid var(--admin-border)' }}>
                退出
              </button>
            </div>
          </header>

          {/* Page content */}
          <main className="flex-1 p-shell lg:p-shell-lg animate-pageEnter max-w-[1440px] w-full">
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
                {/* B4：先等 logout() 把会话清理完（清 token / 调登出接口）再跳转。
                    旧写法不 await：跳转可能在清理途中发生，留下未撤销的本地凭据。 */}
                <button onClick={async () => { await logout(); window.location.href = '/'; }}
                  className="px-4 py-2 text-sm font-medium rounded-2xl transition-colors cursor-pointer"
                  style={{ background: 'var(--danger)', color: '#fff' }}>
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
