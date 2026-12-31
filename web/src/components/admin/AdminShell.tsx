import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { AdminUser } from './adminApi';

export type AdminTab =
  | 'dashboard'
  | 'products'
  | 'files'
  | 'cases'
  | 'news'
  | 'contacts'
  | 'translations'
  | 'users'
  | 'dict'
  | 'logs'
  | 'settings';

export const MENU_GROUPS: { label: string; items: { id: AdminTab; label: string; badge?: boolean; icon: string }[] }[] = [
  {
    label: '内容',
    items: [
      { id: 'dashboard', label: '总览', icon: '⌂' },
      { id: 'products', label: '产品', icon: '◫' },
      { id: 'files', label: '文件', icon: '▤' },
      { id: 'cases', label: '案例', icon: '◈' },
      { id: 'news', label: '新闻', icon: '◩' },
    ],
  },
  {
    label: '运营',
    items: [
      { id: 'contacts', label: '联系', badge: true, icon: '✉' },
      { id: 'translations', label: '翻译', icon: '◎' },
      { id: 'users', label: '用户', icon: '◉' },
    ],
  },
  {
    label: '系统',
    items: [
      { id: 'dict', label: '字典', icon: '⛃' },
      { id: 'logs', label: '日志', icon: '◷' },
      { id: 'settings', label: '设置', icon: '⚙' },
    ],
  },
];

interface Props {
  active: AdminTab;
  onSelect: (tab: AdminTab) => void;
  user: AdminUser;
  pendingContacts: number;
  onLogout: () => void;
  onPublish: () => void;
  publishing: boolean;
  children: ComponentChildren;
}

export default function AdminShell({
  active,
  onSelect,
  user,
  pendingContacts,
  onLogout,
  onPublish,
  publishing,
  children,
}: Props) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [confirmLogout, setConfirmLogout] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
      if (e.key === 'Escape') {
        setCmdOpen(false);
        setConfirmLogout(false);
        setDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const allItems = MENU_GROUPS.flatMap((g) => g.items.map((it) => ({ ...it, group: g.label })));
  const filteredCmd = allItems.filter((it) =>
    `${it.group} ${it.label} ${it.id}`.toLowerCase().includes(cmdQuery.trim().toLowerCase()),
  );

  const sidebarContent = (
    <aside class="admin-sidebar">
      <div class="admin-brand-block">
        <div class="admin-mark" aria-hidden="true"></div>
        <div>
          <p class="admin-brand">青砚</p>
          <p class="admin-brand-sub">Klearvoy 工作台</p>
        </div>
      </div>

      <button type="button" class="admin-side-search" onClick={() => setCmdOpen(true)}>
        <span>⌕</span>
        <span class="label">快速查找</span>
        <span class="admin-kbd">⌘K</span>
      </button>

      <nav aria-label="后台导航" class="admin-nav">
        {MENU_GROUPS.map((group, gi) => (
          <div key={group.label} class={gi > 0 ? 'admin-nav-group' : undefined}>
            <p class="admin-side-label">{group.label}</p>
            <ul>
              {group.items.map((item) => {
                const isCur = active === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelect(item.id);
                        setDrawerOpen(false);
                      }}
                      aria-current={isCur ? 'page' : undefined}
                      class={`admin-nav-link ${isCur ? 'admin-nav-current' : ''}`}
                    >
                      <span aria-hidden="true">{item.icon}</span>
                      <span>{item.label}</span>
                      {item.badge && pendingContacts > 0 && (
                        <span class="admin-nav-badge">{pendingContacts}</span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div style="padding:8px 4px;display:flex;flex-direction:column;gap:6px;">
        <button
          type="button"
          class="admin-btn-primary"
          style="width:100%;font-size:12px"
          disabled={publishing}
          onClick={onPublish}
        >
          {publishing ? '正在触发发布...' : '发布前台静态站'}
        </button>
        <div style="display:flex;justify-content:space-between;padding:0 6px;font-size:11px;color:var(--muted)">
          <a href="/zh/" target="_blank" rel="noreferrer" class="hover:text-[var(--accent-deep)]">前台预览</a>
          <a href="/_/" target="_blank" rel="noreferrer" class="hover:text-[var(--accent-deep)]">PocketBase 底层</a>
        </div>
      </div>

      <div class="admin-side-foot">
        <span class="admin-avatar" aria-hidden="true">
          {(user.name || user.email || 'A')[0]!.toUpperCase()}
        </span>
        <div class="admin-side-who">
          <strong>{user.name || '管理员'}</strong>
          <span>{user.role === 'ADMIN' ? '管理员' : '用户'}</span>
        </div>
        <button type="button" onClick={() => setConfirmLogout(true)}>退出</button>
      </div>
    </aside>
  );

  return (
    <div class="admin-shell">
      <div class="admin-shell-dock hidden lg:block">{sidebarContent}</div>

      {drawerOpen && (
        <div class="fixed inset-0 z-50 lg:hidden">
          <div class="absolute inset-0 bg-black/25" onClick={() => setDrawerOpen(false)} />
          <div class="relative h-full w-64 bg-[var(--admin-sidebar)] shadow-xl">{sidebarContent}</div>
        </div>
      )}

      <div class="admin-shell-main">
        <header class="admin-topbar">
          <button type="button" class="admin-btn-ghost" onClick={() => setDrawerOpen(true)}>☰</button>
          <strong style="font-size:14px">青砚 · Klearvoy 工作台</strong>
        </header>
        <main style="flex:1;min-width:0">{children}</main>
      </div>

      {cmdOpen && (
        <div class="admin-cmd-root" onClick={() => setCmdOpen(false)}>
          <div class="admin-cmd" onClick={(e) => e.stopPropagation()}>
            <div class="admin-cmd-search">
              <span>⌕</span>
              <input
                autoFocus
                value={cmdQuery}
                onInput={(e) => setCmdQuery((e.target as HTMLInputElement).value)}
                placeholder="输入模块名称跳转（如 产品 / 翻译 / 设置）..."
              />
              <span class="admin-kbd">ESC</span>
            </div>
            <div class="admin-cmd-results">
              {filteredCmd.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  class="admin-cmd-item"
                  onClick={() => {
                    onSelect(item.id);
                    setCmdOpen(false);
                    setCmdQuery('');
                  }}
                >
                  <span>{item.icon} {item.label}</span>
                  <span style="font-size:11px;color:var(--muted)">{item.group}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {confirmLogout && (
        <div class="admin-cmd-root" onClick={() => setConfirmLogout(false)}>
          <div class="admin-cmd" style="max-width:360px" onClick={(e) => e.stopPropagation()}>
            <div style="padding:18px 20px">
              <h3 style="margin:0;font-size:15px">确认退出</h3>
              <p style="margin:8px 0 0;font-size:13px;color:var(--slate)">确定要退出当前管理工作台吗？</p>
            </div>
            <div class="admin-drawer-foot">
              <button type="button" class="admin-btn-ghost" onClick={() => setConfirmLogout(false)}>取消</button>
              <button type="button" class="admin-btn-primary" onClick={onLogout}>确认退出</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
