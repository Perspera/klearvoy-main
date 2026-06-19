'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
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
  { key: 'products' as const, label: '产品总数', icon: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4' },
  { key: 'contacts' as const, label: '联系表单', icon: 'M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z' },
  { key: 'users' as const, label: '注册用户', icon: 'M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z' },
  { key: 'series' as const, label: '产品系列', icon: 'M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z' },
];

const statColors = [
  { card: 'var(--admin-cyan)', bg: 'rgba(59,130,246,0.08)', dot: '#3b82f6' },
  { card: 'var(--admin-green)', bg: 'rgba(16,185,129,0.08)', dot: '#10b981' },
  { card: '#f59e0b', bg: 'rgba(245,158,11,0.08)', dot: '#f59e0b' },
  { card: 'var(--admin-purple)', bg: 'rgba(139,92,246,0.08)', dot: '#8b5cf6' },
];

export default function AdminDashboard() {
  const { user } = useAuth();
  const router = useRouter();
  const [stats, setStats] = useState<DashboardStats>({ products: { total: 0, monthly: 0 }, series: 0, contacts: { total: 0, monthly: 0 }, users: { total: 0, monthly: 0 } });
  const [recentProducts, setRecentProducts] = useState<RecentItem[]>([]);
  const [recentContacts, setRecentContacts] = useState<RecentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [animated, setAnimated] = useState(false);

  const fetchDashboardData = useCallback(async () => {
    try {
      const [productsRes, seriesRes, contactsRes, usersRes] = await Promise.all([
        apiClient.getProducts(0, 1), apiClient.getSeries(), apiClient.getContacts(0, 5), apiClient.getUsers(),
      ]);
      const now = new Date();
      const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      let productTotal = 0, productMonthly = 0;
      if (productsRes.success && productsRes.data) {
        const pageData = productsRes.data as unknown as PageResponse<ProductResponse>;
        productTotal = pageData.totalElements ?? 0;
        if (productTotal > 0) {
          const allRes = await apiClient.getProducts(0, Math.min(productTotal, 500));
          if (allRes.success && allRes.data) {
            const all = (allRes.data as unknown as PageResponse<ProductResponse>).content ?? [];
            productMonthly = all.filter(p => p.createdAt && new Date(p.createdAt) >= firstDayOfMonth).length;
            setRecentProducts(all.slice(0, 5).map(p => ({
              label: p.nameCn || p.nameEn || p.companyCode || '未命名',
              detail: `${p.seriesName || ''}  ${p.material || ''}`,
              time: p.createdAt ? new Date(p.createdAt).toLocaleDateString('zh-CN') : '-',
              href: `/admin/products/${p.id}/edit`,
            })));
          }
        }
      }
      let seriesCount = 0;
      if (seriesRes.success && seriesRes.data) seriesCount = (seriesRes.data as unknown as Array<{ id: number }>).length;
      let contactTotal = 0, contactMonthly = 0;
      if (contactsRes.success && contactsRes.data) {
        const c = (contactsRes.data as unknown as PageResponse<ContactResponse>).content ?? [];
        contactTotal = (contactsRes.data as unknown as PageResponse<ContactResponse>).totalElements ?? c.length;
        contactMonthly = c.filter(x => x.createdAt && new Date(x.createdAt) >= firstDayOfMonth).length;
        setRecentContacts(c.slice(0, 5).map(x => ({
          label: x.name || x.email || '-', detail: `${x.company || ''}  ${x.subject || ''}`,
          time: x.createdAt ? new Date(x.createdAt).toLocaleDateString('zh-CN') : '-',
        })));
      }
      let userTotal = 0, userMonthly = 0;
      if (usersRes.success && usersRes.data) {
        const u = usersRes.data as UserResponse[];
        userTotal = u.length;
        userMonthly = u.filter(x => x.createdAt && new Date(x.createdAt) >= firstDayOfMonth).length;
      }
      setStats({ products: { total: productTotal, monthly: productMonthly }, series: seriesCount, contacts: { total: contactTotal, monthly: contactMonthly }, users: { total: userTotal, monthly: userMonthly } });
      setTimeout(() => setAnimated(true), 100);
    } catch (err) { console.error('获取仪表盘数据失败:', err); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { fetchDashboardData(); }, [fetchDashboardData]);

  const st = { color: 'var(--admin-text)' };
  const ss = { color: 'var(--admin-text-secondary)' };
  const sm = { color: 'var(--admin-text-muted)' };

  const statValues = [stats.products, stats.contacts, stats.users, { total: stats.series, monthly: null as number | null }];

  if (loading) {
    return (
      <div className="space-y-4 md:space-y-6">
        <div className="h-8 w-48 rounded-lg animate-pulse" style={{ background: 'var(--admin-bg-card)' }} />
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
          {[1,2,3,4].map(i => <div key={i} className="admin-card p-5 animate-pulse"><div className="h-4 w-16 rounded mb-3" style={{ background: 'var(--admin-bg-hover)' }} /><div className="h-8 w-20 rounded" style={{ background: 'var(--admin-bg-hover)' }} /></div>)}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Header — date + quick actions */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold" style={st}>概览</h1>
          <p className="text-sm mt-0.5" style={sm}>欢迎回来，{user?.name || '管理员'} · {new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' })}</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => router.push('/admin/products/new')}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-xl transition-all duration-200 cursor-pointer"
            style={{ background: '#1e1b18', color: '#fff' }}>
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 5v14m-7-7h14" /></svg>
            添加产品
          </button>
          <button onClick={() => router.push('/admin/contacts')}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-xl transition-all duration-200 cursor-pointer"
            style={{ background: 'var(--admin-bg-card)', color: 'var(--admin-text-secondary)', boxShadow: '0 1px 2px rgba(0,0,0,0.04)' }}>
            查看联系
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {statDefs.map((def, i) => {
          const val = statValues[i];
          const col = statColors[i];
          return (
            <div key={i} className="admin-card p-5"
              style={animated ? { animationName: 'slideUp', animationDuration: '0.4s', animationTimingFunction: 'ease', animationFillMode: 'both', animationDelay: `${i * 0.08}s` } : {}}>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-medium" style={ss}>{def.label}</span>
                <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: col.bg, color: col.card }}>
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={def.icon} />
                  </svg>
                </div>
              </div>
              <p className="text-2xl font-bold mb-1" style={st}>{val.total}</p>
              <div className="flex items-center gap-1.5 h-4">
                {val.monthly != null && val.monthly > 0 && (
                  <>
                    <svg className="w-3 h-3" style={{ color: 'var(--admin-green)' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 10l7-7m0 0l7 7m-7-7v18" />
                    </svg>
                    <span className="text-xs font-medium" style={{ color: 'var(--admin-green)' }}>+{val.monthly}</span>
                  </>
                )}
                <span className="text-xs" style={sm}>本月</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Main content: two cards side by side */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Recent Products */}
        <div className="admin-card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold" style={st}>最近产品</h2>
            <Link href="/admin/products" className="text-xs font-medium" style={{ color: 'var(--admin-blue)' }}>全部 →</Link>
          </div>
          {recentProducts.length === 0 ? (
            <div className="py-12 text-center" style={sm}>暂无产品数据</div>
          ) : (
            <div className="space-y-px">
              {recentProducts.map((item, i) => (
                <Link key={i} href={item.href || '#'}
                  className="flex items-center gap-3 py-2.5 px-2 -mx-2 rounded-lg transition-colors group"
                  onMouseEnter={e => { e.currentTarget.style.background = 'var(--admin-bg-hover)'; }}
                  onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
                  <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: statColors[0].dot }} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate" style={st}>{item.label}</p>
                    <p className="text-xs truncate" style={sm}>{item.detail}</p>
                  </div>
                  <span className="text-xs flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" style={sm}>{item.time}</span>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Recent Contacts */}
        <div className="admin-card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold" style={st}>最近联系</h2>
            <Link href="/admin/contacts" className="text-xs font-medium" style={{ color: 'var(--admin-blue)' }}>全部 →</Link>
          </div>
          {recentContacts.length === 0 ? (
            <div className="py-12 text-center" style={sm}>暂无联系数据</div>
          ) : (
            <div className="space-y-px">
              {recentContacts.map((item, i) => (
                <div key={i}
                  className="flex items-center gap-3 py-2.5 px-2 -mx-2 rounded-lg transition-colors group"
                  onMouseEnter={e => { e.currentTarget.style.background = 'var(--admin-bg-hover)'; }}
                  onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
                  <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: statColors[1].dot }} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate" style={st}>{item.label}</p>
                    <p className="text-xs truncate" style={sm}>{item.detail}</p>
                  </div>
                  <span className="text-xs flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" style={sm}>{item.time}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
