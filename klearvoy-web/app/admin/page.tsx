'use client';

import Link from 'next/link';
import { useAdminFetch } from '@/lib/useAdminFetch';
import { apiClient } from '@/lib/api';
import { translationEntry } from '@/lib/translations';
import { AdminPageHead } from '@/components/admin/AdminPageHead';
import { AdminEmpty } from '@/components/admin/AdminListChrome';
import { InlineError } from '@/components/admin/ListState';

interface DashboardStats {
  products: { total: number; monthly: number };
  series: number;
  contacts: { total: number; monthly: number };
  users: { total: number; monthly: number };
}
interface FeedItem { label: string; detail: string; time: string; href: string; pending?: boolean; }
type TrendData = { month: string; products: number; contacts: number; users: number }[];

interface DashboardData {
  stats: DashboardStats;
  available: { products: boolean; series: boolean; contacts: boolean; users: boolean; pending: boolean };
  pendingTotal: number | null;
  trend: TrendData;
  recent: FeedItem[];
  pending: FeedItem[];
}

const EMPTY_STATS: DashboardStats = {
  products: { total: 0, monthly: 0 }, series: 0, contacts: { total: 0, monthly: 0 }, users: { total: 0, monthly: 0 },
};

const TREND_SERIES = [
  { key: 'products' as const, label: '产品', color: 'var(--accent)' },
  { key: 'contacts' as const, label: '联系', color: 'var(--success)' },
  { key: 'users' as const, label: '用户', color: 'var(--warning)' },
];

function monthLine(monthly: number | null | undefined): { text: string; tone: 'up' | 'flat' } | null {
  if (monthly == null) return null;
  if (monthly > 0) return { text: `本月 +${monthly}`, tone: 'up' };
  return { text: '本月无变化', tone: 'flat' };
}

