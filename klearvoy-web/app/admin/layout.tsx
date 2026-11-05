'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { useFocusTrap } from '@/lib/useFocusTrap';
import AdminRoute from '@/components/AdminRoute';
import AdminSidebar from '@/components/admin/Sidebar';
import { Menu, XMark } from '@/components/icons';

const CONTENT_CRUMBS: Record<string, string> = {
  '/admin/products': '产品管理',
  '/admin/cases': '案例管理',
  '/admin/news': '新闻管理',
  '/admin/contacts': '联系表单',
  '/admin/translations': '翻译管理',
  '/admin/files': '文件库',
};

const SYSTEM_CRUMBS: Record<string, string> = {
  '/admin/users': '用户管理',
  '/admin/dict': '字典管理',
  '/admin/settings': '系统设置',
  '/admin/logs': '操作日志',
};

function crumbTrail(pathname: string): { section: string; here: string } {
  if (pathname === '/admin') return { section: '内容', here: '仪表盘' };
  const product = pathname.startsWith('/admin/products');
  if (product && pathname.endsWith('/new')) return { section: '内容', here: '新建产品' };
  if (product && pathname.endsWith('/edit')) return { section: '内容', here: '编辑产品' };
  for (const [href, label] of Object.entries(CONTENT_CRUMBS)) {
    if (pathname === href || pathname.startsWith(`${href}/`)) return { section: '内容', here: label };
  }
  for (const [href, label] of Object.entries(SYSTEM_CRUMBS)) {
    if (pathname === href || pathname.startsWith(`${href}/`)) return { section: '系统', here: label };
  }
  return { section: '后台', here: '管理' };
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const logoutDialogRef = useRef<HTMLDivElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const crumbs = crumbTrail(pathname);

  // 纸面壳保持不变（不改成 AdminDialog，避免点遮罩就能退出）。
  // Escape 与「取消」同一条路；焦点和背景滚动跟其它后台弹层对齐。
  useFocusTrap(logoutDialogRef, confirmLogout);
  useEffect(() => {
    if (!confirmLogout) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setConfirmLogout(false);
    };
    document.addEventListener('keydown', onKeyDown);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previous;
    };
  }, [confirmLogout]);

  // 窄屏抽屉盖住顶栏和主区。陷阱只包住抽屉；关闭按钮必须在里面，否则键盘关不掉。
  // Escape 关掉后，useFocusTrap 把焦点还给「打开导航」。桌面侧栏不走这条路径。
  useFocusTrap(drawerRef, sidebarOpen);
  useEffect(() => {
    if (!sidebarOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSidebarOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previous;
    };
  }, [sidebarOpen]);

  // 后台文案是中文，根布局却按 language cookie 写 <html lang/dir>。
  // ar/he 时逻辑属性会把整页镜像。壳挂载期间锁成中文 LTR，离开时还原进入前的值。
  // 不改 cookie，公开页仍由根布局和 Providers 负责。
  // 子 effect 先于 Providers：父级会按 cookie 再写一次 dir，微任务排到那一次之后再锁。
  useEffect(() => {
    const root = document.documentElement;
    const previousLang = root.lang;
    const previousDir = root.dir;
    let active = true;
    const lockChineseLtr = () => {
      root.lang = 'zh';
      root.dir = 'ltr';
    };
    lockChineseLtr();
    queueMicrotask(() => {
      if (active) lockChineseLtr();
    });
    return () => {
      active = false;
      root.lang = previousLang;
      root.dir = previousDir;
    };
  }, []);

  return (
    <AdminRoute>
      <div className="admin-dark admin-shell flex min-h-dvh">
        {/* 公开页的跳转链接在 /admin 被拿掉。侧栏在主区前面，键盘要从这里跳过整列。
            样式用 globals.css 的 .skip-link，不另写焦点样式。
            id 只挂在这层 main 上，离开后台随壳卸载，不留在公开页节点上。 */}
        <a
          href="#admin-main"
          className="skip-link rounded-2xl bg-white px-4 py-2 text-sm font-medium text-zinc-900 shadow-lg"
        >
          跳到主要内容
        </a>
        {/* 桌面侧栏在文档流里，和主区贴成同一层壳 */}
        <div className="admin-shell-dock hidden lg:block">
          <AdminSidebar isOpen={true} onClose={() => {}} />
        </div>

        {/* 窄屏侧栏盖在内容上 */}
        {sidebarOpen && (
          <>
            <div className="drawer-overlay lg:hidden" onClick={() => setSidebarOpen(false)} />
            <div
              id="admin-nav-drawer"
              ref={drawerRef}
              role="dialog"
              aria-modal="true"
              aria-label="后台导航"
              tabIndex={-1}
              className="admin-shell-drawer fixed top-0 start-0 z-50 h-full lg:hidden">
              <button
                type="button"
                aria-label="关闭导航"
                onClick={() => setSidebarOpen(false)}
                className="absolute end-3 top-3 z-10 inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-2xl"
                style={{ color: 'var(--slate)', border: '1px solid var(--border)', background: 'var(--surface-raised)' }}>
                <XMark size={20} />
              </button>
              <AdminSidebar isOpen={true} onClose={() => setSidebarOpen(false)} />
            </div>
          </>
        )}

        <div className="admin-shell-main flex min-w-0 flex-1 flex-col">
          <header className="admin-topbar sticky top-0 z-40 shrink-0">
            <button
              type="button"
              aria-label="打开导航"
              aria-expanded={sidebarOpen}
              aria-controls="admin-nav-drawer"
              onClick={() => setSidebarOpen(true)}
              className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-2xl lg:hidden"
              style={{ color: 'var(--slate)', border: '1px solid var(--border)', background: 'var(--surface-raised)' }}>
              <Menu size={20} />
            </button>

            <nav className="admin-crumbs" aria-label="面包屑">
              <Link href="/admin">首页</Link>
              <span aria-hidden>/</span>
              <span>{crumbs.section}</span>
              <span aria-hidden>/</span>
              <span className="here truncate">{crumbs.here}</span>
            </nav>

            {/* 账号与退出在窄屏也常显。以前 `hidden sm:` 把它们藏掉，手机上只能看到头像。 */}
            <div className="flex min-w-0 items-center gap-2 sm:gap-3">
              <span className="admin-avatar" aria-hidden>
                {(user?.name?.[0] ?? 'A').toUpperCase()}
              </span>
              <div className="min-w-0">
                <p className="max-w-[7.5rem] truncate text-sm font-medium leading-tight sm:max-w-[12rem]" style={{ color: 'var(--ink)' }}>{user?.name || '管理员'}</p>
                <p className="hidden truncate text-xs sm:block" style={{ color: 'var(--muted)' }}>{user?.role === 'ADMIN' ? '管理员' : '用户'}</p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmLogout(true)}
                className="admin-logout shrink-0 cursor-pointer text-xs font-medium">
                退出
              </button>
            </div>
          </header>

          <main id="admin-main" tabIndex={-1} className="w-full max-w-7xl flex-1 animate-pageEnter p-shell lg:p-shell-lg">
            {children}
          </main>
        </div>

        {/* Logout confirm modal. 纸面与主/次按钮跟产品表单、设置页同一套；
            点遮罩不关闭，确认仍先 await logout() 再跳转。 */}
        {confirmLogout && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center" style={{ background: 'rgba(0,0,0,0.4)', backdropFilter: 'blur(2px)' }}>
            <div
              ref={logoutDialogRef}
              tabIndex={-1}
              className="admin-paper mx-4 w-full max-w-sm animate-pageEnter"
              role="dialog"
              aria-modal="true"
              aria-labelledby="admin-logout-title">
              <div className="px-4 py-5">
                <h2 id="admin-logout-title" className="m-0 text-sm font-semibold" style={{ color: 'var(--ink)' }}>确认退出</h2>
                <p className="mt-2 text-body-sm" style={{ color: 'var(--slate)' }}>确定要退出登录吗？</p>
              </div>
              <div className="admin-sheet-bar">
                <button
                  type="button"
                  onClick={() => setConfirmLogout(false)}
                  className="admin-btn-ghost cursor-pointer text-sm">
                  取消
                </button>
                {/* B4：先等 logout() 把会话清理完（清 token / 调登出接口）再跳转。
                    旧写法不 await：跳转可能在清理途中发生，留下未撤销的本地凭据。 */}
                <button
                  type="button"
                  onClick={async () => { await logout(); window.location.href = '/'; }}
                  className="admin-btn-primary cursor-pointer text-sm">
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
