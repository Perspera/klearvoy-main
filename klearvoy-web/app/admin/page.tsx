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

  const fetchDashboardData = useCallback(async () => {
    try {
      const [productsRes, seriesRes, contactsRes] = await Promise.all([
        apiClient.getProducts(0, 1),
        apiClient.getSeries(),
        apiClient.getContacts(0, 5),
      ]);

      // 产品数据
      let productTotal = 0;
      let productMonthly = 0;
      const now = new Date();
      const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

      if (productsRes.success && productsRes.data) {
        const pageData = productsRes.data as unknown as PageResponse<ProductResponse>;
        productTotal = pageData.totalElements ?? 0;

        // 获取所有产品用于月度统计和最近列表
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

      // 系列数量
      let seriesCount = 0;
      if (seriesRes.success && seriesRes.data) {
        const seriesList = seriesRes.data as unknown as Array<{ id: number }>;
        seriesCount = Array.isArray(seriesList) ? seriesList.length : 0;
      }

      // 联系表单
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

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 bg-gray-200 rounded w-48 animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[1, 2, 3].map((i) => (
            <div key={i} className="bg-white rounded-xl p-6 shadow-sm animate-pulse">
              <div className="h-4 bg-gray-200 rounded w-16 mb-4" />
              <div className="h-8 bg-gray-200 rounded w-12 mb-2" />
              <div className="h-4 bg-gray-200 rounded w-20" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-primary">
            欢迎回来，{user?.name || '管理员'}
          </h1>
          <p className="text-sm text-gray-400 mt-0.5">{today}</p>
        </div>
      </div>

      {/* Stat Cards - 3 columns */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2.5 bg-blue-50 rounded-lg text-blue-600">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
              </svg>
            </div>
            <p className="text-sm font-medium text-gray-500">产品总数</p>
          </div>
          <p className="text-4xl font-bold text-primary mb-1">{stats.products.total}</p>
          <p className="text-sm text-gray-400">
            本月新增 <span className="text-green-600 font-medium">+{stats.products.monthly}</span>
          </p>
        </div>

        <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2.5 bg-amber-50 rounded-lg text-amber-600">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
              </svg>
            </div>
            <p className="text-sm font-medium text-gray-500">产品系列</p>
          </div>
          <p className="text-4xl font-bold text-primary mb-1">{stats.series}</p>
          <p className="text-sm text-gray-400">个活跃系列</p>
        </div>

        <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2.5 bg-green-50 rounded-lg text-green-600">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
            </div>
            <p className="text-sm font-medium text-gray-500">联系表单</p>
          </div>
          <p className="text-4xl font-bold text-primary mb-1">{stats.contacts.total}</p>
          <p className="text-sm text-gray-400">
            本月 <span className="text-green-600 font-medium">+{stats.contacts.monthly}</span>
          </p>
        </div>
      </div>

      {/* Monthly Trend */}
      <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-lg font-bold text-primary">本月数据</h2>
          <div className="flex items-center gap-4 text-sm text-gray-400">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-blue-500" /> 新增产品
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-green-500" /> 新联系
            </span>
          </div>
        </div>
        <div className="flex items-end gap-1 h-28">
          {/* Simple bar chart - products */}
          <div className="flex-1 flex flex-col items-center gap-1">
            <div
              className="w-full max-w-[40px] bg-blue-500 rounded-t"
              style={{ height: `${Math.min((stats.products.monthly / Math.max(stats.products.total, 1)) * 100, 100)}%` }}
            />
            <span className="text-[10px] text-gray-400">产品</span>
          </div>
          {/* Simple bar chart - contacts */}
          <div className="flex-1 flex flex-col items-center gap-1">
            <div
              className="w-full max-w-[40px] bg-green-500 rounded-t"
              style={{ height: `${Math.min((stats.contacts.monthly / Math.max(stats.contacts.total, 1)) * 100, 100)}%` }}
            />
            <span className="text-[10px] text-gray-400">联系</span>
          </div>
        </div>
        <div className="flex justify-between mt-4 text-sm">
          <div>
            <span className="text-gray-400">产品 </span>
            <span className="font-semibold text-primary">{stats.products.total}</span>
            <span className="text-gray-400"> · 本月 </span>
            <span className="font-semibold text-green-600">+{stats.products.monthly}</span>
          </div>
          <div>
            <span className="text-gray-400">联系 </span>
            <span className="font-semibold text-primary">{stats.contacts.total}</span>
            <span className="text-gray-400"> · 本月 </span>
            <span className="font-semibold text-green-600">+{stats.contacts.monthly}</span>
          </div>
        </div>
      </div>

      {/* Recent Activity - 2 columns */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Recent Products */}
        <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-primary">最近产品</h2>
            <Link href="/admin/products" className="text-xs text-accent-dark hover:text-accent font-medium">全部</Link>
          </div>
          {recentProducts.length === 0 ? (
            <p className="text-sm text-gray-400 py-4 text-center">暂无产品</p>
          ) : (
            <div className="space-y-2">
              {recentProducts.map((item, i) => (
                <div key={i} className="flex items-center justify-between py-2.5 border-b border-gray-50 last:border-0">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-primary truncate">{item.label}</p>
                    <p className="text-xs text-gray-400 truncate">{item.detail}</p>
                  </div>
                  <span className="text-xs text-gray-400 ml-3 flex-shrink-0">{item.time}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Contacts */}
        <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-100">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-primary">最近联系</h2>
            <Link href="/admin/contacts" className="text-xs text-accent-dark hover:text-accent font-medium">全部</Link>
          </div>
          {recentContacts.length === 0 ? (
            <p className="text-sm text-gray-400 py-4 text-center">暂无联系记录</p>
          ) : (
            <div className="space-y-2">
              {recentContacts.map((item, i) => (
                <div key={i} className="flex items-center justify-between py-2.5 border-b border-gray-50 last:border-0">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-primary truncate">{item.label}</p>
                    <p className="text-xs text-gray-400 truncate">{item.detail}</p>
                  </div>
                  <span className="text-xs text-gray-400 ml-3 flex-shrink-0">{item.time}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
