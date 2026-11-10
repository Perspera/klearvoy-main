'use client';

import type { ComponentType } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth';
import { useAdminFetch } from '@/lib/useAdminFetch';
import { apiClient } from '@/lib/api';
import { translationEntry } from '@/lib/translations';
import { AdminPageHead } from '@/components/admin/AdminPageHead';
import { AdminEmpty } from '@/components/admin/AdminListChrome';
import { InlineError } from '@/components/admin/ListState';
import { Cube, Envelope, GridView, Users, type IconProps } from '@/components/icons';

interface DashboardStats {
  products: { total: number; monthly: number }; series: number;
  contacts: { total: number; monthly: number }; users: { total: number; monthly: number };
}
interface RecentItem { label: string; detail: string; time: string; href?: string; }
type TrendData = { month: string; products: number; contacts: number; users: number }[];

/** 仪表盘一次取数产出的全部数据（聚合接口 + 最近 5 条列表）。 */
interface DashboardData {
  stats: DashboardStats;
  /** 每个统计项本轮是否真的取到数：失败时卡片显示 `—`，而不是把"没取到"画成 0。 */
  available: { products: boolean; series: boolean; contacts: boolean; users: boolean };
  trend: TrendData;
  recentProducts: RecentItem[];
  recentContacts: RecentItem[];
}

const EMPTY_STATS: DashboardStats = {
  products: { total: 0, monthly: 0 }, series: 0, contacts: { total: 0, monthly: 0 }, users: { total: 0, monthly: 0 },
};

/**
 * 趋势图的三条线。数字由服务端聚合接口按月统计（KV-20），前端只负责展示。
 */
const TREND_SERIES = [
  { key: 'products' as const, label: '产品', color: 'var(--accent)' },
  { key: 'contacts' as const, label: '联系', color: 'var(--success)' },
  { key: 'users' as const, label: '用户', color: 'var(--warning)' },
];

const statDefs: { key: keyof DashboardData['available']; label: string; icon: ComponentType<IconProps> }[] = [
  { key: 'products', label: '产品总数', icon: Cube },
  { key: 'contacts', label: '联系表单', icon: Envelope },
  { key: 'users', label: '注册用户', icon: Users },
  { key: 'series', label: '产品系列', icon: GridView },
];

function statValue(stats: DashboardStats, key: keyof DashboardData['available']): { total: number; monthly: number | null } {
  if (key === 'series') return { total: stats.series, monthly: null };
  return stats[key];
}

