import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { adminFetch, CONTACT_STATUS_LABELS, type AdminUser } from './adminApi';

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

export interface NavFilter {
  status?: string;
  deleted?: string;
  pending?: boolean;
  editId?: string;
  openCreate?: boolean;
  openContactId?: string;
  ts?: number;
}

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

interface CmdItem {
  key: string;
  label: string;
  sub: string;
  icon: string;
  run: () => void;
}

interface Props {
  active: AdminTab;
  onSelect: (tab: AdminTab, filter?: NavFilter) => void;
  user: AdminUser;
  pendingContacts: number;
  onLogout: () => void;
  children: ComponentChildren;
}

export default function AdminShell({
  active,
  onSelect,
  user,
  pendingContacts,
  onLogout,
  children,
}: Props) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [cmdIndex, setCmdIndex] = useState(0);
  const [remoteProducts, setRemoteProducts] = useState<any[]>([]);
  const [remoteContacts, setRemoteContacts] = useState<any[]>([]);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const searchTimer = useRef<number | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
        setCmdIndex(0);
        return;
      }
      if (e.key === '/' && !cmdOpen && !confirmLogout) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
          const inp = document.querySelector<HTMLInputElement>('[data-admin-search]');
          if (inp) {
            e.preventDefault();
            inp.focus();
          }
        }
      }
      if (e.key === 'Escape') {
        setCmdOpen(false);
        setConfirmLogout(false);
        setDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cmdOpen, confirmLogout]);

  useEffect(() => {
    if (!cmdOpen) {
      setRemoteProducts([]);
      setRemoteContacts([]);
      return;
    }
    const q = cmdQuery.trim();
    if (!q) {
      setRemoteProducts([]);
      setRemoteContacts([]);
      return;
    }
    let cancelled = false;
    if (searchTimer.current) window.clearTimeout(searchTimer.current);
    searchTimer.current = window.setTimeout(() => {
      const qs = encodeURIComponent(q);
      Promise.all([
        adminFetch(`/api/klearvoy/admin/products?q=${qs}&size=5`).catch(() => ({ items: [] })),
        adminFetch(`/api/klearvoy/admin/contacts?q=${qs}&size=5`).catch(() => ({ items: [] })),
      ]).then(([pRes, cRes]) => {
        if (cancelled) return;
        setRemoteProducts(pRes.items || []);
        setRemoteContacts(cRes.items || []);
        setCmdIndex(0);
      });
    }, 220);
    return () => {
      cancelled = true;
      if (searchTimer.current) window.clearTimeout(searchTimer.current);
    };
  }, [cmdOpen, cmdQuery]);

  const qLower = cmdQuery.trim().toLowerCase();
  const cmdItems: CmdItem[] = [
    ...MENU_GROUPS.flatMap((g) =>
      g.items
        .filter((it) => !qLower || `${g.label} ${it.label} ${it.id}`.toLowerCase().includes(qLower))
        .map((it) => ({
          key: `tab-${it.id}`,
          label: it.label,
          sub: g.label,
          icon: it.icon,
          run: () => onSelect(it.id),
        })),
    ),
    ...remoteProducts.map((p) => ({
      key: `prod-${p.id}`,
      label: `${p.company_code} · ${p.i18n?.zh?.name || p.i18n?.en?.name || ''}`,
      sub: '产品',
      icon: '◫',
      run: () => onSelect('products', { editId: p.id }),
    })),
    ...remoteContacts.map((c) => ({
      key: `cnt-${c.id}`,
      label: `${c.name} · ${c.subject || c.email}`,
      sub: `询盘 · ${CONTACT_STATUS_LABELS[c.status] || c.status}`,
      icon: '✉',
      run: () => onSelect('contacts', { openContactId: c.id }),
    })),
  ];

  const handleCmdKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCmdIndex((i) => (cmdItems.length ? (i + 1) % cmdItems.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCmdIndex((i) => (cmdItems.length ? (i - 1 + cmdItems.length) % cmdItems.length : 0));
    } else if (e.key === 'Enter' && cmdItems[cmdIndex]) {
      e.preventDefault();
      cmdItems[cmdIndex]!.run();
      setCmdOpen(false);
      setCmdQuery('');
    }
  };

  const sidebarContent = (
    <aside class="admin-sidebar">
      <div class="admin-brand-block">
        <div class="admin-mark" aria-hidden="true"></div>
        <div>
          <p class="admin-brand">青砚</p>
          <p class="admin-brand-sub">企业管理工作台</p>
        </div>
      </div>

      <button type="button" class="admin-side-search" onClick={() => setCmdOpen(true)}>
        <span>⌕</span>
        <span class="label">搜索模块 / 产品 / 询盘</span>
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

      <div style="padding:8px 10px;display:flex;justify-content:space-between;font-size:11px;color:var(--muted)">
        <a href="/zh/" target="_blank" rel="noreferrer" class="hover:text-[var(--accent-deep)]">前台预览</a>
        <a href="/_/" target="_blank" rel="noreferrer" class="hover:text-[var(--accent-deep)]">底层数据库管理</a>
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
          <strong style="font-size:14px">青砚 · 企业管理工作台</strong>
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
                onKeyDown={handleCmdKey as any}
                onInput={(e) => {
                  setCmdQuery((e.target as HTMLInputElement).value);
                  setCmdIndex(0);
                }}
                placeholder="输入模块、产品编码/名称、询盘姓名或邮箱..."
              />
              <span class="admin-kbd">关闭</span>
            </div>
            <div class="admin-cmd-results">
              {cmdItems.map((item, idx) => (
                <button
                  key={item.key}
                  type="button"
                  class="admin-cmd-item"
                  style={idx === cmdIndex ? 'background:var(--accent-soft);color:var(--accent-deep)' : undefined}
                  onMouseEnter={() => setCmdIndex(idx)}
                  onClick={() => {
                    item.run();
                    setCmdOpen(false);
                    setCmdQuery('');
                  }}
                >
                  <span>{item.icon} {item.label}</span>
                  <span style="font-size:11px;color:var(--muted)">{item.sub}</span>
                </button>
              ))}
              {cmdItems.length === 0 && (
                <div style="padding:20px;text-align:center;color:var(--muted);font-size:13px">未找到匹配结果</div>
              )}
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
