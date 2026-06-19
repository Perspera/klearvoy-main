'use client';

import { useCallback, useEffect, useState, memo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '@/lib/auth';
import { apiClient, type PageResponse, type ProductResponse, type ContactResponse, type UserResponse } from '@/lib/api';

interface DashboardStats {
  products: { total: number; monthly: number };
  series: number;
  contacts: { total: number; monthly: number };
  users: { total: number; monthly: number };
}
interface RecentItem { label: string; detail: string; time: string; href?: string; }

const statDefs = [
  { key: 'products' as const, label: '产品总数', color: '#2563eb', bg: 'rgba(37,99,235,0.06)' },
  { key: 'contacts' as const, label: '联系表单', color: '#059669', bg: 'rgba(5,150,105,0.06)' },
  { key: 'users' as const, label: '注册用户', color: '#d97706', bg: 'rgba(217,119,6,0.06)' },
  { key: 'series' as const, label: '产品系列', color: '#7c3aed', bg: 'rgba(124,58,237,0.06)' },
];

const StatCard = memo(function StatCard({ def, val, idx }: { def: typeof statDefs[0]; val: { total: number; monthly: number | null }; idx: number }) {
  const total = def.key === 'series' ? val.total : val.total;
  const monthly = val.monthly;
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: idx * 0.06, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      className="admin-card p-6">
      <div className="flex items-center justify-between mb-4">
        <span className="text-xs font-medium tracking-wide uppercase" style={{ color: 'var(--admin-text-muted)' }}>{def.label}</span>
        <div className="w-9 h-9 rounded-2xl flex items-center justify-center" style={{ background: def.bg, color: def.color }}>
          <span className="text-sm font-bold">{total}</span>
        </div>
      </div>
      <p className="text-3xl font-semibold tracking-tight" style={{ color: 'var(--admin-text)' }}>{total}</p>
      <div className="flex items-center gap-1.5 mt-2 h-5">
        {monthly != null && monthly > 0 && (
          <span className="text-xs font-medium" style={{ color: 'var(--admin-green)' }}>+{monthly}</span>
        )}
        <span className="text-xs" style={{ color: 'var(--admin-text-muted)' }}>本月</span>
      </div>
    </motion.div>
  );
});

