'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth';
import { apiClient, type PageResponse, type ProductResponse, type ContactResponse } from '@/lib/api';

interface DashboardStats {
  products: { total: number; monthly: number };
  series: number;
  contacts: { total: number; monthly: number };
}

interface RecentItem {
  label: string;
  detail: string;
  time: string;
  href?: string;
}

export default function AdminDashboard() {
  const { user } = useAuth();
  const [stats, setStats] = useState<DashboardStats>({
    products: { total: 0, monthly: 0 },
    series: 0,
    contacts: { total: 0, monthly: 0 },
  });
  const [recentProducts, setRecentProducts] = useState<RecentItem[]>([]);
  const [recentContacts, setRecentContacts] = useState<RecentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [animatedStats, setAnimatedStats] = useState(false);

  const fetchDashboardData = useCallback(async () => {
    try {
      const [productsRes, seriesRes, contactsRes] = await Promise.all([
        apiClient.getProducts(0, 1),
        apiClient.getSeries(),
        apiClient.getContacts(0, 5),
      ]);

      let productTotal = 0;
      let productMonthly = 0;
      const now = new Date();
      const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

      if (productsRes.success && productsRes.data) {
        const pageData = productsRes.data as unknown as PageResponse<ProductResponse>;
        productTotal = pageData.totalElements ?? 0;

        if (productTotal > 0) {
          const allRes = await apiClient.getProducts(0, Math.min(productTotal, 500));
          if (allRes.success && allRes.data) {
            const allPage = allRes.data as unknown as PageResponse<ProductResponse>;
            const allProducts = allPage.content ?? [];
            productMonthly = allProducts.filter(
              (p) => p.createdAt && new Date(p.createdAt) >= firstDayOfMonth
            ).length;
            setRecentProducts(
              allProducts.slice(0, 5).map((p) => ({
                label: p.nameCn || p.nameEn || p.companyCode || '未命名',
                detail: `${p.seriesName || ''} ${p.material || ''}`,
                time: p.createdAt ? new Date(p.createdAt).toLocaleDateString('zh-CN') : '-',
                href: `/admin/products/${p.id}/edit`,
              }))
            );
          }
        }
      }

      let seriesCount = 0;
      if (seriesRes.success && seriesRes.data) {
        const seriesList = seriesRes.data as unknown as Array<{ id: number }>;
        seriesCount = Array.isArray(seriesList) ? seriesList.length : 0;
      }

      let contactTotal = 0;
      let contactMonthly = 0;
      if (contactsRes.success && contactsRes.data) {
        const contactPage = contactsRes.data as unknown as PageResponse<ContactResponse>;
        const contacts = contactPage.content ?? [];
        contactTotal = contactPage.totalElements ?? contacts.length;
        contactMonthly = contacts.filter(
          (c) => c.createdAt && new Date(c.createdAt) >= firstDayOfMonth
        ).length;
        setRecentContacts(
          contacts.slice(0, 5).map((c) => ({
            label: c.name || c.email || '-',
            detail: `${c.company || ''} ${c.subject || ''}`,
            time: c.createdAt ? new Date(c.createdAt).toLocaleDateString('zh-CN') : '-',
          }))
        );
      }

      setStats({
        products: { total: productTotal, monthly: productMonthly },
        series: seriesCount,
        contacts: { total: contactTotal, monthly: contactMonthly },
      });

      // Trigger count-up animation after data loads
      setTimeout(() => setAnimatedStats(true), 100);
    } catch (err) {
      console.error('获取仪表盘数据失败:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  const today = new Date().toLocaleDateString('zh-CN', {
    year: 'numeric', month: 'long', day: 'numeric', weekday: 'long',
  });

  const now = new Date();
  const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div className="space-y-2">
            <div className="h-8 w-48 rounded-lg animate-pulse" style={{ background: 'var(--admin-bg-card)' }} />
            <div className="h-4 w-32 rounded animate-pulse" style={{ background: 'var(--admin-bg-card)' }} />
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[1, 2, 3].map((i) => (
            <div key={i} className="admin-card p-6 animate-pulse">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 rounded-xl" style={{ background: 'var(--admin-bg-hover)' }} />
                <div className="h-4 w-16 rounded" style={{ background: 'var(--admin-bg-hover)' }} />
              </div>
              <div className="h-10 w-20 rounded mb-2" style={{ background: 'var(--admin-bg-hover)' }} />
              <div className="h-3 w-24 rounded" style={{ background: 'var(--admin-bg-hover)' }} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* ===== Header ===== */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold" style={{ color: 'var(--admin-text)' }}>
            欢迎回来，{user?.name || '管理员'}
          </h1>
          <div className="flex items-center gap-2 mt-1">
            <span className="glow-dot" />
            <span className="text-sm" style={{ color: 'var(--admin-text-secondary)' }}>{today} · {timeStr}</span>
          </div>
        </div>
        <div className="hidden sm:flex items-center gap-3">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium"
            style={{ background: 'rgba(6,214,240,0.08)', color: 'var(--admin-cyan)', border: '1px solid rgba(6,214,240,0.15)' }}>
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            系统运行中
          </div>
          <span className="admin-badge">ADMIN</span>
        </div>
      </div>

      {/* ===== Stat Cards ===== */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Products Card */}
        <div
          className="admin-card p-6 admin-glow-cyan relative overflow-hidden"
          style={{
            animationName: animatedStats ? 'slideUp' : 'none',
            animationDuration: '0.5s',
            animationTimingFunction: 'ease',
            animationFillMode: 'both',
            animationDelay: '0.1s',
          }}
        >
          <div className="absolute top-0 left-0 right-0 h-px"
            style={{ background: 'linear-gradient(90deg, transparent 0%, rgba(6,214,240,0.5) 50%, transparent 100%)' }} />
          <div className="flex items-center gap-3 mb-4">
            <div className="stat-icon-ring" style={{ display: 'inline-flex' }}>
              <div className="w-10 h-10 rounded-xl flex items-center justify-center"
                style={{ background: 'rgba(6,214,240,0.1)', color: 'var(--admin-cyan)' }}>
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                </svg>
              </div>
            </div>
            <p className="text-sm font-medium" style={{ color: 'var(--admin-text-secondary)' }}>产品总数</p>
          </div>
          <p className="text-5xl font-bold mb-1 admin-text-gradient-cyan" style={{
            animationName: animatedStats ? 'countUp' : 'none',
            animationDuration: '0.6s',
            animationTimingFunction: 'ease',
            animationFillMode: 'both',
          }}>
            {stats.products.total}
          </p>
          <div className="flex items-center gap-2">
            <svg className="w-3.5 h-3.5" style={{ color: 'var(--admin-emerald)' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
            </svg>
            <span className="text-xs" style={{ color: 'var(--admin-text-muted)' }}>
              本月新增 <span style={{ color: 'var(--admin-emerald)', fontWeight: 600 }}>+{stats.products.monthly}</span>
            </span>
          </div>
        </div>

        {/* Series Card */}
        <div
          className="admin-card p-6 admin-glow-purple relative overflow-hidden"
          style={{
            animationName: animatedStats ? 'slideUp' : 'none',
            animationDuration: '0.5s',
            animationTimingFunction: 'ease',
            animationFillMode: 'both',
            animationDelay: '0.2s',
          }}
        >
          <div className="absolute top-0 left-0 right-0 h-px"
            style={{ background: 'linear-gradient(90deg, transparent 0%, rgba(168,85,247,0.5) 50%, transparent 100%)' }} />
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center"
              style={{ background: 'rgba(168,85,247,0.1)', color: 'var(--admin-purple)' }}>
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
              </svg>
            </div>
            <p className="text-sm font-medium" style={{ color: 'var(--admin-text-secondary)' }}>产品系列</p>
          </div>
          <p className="text-5xl font-bold mb-1" style={{
            color: 'var(--admin-purple)',
            animationName: animatedStats ? 'countUp' : 'none',
            animationDuration: '0.6s',
            animationTimingFunction: 'ease',
            animationFillMode: 'both',
          }}>
            {stats.series}
          </p>
          <span className="text-xs" style={{ color: 'var(--admin-text-muted)' }}>个活跃系列</span>
        </div>

        {/* Contacts Card */}
        <div
          className="admin-card p-6 admin-glow-emerald relative overflow-hidden"
          style={animatedStats ? { animationName: 'slideUp', animationDuration: '0.5s', animationTimingFunction: 'ease', animationFillMode: 'both', animationDelay: '0.3s' } : {}}
        >
          <div className="absolute top-0 left-0 right-0 h-px"
            style={{ background: 'linear-gradient(90deg, transparent 0%, rgba(16,185,129,0.5) 50%, transparent 100%)' }} />
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center"
              style={{ background: 'rgba(16,185,129,0.1)', color: 'var(--admin-emerald)' }}>
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
            </div>
            <p className="text-sm font-medium" style={{ color: 'var(--admin-text-secondary)' }}>联系表单</p>
          </div>
          <p className="text-5xl font-bold mb-1 admin-text-gradient-warm" style={{ animation: animatedStats ? 'countUp 0.6s ease both' : 'none' }}>
            {stats.contacts.total}
          </p>
          <div className="flex items-center gap-2">
            <svg className="w-3.5 h-3.5" style={{ color: 'var(--admin-emerald)' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
            </svg>
            <span className="text-xs" style={{ color: 'var(--admin-text-muted)' }}>
              本月 <span style={{ color: 'var(--admin-emerald)', fontWeight: 600 }}>+{stats.contacts.monthly}</span>
            </span>
          </div>
        </div>
      </div>

      {/* ===== Chart Section ===== */}
      <div className="admin-card p-6">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-lg font-bold" style={{ color: 'var(--admin-text)' }}>本月数据概览</h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--admin-text-muted)' }}>产品与联系表单月度新增</p>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="flex items-center gap-1.5" style={{ color: 'var(--admin-text-muted)' }}>
              <span className="w-2.5 h-2.5 rounded-sm" style={{ background: 'var(--admin-cyan)' }} /> 新增产品
            </span>
            <span className="flex items-center gap-1.5" style={{ color: 'var(--admin-text-muted)' }}>
              <span className="w-2.5 h-2.5 rounded-sm" style={{ background: 'var(--admin-emerald)' }} /> 新联系
            </span>
          </div>
        </div>

        {/* Bar chart */}
        <div className="flex items-end gap-6 h-36 px-2" style={{ borderBottom: '1px solid var(--admin-border)' }}>
          {/* Products bar */}
          <div className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
            <span className="text-xs font-mono font-bold" style={{ color: 'var(--admin-cyan)' }}>{stats.products.monthly}</span>
            <div
              className="w-full max-w-[56px] chart-bar-cyan"
              style={{
                height: `${Math.min((stats.products.monthly / Math.max(stats.products.total || 1, 1)) * 100, 85)}%`,
                boxShadow: '0 0 12px rgba(6,214,240,0.3)',
              }}
            />
          </div>
          {/* Contacts bar */}
          <div className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
            <span className="text-xs font-mono font-bold" style={{ color: 'var(--admin-emerald)' }}>{stats.contacts.monthly}</span>
            <div
              className="w-full max-w-[56px] chart-bar-emerald"
              style={{
                height: `${Math.min((stats.contacts.monthly / Math.max(stats.contacts.total || 1, 1)) * 100, 85)}%`,
                boxShadow: '0 0 12px rgba(16,185,129,0.3)',
              }}
            />
          </div>
        </div>
        {/* Bar labels */}
        <div className="flex gap-6 px-2 mt-3">
          <div className="flex-1 flex justify-center">
            <span className="text-xs" style={{ color: 'var(--admin-text-muted)' }}>产品</span>
          </div>
          <div className="flex-1 flex justify-center">
            <span className="text-xs" style={{ color: 'var(--admin-text-muted)' }}>联系</span>
          </div>
        </div>

        {/* Summary row */}
        <div className="grid grid-cols-2 gap-4 mt-6 pt-4" style={{ borderTop: '1px solid var(--admin-border)' }}>
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs" style={{ color: 'var(--admin-text-muted)' }}>总产品</span>
              <span className="text-lg font-bold ml-2" style={{ color: 'var(--admin-text)' }}>{stats.products.total}</span>
            </div>
            <div>
              <span className="text-xs" style={{ color: 'var(--admin-text-muted)' }}>本月</span>
              <span className="text-sm font-semibold ml-1" style={{ color: 'var(--admin-emerald)' }}>+{stats.products.monthly}</span>
            </div>
          </div>
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs" style={{ color: 'var(--admin-text-muted)' }}>总联系</span>
              <span className="text-lg font-bold ml-2" style={{ color: 'var(--admin-text)' }}>{stats.contacts.total}</span>
            </div>
            <div>
              <span className="text-xs" style={{ color: 'var(--admin-text-muted)' }}>本月</span>
              <span className="text-sm font-semibold ml-1" style={{ color: 'var(--admin-emerald)' }}>+{stats.contacts.monthly}</span>
            </div>
          </div>
        </div>
      </div>

      {/* ===== Recent Activity ===== */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Recent Products */}
        <div className="admin-card p-6">
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-base font-bold" style={{ color: 'var(--admin-text)' }}>最近产品</h2>
            <Link
              href="/admin/products"
              className="text-xs font-medium transition-colors duration-300"
              style={{ color: 'var(--admin-cyan)' }}
            >
              查看全部 →
            </Link>
          </div>
          {recentProducts.length === 0 ? (
            <div className="py-10 text-center">
              <svg className="w-10 h-10 mx-auto mb-3" style={{ color: 'var(--admin-text-muted)' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
              </svg>
              <p className="text-sm" style={{ color: 'var(--admin-text-muted)' }}>暂无产品</p>
            </div>
          ) : (
            <div className="space-y-0.5">
              {recentProducts.map((item, i) => (
                <Link
                  key={i}
                  href={item.href || '#'}
                  className="flex items-center justify-between py-3 px-3 rounded-xl transition-all duration-200 group"
                  style={{ animationName: 'slideUp', animationDuration: '0.4s', animationTimingFunction: 'ease', animationFillMode: 'both', animationDelay: `${i * 0.05}s` }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'var(--admin-bg-hover)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'transparent';
                  }}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: 'var(--admin-cyan)' }} />
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate" style={{ color: 'var(--admin-text)' }}>{item.label}</p>
                      <p className="text-xs truncate" style={{ color: 'var(--admin-text-muted)' }}>{item.detail}</p>
                    </div>
                  </div>
                  <span className="text-xs flex-shrink-0 ml-3 group-hover:opacity-100 opacity-0 transition-opacity duration-300" style={{ color: 'var(--admin-text-muted)' }}>
                    {item.time}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Recent Contacts */}
        <div className="admin-card p-6">
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-base font-bold" style={{ color: 'var(--admin-text)' }}>最近联系</h2>
            <Link
              href="/admin/contacts"
              className="text-xs font-medium transition-colors duration-300"
              style={{ color: 'var(--admin-cyan)' }}
            >
              查看全部 →
            </Link>
          </div>
          {recentContacts.length === 0 ? (
            <div className="py-10 text-center">
              <svg className="w-10 h-10 mx-auto mb-3" style={{ color: 'var(--admin-text-muted)' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
              <p className="text-sm" style={{ color: 'var(--admin-text-muted)' }}>暂无联系记录</p>
            </div>
          ) : (
            <div className="space-y-0.5">
              {recentContacts.map((item, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between py-3 px-3 rounded-xl transition-all duration-200 group"
                  style={{ animationName: 'slideUp', animationDuration: '0.4s', animationTimingFunction: 'ease', animationFillMode: 'both', animationDelay: `${i * 0.05}s` }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'var(--admin-bg-hover)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'transparent';
                  }}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: 'var(--admin-emerald)' }} />
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate" style={{ color: 'var(--admin-text)' }}>{item.label}</p>
                      <p className="text-xs truncate" style={{ color: 'var(--admin-text-muted)' }}>{item.detail}</p>
                    </div>
                  </div>
                  <span className="text-xs flex-shrink-0 ml-3 group-hover:opacity-100 opacity-0 transition-opacity duration-300" style={{ color: 'var(--admin-text-muted)' }}>
                    {item.time}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