function RecentList({ title, href, items, empty }: { title: string; href: string; items: RecentItem[]; empty: string }) {
  return (
    <section>
      <div className="admin-feed-head">
        <h2>{title}</h2>
        <Link href={href}>全部</Link>
      </div>
      {items.length === 0 ? (
        <AdminEmpty title={empty} />
      ) : (
        <ul className="admin-feed">
          {items.map((item, i) => {
            const body = (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium" style={{ color: 'var(--ink)' }}>{item.label}</span>
                  <span className="mt-0.5 block truncate text-xs" style={{ color: 'var(--muted)' }}>{item.detail}</span>
                </span>
                <span className="shrink-0 text-xs" style={{ color: 'var(--muted)' }}>{item.time}</span>
              </>
            );
            return (
              <li key={`${item.href ?? item.label}-${i}`}>
                {item.href ? (
                  <Link href={item.href} className="admin-feed-link">{body}</Link>
                ) : (
                  <div className="admin-feed-row">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default function AdminDashboard() {
  const { user } = useAuth();

  // 取数走 lib/useAdminFetch（OP-12）：聚合接口负责总数与近 6 个月趋势（KV-20），
  // 最近列表只拉 5 条，不再把最多 500 条明细拖回浏览器数。
  const { data, loading, error, reload } = useAdminFetch<DashboardData>(
    async () => {
      try {
        const [summaryRes, productsRes, contactsRes] = await Promise.all([
          apiClient.getDashboardSummary(),
          apiClient.getAdminProducts(0, 5),
          apiClient.getContacts(0, 5),
        ]);
        if (!summaryRes.success || !summaryRes.data) {
          throw new Error(summaryRes.message || '加载仪表盘数据失败');
        }
        const summary = summaryRes.data;

        const recentProducts: RecentItem[] = (productsRes.success ? productsRes.data?.content ?? [] : []).map(p => ({
          // B11：名称/系列名已迁到翻译表；管理端按**数据口径**取具体语言（不做公开页的回退）。
          label: translationEntry(p.translations, 'zh')?.name || translationEntry(p.translations, 'en')?.name || p.companyCode || '未命名',
          detail: `${translationEntry(p.seriesTranslations, 'zh')?.name || ''}  ${p.material || ''}`,
          time: p.createdAt ? new Date(p.createdAt).toLocaleDateString('zh-CN') : '-',
          href: `/admin/products/${p.id}/edit`,
        }));
        const recentContacts: RecentItem[] = (contactsRes.success ? contactsRes.data?.content ?? [] : []).map(x => ({
          label: x.name || x.email || '-', detail: `${x.company || ''}  ${x.subject || ''}`,
          time: x.createdAt ? new Date(x.createdAt).toLocaleDateString('zh-CN') : '-',
          // 联系没有单条路由，整行只能回到列表；不要假装能打开某一条。
          href: '/admin/contacts',
        }));

        const trend: TrendData = (summary.trend ?? []).map(point => ({
          month: `${Number(point.month.slice(5))}月`,
          products: point.products,
          contacts: point.contacts,
          users: point.users,
        }));

        return {
          stats: {
            products: { total: summary.products, monthly: summary.productsThisMonth },
            series: summary.series,
            contacts: { total: summary.contacts, monthly: summary.contactsThisMonth },
            users: { total: summary.users, monthly: summary.usersThisMonth },
          },
          available: { products: true, series: true, contacts: true, users: true },
          trend,
          recentProducts,
          recentContacts,
        };
      } catch (err) {
        // 保留控制台日志：横幅只给一句人话，排查还是得看真实异常
        console.error('Dashboard error:', err);
        throw err;
      }
    },
    [],
    '加载仪表盘数据失败，请刷新重试',
  );
  const stats = data?.stats ?? EMPTY_STATS;
  const available = data?.available ?? { products: false, series: false, contacts: false, users: false };
  const trend = data?.trend ?? [];
  const recentProducts = data?.recentProducts ?? [];
  const recentContacts = data?.recentContacts ?? [];

  if (loading) {
    return (
      <div>
        <div className="mb-3 h-8 w-40 animate-pulse rounded-full" style={{ background: 'var(--surface-raised)' }} />
        <div className="admin-paper p-4">
          {[1, 2, 3, 4].map(i => <div key={i} className="mb-3 h-10 animate-pulse rounded-2xl" style={{ background: 'var(--surface)' }} />)}
        </div>
      </div>
    );
  }

  const trendMax = Math.max(1, ...trend.flatMap(t => [t.products, t.contacts, t.users]));

  return (
    <div>
      {error && <InlineError message={error} onRetry={reload} />}

      <AdminPageHead
        eyebrow="概览"
        title={`欢迎回来${user?.name ? `，${user.name}` : ''}`}
        actions={(
          <Link href="/admin/products/new" className="admin-btn-primary text-sm">添加产品</Link>
        )}
      />

      <div className="admin-paper">
        <div className="admin-metrics" aria-label="概览指标">
          {statDefs.map(def => {
            const val = statValue(stats, def.key);
            const ok = available[def.key];
            const Icon = def.icon;
            const monthly = val.monthly;
            const grew = ok && monthly != null && monthly > 0;
            return (
              <div key={def.key} className="admin-metric is-static">
                <span className="admin-metric-ico" aria-hidden><Icon size={18} /></span>
                <span className="admin-metric-copy">
                  <span className="admin-metric-k">{def.label}</span>
                  <span className="admin-metric-v">{ok ? val.total : '—'}</span>
                  <span className={`admin-metric-d${grew ? '' : ' is-muted'}`}>{grew ? `本月 +${monthly}` : '本月'}</span>
                </span>
              </div>
            );
          })}
        </div>

        {trend.length > 0 && (
          <section className="admin-trend" aria-label="近 6 个月趋势">
            <h2>近 6 个月趋势</h2>
            {/* KV-20：数字来自服务端 count/group by，不再受浏览器抽样上限影响。 */}
            <p className="mb-4 mt-1 text-caption" style={{ color: 'var(--muted)' }}>
              总数与近 6 个月新增均由服务端按月统计，「本月新增」同此口径。
            </p>
            <div className="flex h-32 items-end gap-1" style={{ borderBottom: '1px solid var(--border-soft)' }} aria-hidden="true">
              {trend.map(t => (
                <div key={t.month} className="flex h-full flex-1 items-end justify-center gap-[2px] pb-0.5">
                  {TREND_SERIES.map(series => (
                    <div
                      key={series.key}
                      title={`${series.label}: ${t[series.key]}`}
                      className="w-[10px] transition-all duration-700"
                      style={{
                        height: `${(t[series.key] / trendMax) * 100}%`,
                        background: series.color,
                        minHeight: t[series.key] > 0 ? 2 : 0,
                        borderRadius: 'var(--kv-radius-sm) var(--kv-radius-sm) 0 0',
                      }}
                    />
                  ))}
                </div>
              ))}
            </div>
            <div className="mt-2 flex gap-1">
              {trend.map(t => <div key={t.month} className="flex-1 text-center text-caption" style={{ color: 'var(--muted)' }}>{t.month}</div>)}
            </div>
            <div className="mt-4 flex items-center justify-center gap-6">
              {TREND_SERIES.map(series => (
                <span key={series.key} className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--muted)' }}>
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: series.color }} /> {series.label}
                </span>
              ))}
            </div>
            {/* KV-13：柱子只有 title，读屏只能听到月份。数值表跟颜色柱一起显示，看屏幕和读屏都能读到数字。 */}
            <div className="admin-trend-values">
              <table>
                <caption>近 6 个月每月新增数量</caption>
                <thead>
                  <tr>
                    <th scope="col">月份</th>
                    {TREND_SERIES.map(series => <th key={series.key} scope="col">{series.label}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {trend.map(t => (
                    <tr key={t.month}>
                      <th scope="row">{t.month}</th>
                      {TREND_SERIES.map(series => <td key={series.key}>{t[series.key]}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <div className="admin-home-split">
          <RecentList title="最近产品" href="/admin/products" items={recentProducts} empty="暂无产品数据" />
          <RecentList title="最近联系" href="/admin/contacts" items={recentContacts} empty="暂无联系数据" />
        </div>
      </div>
    </div>
  );
}