const RecentList = memo(function RecentList({ title, href, items, color, empty }: { title: string; href: string; items: RecentItem[]; color: string; empty: string }) {
  return (
    <div className="admin-card p-6">
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-sm font-semibold tracking-tight" style={{ color: 'var(--admin-text)' }}>{title}</h2>
        <Link href={href} className="text-xs font-medium transition-colors hover:underline" style={{ color: 'var(--admin-blue)' }}>全部</Link>
      </div>
      {items.length === 0 ? (
        <p className="py-8 text-center text-xs" style={{ color: 'var(--admin-text-muted)' }}>{empty}</p>
      ) : (
        <div className="space-y-0.5">
          <AnimatePresence>
            {items.map((item, i) => (
              <motion.div key={i}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.04 }}>
                {item.href ? (
                  <Link href={item.href}
                    className="flex items-center gap-3 py-2.5 px-3 -mx-3 rounded-xl transition-colors group"
                    onMouseEnter={e => { e.currentTarget.style.background = 'var(--admin-bg-hover)'; }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
                    <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: color }} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium truncate" style={{ color: 'var(--admin-text)' }}>{item.label}</p>
                      <p className="text-xs truncate mt-0.5" style={{ color: 'var(--admin-text-muted)' }}>{item.detail}</p>
                    </div>
                    <span className="text-xs flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" style={{ color: 'var(--admin-text-muted)' }}>{item.time}</span>
                  </Link>
                ) : (
                  <div className="flex items-center gap-3 py-2.5 px-3 -mx-3 rounded-xl transition-colors group"
                    onMouseEnter={e => { e.currentTarget.style.background = 'var(--admin-bg-hover)'; }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
                    <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: color }} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium truncate" style={{ color: 'var(--admin-text)' }}>{item.label}</p>
                      <p className="text-xs truncate mt-0.5" style={{ color: 'var(--admin-text-muted)' }}>{item.detail}</p>
                    </div>
                    <span className="text-xs flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" style={{ color: 'var(--admin-text-muted)' }}>{item.time}</span>
                  </div>
                )}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
});

export default function AdminDashboard() {
  const { user } = useAuth();
  const router = useRouter();
  const [stats, setStats] = useState<DashboardStats>({ products: { total: 0, monthly: 0 }, series: 0, contacts: { total: 0, monthly: 0 }, users: { total: 0, monthly: 0 } });
  const [recentProducts, setRecentProducts] = useState<RecentItem[]>([]);
  const [recentContacts, setRecentContacts] = useState<RecentItem[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchDashboardData = useCallback(async () => {
    try {
      const [productsRes, seriesRes, contactsRes, usersRes] = await Promise.all([
        apiClient.getProducts(0, 1), apiClient.getSeries(), apiClient.getContacts(0, 5), apiClient.getUsers(),
      ]);
      const now = new Date();
      const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      let pt = 0, pm = 0;
      if (productsRes.success && productsRes.data) {
        const pd = productsRes.data as unknown as PageResponse<ProductResponse>;
        pt = pd.totalElements ?? 0;
        if (pt > 0) {
          const ar = await apiClient.getProducts(0, Math.min(pt, 500));
          if (ar.success && ar.data) {
            const all = (ar.data as unknown as PageResponse<ProductResponse>).content ?? [];
            pm = all.filter(p => p.createdAt && new Date(p.createdAt) >= firstDayOfMonth).length;
            setRecentProducts(all.slice(0, 5).map(p => ({
              label: p.nameCn || p.nameEn || p.companyCode || '未命名',
              detail: `${p.seriesName || ''}  ${p.material || ''}`,
              time: p.createdAt ? new Date(p.createdAt).toLocaleDateString('zh-CN') : '-',
              href: `/admin/products/${p.id}/edit`,
            })));
          }
        }
      }
      let sc = 0;
      if (seriesRes.success && seriesRes.data) sc = (seriesRes.data as unknown as Array<{id:number}>).length;
      let ct = 0, cm = 0;
      if (contactsRes.success && contactsRes.data) {
        const c = (contactsRes.data as unknown as PageResponse<ContactResponse>).content ?? [];
        ct = (contactsRes.data as unknown as PageResponse<ContactResponse>).totalElements ?? c.length;
        cm = c.filter(x => x.createdAt && new Date(x.createdAt) >= firstDayOfMonth).length;
        setRecentContacts(c.slice(0, 5).map(x => ({
          label: x.name || x.email || '-', detail: `${x.company || ''}  ${x.subject || ''}`,
          time: x.createdAt ? new Date(x.createdAt).toLocaleDateString('zh-CN') : '-',
        })));
      }
      let ut = 0, um = 0;
      if (usersRes.success && usersRes.data) {
        const u = usersRes.data as UserResponse[];
        ut = u.length; um = u.filter(x => x.createdAt && new Date(x.createdAt) >= firstDayOfMonth).length;
      }
      setStats({ products: { total: pt, monthly: pm }, series: sc, contacts: { total: ct, monthly: cm }, users: { total: ut, monthly: um } });
    } catch (err) { console.error('Dashboard error:', err); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { fetchDashboardData(); }, [fetchDashboardData]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-40 rounded-lg animate-pulse" style={{ background: 'var(--admin-bg-card)' }} />
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
          {[1,2,3,4].map(i => <div key={i} className="admin-card p-6 animate-pulse"><div className="h-4 w-16 rounded mb-4" style={{ background: 'var(--admin-bg-hover)' }} /><div className="h-8 w-20 rounded" style={{ background: 'var(--admin-bg-hover)' }} /></div>)}
        </div>
      </div>
    );
  }

  const sv = [stats.products, stats.contacts, stats.users, { total: stats.series, monthly: null as number | null }];

  return (
    <div className="space-y-6">
      {/* Header — left-aligned, asymmetric */}
      <div className="flex items-end justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-widest" style={{ color: 'var(--admin-text-muted)' }}>概览</p>
          <h1 className="text-2xl font-semibold tracking-tight mt-1" style={{ color: 'var(--admin-text)' }}>
            欢迎回来{user?.name ? `，${user.name}` : ''}
          </h1>
        </div>
        <button onClick={() => router.push('/admin/products/new')}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-2xl transition-all duration-300 active:scale-[0.98] cursor-pointer"
          style={{ background: 'var(--admin-text)', color: '#fff' }}>
          添加产品
        </button>
      </div>

      {/* KPI Row — asymmetric bento: 4 cols desktop, 2 cols tablet */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {statDefs.map((def, i) => <StatCard key={def.key} def={def} val={sv[i]} idx={i} />)}
      </div>

      {/* Content Grid — 3:2 ratio on desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <div className="lg:col-span-3 space-y-4">
          <RecentList title="最近产品" href="/admin/products" items={recentProducts} color="#2563eb" empty="暂无产品数据" />
        </div>
        <div className="lg:col-span-2 space-y-4">
          <RecentList title="最近联系" href="/admin/contacts" items={recentContacts} color="#059669" empty="暂无联系数据" />
        </div>
      </div>
    </div>
  );
}
