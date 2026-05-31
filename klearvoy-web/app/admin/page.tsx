'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth';
import { apiClient, type PageResponse, type ProductResponse, type ContactResponse } from '@/lib/api';

interface StatItem {
  value: string;
  change: string;
}

interface DashboardStats {
  products: StatItem;
  series: StatItem;
  contacts: StatItem;
  monthlyNew: StatItem;
}

interface Activity {
  label: string;
  time: string;
}

interface SeriesOption {
  id: number;
  name: string;
}

export default function AdminDashboard() {
  const { user } = useAuth();
  const [stats, setStats] = useState<DashboardStats>({
    products: { value: '0', change: '' },
    series: { value: '0', change: '' },
    contacts: { value: '0', change: '' },
    monthlyNew: { value: '0', change: '' },
  });
  const [recentActivities, setRecentActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchDashboardData = useCallback(async () => {
    try {
      // 并行获取所有数据
      const [productsRes, seriesRes, contactsRes] = await Promise.all([
        apiClient.getProducts(0, 1),
        apiClient.getSeries(),
        apiClient.getContacts(0, 1),
      ]);

      // 产品总数
      let productCount = 0;
      let monthlyCount = 0;
      let recentProducts: ProductResponse[] = [];

      if (productsRes.success && productsRes.data) {
        const pageData = productsRes.data as unknown as PageResponse<ProductResponse>;
        recentProducts = pageData.content ?? [];
        productCount = pageData.totalElements ?? recentProducts.length;

        // 本月新增（从第一页数据中计算初始值）
        const now = new Date();
        const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
        monthlyCount = recentProducts.filter(
          (p) => p.createdAt && new Date(p.createdAt) >= firstDayOfMonth
        ).length;

        // 如果产品总数 > 1，获取更多产品以准确计算本月新增
        if (pageData.totalElements > 1) {
          const allRes = await apiClient.getProducts(0, Math.min(pageData.totalElements, 500));
          if (allRes.success && allRes.data) {
            const allPageData = allRes.data as unknown as PageResponse<ProductResponse>;
            const allProducts = allPageData.content ?? [];
            if (allProducts.length > 0) {
              monthlyCount = allProducts.filter(
                (p) => p.createdAt && new Date(p.createdAt) >= firstDayOfMonth
              ).length;
              // 取最近 5 条用于活动展示
              recentProducts = allProducts.slice(0, 5);
            }
          }
        }
      }

      // 系列数量
      let seriesCount = 0;
      if (seriesRes.success && seriesRes.data) {
        const seriesList = seriesRes.data as unknown as SeriesOption[];
        seriesCount = seriesList.length;
      }

      // 联系表单数量
      let contactCount = 0;
      if (contactsRes.success && contactsRes.data) {
        const contactPageData = contactsRes.data as unknown as PageResponse<ContactResponse>;
        contactCount = contactPageData.totalElements ?? contactPageData.content?.length ?? 0;
      }

      setStats({
        products: { value: String(productCount), change: `+${productCount}` },
        series: { value: String(seriesCount), change: `+${seriesCount}` },
        contacts: { value: String(contactCount), change: `+${contactCount}` },
        monthlyNew: { value: String(monthlyCount), change: `+${monthlyCount}` },
      });

      // 构建最近活动
      const activities: Activity[] = recentProducts.map((p) => ({
        label: `新增产品: ${p.nameCn || p.nameEn || p.companyCode}`,
        time: p.createdAt
          ? new Date(p.createdAt).toLocaleDateString('zh-CN')
          : '最近',
      }));

      if (activities.length === 0) {
        activities.push({
          label: '系统运行正常',
          time: '刚刚',
        });
      }

      setRecentActivities(activities);
    } catch (err) {
      console.error('获取仪表盘数据失败:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 标准数据获取模式，与项目其他管理页面一致
    fetchDashboardData();
  }, [fetchDashboardData]);

  const statCards = [
    {
      label: '产品总数',
      value: stats.products.value,
      change: stats.products.change,
      icon: (
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
        </svg>
      ),
    },
    {
      label: '产品系列',
      value: stats.series.value,
      change: stats.series.change,
      icon: (
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
        </svg>
      ),
    },
    {
      label: '联系表单',
      value: stats.contacts.value,
      change: stats.contacts.change,
      icon: (
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
        </svg>
      ),
    },
    {
      label: '本月新增',
      value: stats.monthlyNew.value,
      change: stats.monthlyNew.change,
      icon: (
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
        </svg>
      ),
    },
  ];

  const quickActions = [
    {
      label: '添加产品',
      href: '/admin/products/new',
      icon: (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
        </svg>
      ),
    },
    {
      label: '查看所有产品',
      href: '/admin/products',
      icon: (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
        </svg>
      ),
    },
    {
      label: '查看联系表单',
      href: '/admin/contacts',
      icon: (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
        </svg>
      ),
    },
  ];

  return (
    <div className="space-y-8">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-heading font-bold text-primary">仪表盘</h1>
          <p className="text-secondary mt-1">欢迎回来，{user?.name || '管理员'}</p>
        </div>
        <div className="text-sm text-gray-500">
          {new Date().toLocaleDateString('zh-CN', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            weekday: 'long',
          })}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="bg-white rounded-xl p-6 shadow-sm animate-pulse">
              <div className="h-12 bg-gray-200 rounded-lg mb-4 w-12"></div>
              <div className="h-8 bg-gray-200 rounded mb-2 w-16"></div>
              <div className="h-4 bg-gray-200 rounded w-20"></div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {statCards.map((stat, index) => (
            <div key={index} className="bg-white rounded-xl p-6 shadow-sm hover:shadow-md transition-shadow">
              <div className="flex items-center justify-between mb-4">
                <div className="p-3 bg-accent/10 rounded-lg text-accent">
                  {stat.icon}
                </div>
                <span className="text-sm text-green-600 font-medium">{stat.change}</span>
              </div>
              <h3 className="text-3xl font-bold text-primary mb-1">{stat.value}</h3>
              <p className="text-sm text-gray-500">{stat.label}</p>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl p-6 shadow-sm">
          <h2 className="text-xl font-heading font-bold text-primary mb-4">快速操作</h2>
          <div className="space-y-3">
            {quickActions.map((action, index) => (
              <Link
                key={index}
                href={action.href}
                className="flex items-center gap-3 p-4 rounded-lg border border-gray-200 hover:border-accent hover:bg-accent/5 transition-colors group"
              >
                <div className="p-2 bg-accent/10 rounded-lg text-accent group-hover:bg-accent group-hover:text-white transition-colors">
                  {action.icon}
                </div>
                <span className="font-medium text-primary">{action.label}</span>
                <svg className="w-5 h-5 ml-auto text-gray-400 group-hover:text-accent transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </Link>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-xl p-6 shadow-sm">
          <h2 className="text-xl font-heading font-bold text-primary mb-4">最近活动</h2>
          {recentActivities.length === 0 ? (
            <div className="flex items-start gap-3 pb-4 border-b border-gray-100">
              <div className="w-2 h-2 mt-2 bg-gray-300 rounded-full"></div>
              <div>
                <p className="text-sm text-gray-700">暂无最近活动</p>
                <p className="text-xs text-gray-400 mt-1">等待数据更新...</p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {recentActivities.map((activity, index) => (
                <div key={index} className="flex items-start gap-3 pb-4 border-b border-gray-100 last:border-0">
                  <div className="w-2 h-2 mt-2 bg-accent rounded-full"></div>
                  <div>
                    <p className="text-sm text-gray-700">{activity.label}</p>
                    <p className="text-xs text-gray-400 mt-1">{activity.time}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="bg-gradient-to-r from-accent/10 to-accent/5 rounded-xl p-8 border border-accent/20">
        <h2 className="text-xl font-heading font-bold text-primary mb-2">提示</h2>
        <p className="text-gray-600">
          您可以在左侧菜单中选择不同的功能模块来管理您的产品和联系表单。
          点击右上角的头像可以查看和编辑您的个人信息。
        </p>
      </div>
    </div>
  );
}
