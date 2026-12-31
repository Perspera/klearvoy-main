import { useEffect, useState } from 'preact/hooks';
import { adminFetch, type AdminUser } from './adminApi';
import AdminShell, { type AdminTab } from './AdminShell';
import DashboardView from './DashboardView';
import ProductsView from './ProductsView';
import { ArticleManagerView, FilesView } from './ContentViews';
import { ContactsView, TranslationsView, UsersView } from './OpsViews';
import { DictView, LogsView, SettingsView } from './SystemViews';

const VALID_TABS: AdminTab[] = [
  'dashboard', 'products', 'files', 'cases', 'news',
  'contacts', 'translations', 'users', 'dict', 'logs', 'settings',
];

function tabFromHash(): AdminTab {
  if (typeof window === 'undefined') return 'dashboard';
  const h = window.location.hash.replace('#', '') as AdminTab;
  return VALID_TABS.includes(h) ? h : 'dashboard';
}

export default function AdminWorkbench() {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [tab, setTab] = useState<AdminTab>(tabFromHash);
  const [pendingContacts, setPendingContacts] = useState(0);
  const [toast, setToast] = useState<{ msg: string; err: boolean } | null>(null);
  const [publishing, setPublishing] = useState(false);

  const showToast = (msg: string, err = false) => {
    setToast({ msg, err });
    setTimeout(() => setToast(null), 3200);
  };

  useEffect(() => {
    adminFetch<{ user: AdminUser }>('/api/klearvoy/auth/me')
      .then((res) => {
        if (!res.user || res.user.role !== 'ADMIN') {
          window.location.href = '/admin/login/';
          return;
        }
        setUser(res.user);
        return adminFetch('/api/klearvoy/admin/dashboard/summary').then((s) => {
          setPendingContacts(s.open_contacts ?? 0);
        });
      })
      .catch(() => {
        window.location.href = '/admin/login/';
      });

    const onHash = () => setTab(tabFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  function selectTab(next: AdminTab) {
    setTab(next);
    window.location.hash = next === 'dashboard' ? '' : next;
  }

  async function handleLogout() {
    await fetch('/api/klearvoy/auth/logout', { method: 'POST', credentials: 'include' });
    window.location.href = '/admin/login/';
  }

  async function handlePublish() {
    setPublishing(true);
    try {
      const r = await adminFetch('/api/klearvoy/admin/publish', { method: 'POST' });
      showToast(r.debounced ? `发布防抖中，请 ${r.retry_after_sec} 秒后重试` : '已触发 GitHub Actions 重建前台静态站');
    } catch (e: any) {
      showToast(e.message, true);
    } finally {
      setPublishing(false);
    }
  }

  if (!user) {
    return (
      <div style="display:flex;min-height:100dvh;align-items:center;justify-content:center;color:var(--muted);font-size:14px">
        正在校验管理员会话...
      </div>
    );
  }

  return (
    <AdminShell
      active={tab}
      onSelect={selectTab}
      user={user}
      pendingContacts={pendingContacts}
      onLogout={handleLogout}
      onPublish={handlePublish}
      publishing={publishing}
    >
      {tab === 'dashboard' && (
        <DashboardView
          onNavigate={selectTab}
          onToast={showToast}
          onPublish={handlePublish}
          publishing={publishing}
        />
      )}
      {tab === 'products' && <ProductsView onToast={showToast} />}
      {tab === 'files' && <FilesView onToast={showToast} />}
      {tab === 'cases' && <ArticleManagerView kind="cases" onToast={showToast} />}
      {tab === 'news' && <ArticleManagerView kind="news" onToast={showToast} />}
      {tab === 'contacts' && (
        <ContactsView onToast={showToast} onContactsChanged={setPendingContacts} />
      )}
      {tab === 'translations' && <TranslationsView onToast={showToast} />}
      {tab === 'users' && <UsersView onToast={showToast} />}
      {tab === 'dict' && <DictView onToast={showToast} />}
      {tab === 'logs' && <LogsView onToast={showToast} />}
      {tab === 'settings' && <SettingsView onToast={showToast} />}

      {toast && (
        <div class={`admin-toast ${toast.err ? 'err' : ''}`} role="status">
          {toast.msg}
        </div>
      )}
    </AdminShell>
  );
}