export default function AdminDashboard() {
  const { data, loading, error, reload } = useAdminFetch<DashboardData>(
    async () => {
      try {
        const [summaryRes, productsRes, contactsRes, pendingRes] = await Promise.all([
          apiClient.getDashboardSummary(),
          apiClient.getAdminProducts(0, 5),
          apiClient.getContacts(0, 5),
          apiClient.getContacts(0, 5, 'PENDING'),
        ]);
        if (!summaryRes.success || !summaryRes.data) {
          throw new Error(summaryRes.message || '加载仪表盘数据失败');
        }
        const summary = summaryRes.data;

        const recentProducts: FeedItem[] = (productsRes.success ? productsRes.data?.content ?? [] : []).map(p => ({
          label: translationEntry(p.translations, 'zh')?.name || translationEntry(p.translations, 'en')?.name || p.companyCode || '未命名',
          detail: `${translationEntry(p.seriesTranslations, 'zh')?.name || ''}  ${p.material || ''}`.trim(),
          time: p.createdAt ? new Date(p.createdAt).toLocaleDateString('zh-CN') : '-',
          href: `/admin/products?edit=${p.id}`,
        }));
        const recentContacts: FeedItem[] = (contactsRes.success ? contactsRes.data?.content ?? [] : []).map(x => ({
          label: x.name || x.email || '-',
          detail: `${x.company || ''}  ${x.subject || ''}`.trim(),
          time: x.createdAt ? new Date(x.createdAt).toLocaleDateString('zh-CN') : '-',
          href: '/admin/contacts',
          pending: x.status === 'PENDING',
        }));
        const pending: FeedItem[] = (pendingRes.success ? pendingRes.data?.content ?? [] : []).map(x => ({
          label: x.name || x.email || '-',
          detail: x.company || x.subject || '待回复',
          time: x.createdAt ? new Date(x.createdAt).toLocaleDateString('zh-CN') : '-',
          href: x.id ? `/admin/contacts?open=${x.id}` : '/admin/contacts',
          pending: true,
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
          available: { products: true, series: true, contacts: true, users: true, pending: !!pendingRes.success },
          pendingTotal: pendingRes.success ? (pendingRes.data?.totalElements ?? 0) : null,
          trend,
          recent: [...recentProducts, ...recentContacts],
          pending,
        };
      } catch (err) {
        console.error('Dashboard error:', err);
        throw err;
      }
    },
    [],
    '加载仪表盘数据失败，请刷新重试',
  );

  const stats = data?.stats ?? EMPTY_STATS;
  const available = data?.available ?? { products: false, series: false, contacts: false, users: false, pending: false };
  const trend = data?.trend ?? [];
  const recent = data?.recent ?? [];
  const pending = data?.pending ?? [];

  if (loading) {
    return (
      <div>
        <div className="mb-3 h-8 w-40 animate-pulse rounded-2xl" style={{ background: 'var(--surface-raised)' }} />
        <div className="admin-metrics" aria-hidden>
          {[1, 2, 3, 4].map(i => <div key={i} className="admin-metric is-static h-24 animate-pulse" />)}
        </div>
      </div>
    );
  }

  const trendMax = Math.max(1, ...trend.flatMap(t => [t.products, t.contacts, t.users]));
  const productDelta = available.products ? monthLine(stats.products.monthly) : null;
  const userDelta = available.users ? monthLine(stats.users.monthly) : null;
  const cards: { key: string; label: string; value: string; delta: { text: string; tone: 'up' | 'flat' } | null }[] = [
    { key: 'products', label: '产品', value: available.products ? String(stats.products.total) : '—', delta: productDelta },
    {
      key: 'pending',
      label: '待处理联系',
      value: available.pending && data?.pendingTotal != null ? String(data.pendingTotal) : '—',
      delta: available.pending
        ? { text: (data?.pendingTotal ?? 0) > 0 ? '当前待回复' : '没有待回复', tone: 'flat' }
        : null,
    },
    { key: 'users', label: '用户', value: available.users ? String(stats.users.total) : '—', delta: userDelta },
    { key: 'series', label: '系列', value: available.series ? String(stats.series) : '—', delta: null },
  ];

  return (
    <div>
      {error && <InlineError message={error} onRetry={reload} />}

      <AdminPageHead
        eyebrow="工作台"
        title="总览"
        meta="今天的内容与询盘情况"
        actions={(
          <>
            <Link href="/admin/logs" className="admin-btn-ghost text-sm">查看日志</Link>
            <Link href="/admin/products/new" className="admin-btn-primary text-sm">新增产品</Link>
          </>
        )}
      />

      <div className="admin-metrics" aria-label="概览指标">
        {cards.map(card => (
          <Link
            key={card.key}
            href={card.key === 'products' ? '/admin/products' : card.key === 'pending' ? '/admin/contacts?status=PENDING' : card.key === 'users' ? '/admin/users' : '/admin/dict'}
            className="admin-metric is-static is-link"
          >
            <p className="admin-metric-k">{card.label}</p>
            <p className="admin-metric-v">{card.value}</p>
            {card.delta ? <p className={`admin-metric-d is-${card.delta.tone}`}>{card.delta.text}</p> : null}
          </Link>
        ))}
      </div>

      <div className="admin-split">
        <section className="admin-card">
          <div className="admin-card-head">
            <h2>待处理询盘</h2>
            <Link href="/admin/contacts">去联系</Link>
          </div>
          {pending.length === 0 ? (
            <AdminEmpty title="没有待处理的询盘" />
          ) : (
            <ul className="admin-todo">
              {pending.map((item, index) => (
                <li key={`${item.label}-${index}`}>
                  <Link href={item.href}>
                    <strong>{item.label}</strong>
                    <span className="sub">{item.detail}</span>
                  </Link>
                  <span className="admin-pill is-draft">待处理</span>
                  <time>{item.time}</time>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="admin-card">
          <div className="admin-card-head">
            <h2>最近内容</h2>
            <Link href="/admin/logs">全部日志</Link>
          </div>
          {recent.length === 0 ? (
            <AdminEmpty title="还没有动态" hint="发布产品或收到询盘后，会显示在这里。" />
          ) : (
            <ul className="admin-activity">
              {recent.map((item, index) => (
                <li key={`${item.href}-${item.label}-${index}`}>
                  <i className={`admin-dot${item.pending ? ' is-warn' : ''}`} aria-hidden />
                  <p>
                    <Link href={item.href}>{item.label}</Link>
                    {item.detail ? <span className="muted"> · {item.detail}</span> : null}
                  </p>
                  <time>{item.time}</time>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {trend.length > 0 && (
        <section className="admin-card admin-trend" aria-label="近 6 个月趋势">
          <div className="admin-card-head">
            <h2>近 6 个月趋势</h2>
          </div>
          <p className="mb-4 mt-1 px-4 text-caption" style={{ color: 'var(--muted)' }}>
            总数与近 6 个月新增均由服务端按月统计，「本月新增」同此口径。
          </p>
          {/* 柱图本身 aria-hidden（数据表才是读屏口径），但视觉用户此前只能逐根 hover title
              才知道颜色代表什么。图例把颜色含义一次性摊开，title 退为数值补充。 */}
          <ul className="mx-4 mb-3 flex flex-wrap items-center gap-x-4 gap-y-1" aria-hidden="true">
            {TREND_SERIES.map(series => (
              <li key={series.key} className="flex items-center gap-1.5 text-caption" style={{ color: 'var(--slate)' }}>
                <span
                  className="inline-block h-2.5 w-2.5 shrink-0 rounded-[var(--kv-radius-sm)]"
                  style={{ background: series.color }}
                />
                {series.label}
              </li>
            ))}
          </ul>
          <div className="mx-4 flex h-32 items-end gap-1" style={{ borderBottom: '1px solid var(--border-soft)' }} aria-hidden="true">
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
          <div className="mx-4 mt-2 flex gap-1">
            {trend.map(t => <div key={t.month} className="flex-1 text-center text-caption" style={{ color: 'var(--muted)' }}>{t.month}</div>)}
          </div>
          <div className="admin-trend-values px-4 pb-4">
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
    </div>
  );
}
