'use client';

import type { ComponentType } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth';
import { useAdminFetch } from '@/lib/useAdminFetch';
import { apiClient, type ProductResponse, type ContactResponse, type UserResponse } from '@/lib/api';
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

/** 仪表盘一次取数产出的全部数据（4 个接口 + 派生出的趋势/最近列表）。 */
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
 * 趋势图 / 「本月新增」的取数上限。
 *
 * 本轮不新增后端聚合端点，明细只能在客户端拉回来现算，因此必须有个上限；超过上限的部分
 * **不会进入统计**。这里把数字提成常量，**同时**用于请求与界面标注（见趋势卡片副标题），
 * 免得改了取数忘了改文案、界面继续声称一个不成立的 N。
 */
const TREND_SERIES = [
  { key: 'products' as const, label: '产品', color: 'var(--accent)' },
  { key: 'contacts' as const, label: '联系', color: 'var(--success)' },
  { key: 'users' as const, label: '用户', color: 'var(--warning)' },
];

const TREND_PRODUCTS_LIMIT = 500;
const TREND_CONTACTS_LIMIT = 200;
const TREND_USERS_LIMIT = 500;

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

  // 取数走 lib/useAdminFetch（OP-12）：effect 里不再直接 setState，也不需要白条 disable。
  // 4 个接口 + 由它们派生的趋势/最近列表一起产出，页面只负责渲染。
  const { data, loading, error, reload } = useAdminFetch<DashboardData>(
    async () => {
      try {
        const [productsRes, seriesRes, contactsRes, usersRes] = await Promise.all([
          apiClient.getAdminProducts(0, 1), apiClient.getSeries(),
          apiClient.getContacts(0, TREND_CONTACTS_LIMIT), apiClient.getUsers(0, TREND_USERS_LIMIT),
        ]);
        const now = new Date();
        const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
        let pt = 0, pm = 0;
        let allProducts: ProductResponse[] = [];
        let allContacts: ContactResponse[] = [];
        let allUsers: UserResponse[] = [];
        let recentProducts: RecentItem[] = [];
        let recentContacts: RecentItem[] = [];
        if (productsRes.success && productsRes.data) {
          const pd = productsRes.data;
          pt = pd.totalElements ?? 0;
          if (pt > 0) {
            const ar = await apiClient.getAdminProducts(0, Math.min(pt, TREND_PRODUCTS_LIMIT));
            if (ar.success && ar.data) {
              allProducts = ar.data.content ?? [];
              pm = allProducts.filter(p => p.createdAt && new Date(p.createdAt) >= firstDayOfMonth).length;
              recentProducts = allProducts.slice(0, 5).map(p => ({
                // B11：名称/系列名已迁到翻译表；管理端按**数据口径**取具体语言（不做公开页的回退）。
                label: translationEntry(p.translations, 'zh')?.name || translationEntry(p.translations, 'en')?.name || p.companyCode || '未命名',
                detail: `${translationEntry(p.seriesTranslations, 'zh')?.name || ''}  ${p.material || ''}`,
                time: p.createdAt ? new Date(p.createdAt).toLocaleDateString('zh-CN') : '-',
                href: `/admin/products/${p.id}/edit`,
              }));
            }
          }
        }
        let sc = 0;
        if (seriesRes.success && seriesRes.data) sc = seriesRes.data.length;
        let ct = 0, cm = 0;
        if (contactsRes.success && contactsRes.data) {
          allContacts = contactsRes.data.content ?? [];
          ct = contactsRes.data.totalElements ?? allContacts.length;
          cm = allContacts.filter(x => x.createdAt && new Date(x.createdAt) >= firstDayOfMonth).length;
          recentContacts = allContacts.slice(0, 5).map(x => ({
            label: x.name || x.email || '-', detail: `${x.company || ''}  ${x.subject || ''}`,
            time: x.createdAt ? new Date(x.createdAt).toLocaleDateString('zh-CN') : '-',
            // 联系没有单条路由，整行只能回到列表；不要假装能打开某一条。
            href: '/admin/contacts',
          }));
        }
        let ut = 0, um = 0;
        if (usersRes.success && usersRes.data) {
          // 用户列表已改分页：content 是本页数据，总数必须取 totalElements
          // （此前按数组长度算，分页后会把"用户总数"静默变成"第一页条数"）。
          const ud = usersRes.data;
          allUsers = ud.content ?? [];
          ut = ud.totalElements ?? allUsers.length;
          um = allUsers.filter(x => x.createdAt && new Date(x.createdAt) >= firstDayOfMonth).length;
        }

        const months: { label: string; start: Date; end: Date }[] = [];
        for (let i = 5; i >= 0; i--) {
          const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
          months.push({ label: `${d.getMonth() + 1}月`, start: d, end: new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59) });
        }
        const trend: TrendData = months.map(m => ({
          month: m.label,
          products: allProducts.filter(p => p.createdAt && new Date(p.createdAt) >= m.start && new Date(p.createdAt) <= m.end).length,
          contacts: allContacts.filter(c => c.createdAt && new Date(c.createdAt) >= m.start && new Date(c.createdAt) <= m.end).length,
          users: allUsers.filter(u => u.createdAt && new Date(u.createdAt) >= m.start && new Date(u.createdAt) <= m.end).length,
        }));

        return {
          stats: { products: { total: pt, monthly: pm }, series: sc, contacts: { total: ct, monthly: cm }, users: { total: ut, monthly: um } },
          available: {
            products: productsRes.success && !!productsRes.data,
            series: seriesRes.success && !!seriesRes.data,
            contacts: contactsRes.success && !!contactsRes.data,
            users: usersRes.success && !!usersRes.data,
          },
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
            {/* C9：趋势与「本月新增」都只基于本次拉回的明细（上限见 TREND_*_LIMIT），
                数据超过上限时它们会偏小。这里明说口径，避免把"抽样统计"读成"全量"。 */}
            <p className="mb-4 mt-1 text-caption" style={{ color: 'var(--muted)' }}>
              基于最多最近 {TREND_PRODUCTS_LIMIT} 条产品 / {TREND_CONTACTS_LIMIT} 条联系记录 / {TREND_USERS_LIMIT} 位用户的明细统计（超出部分不计入；「本月新增」同此口径）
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
            {/* KV-13：柱子只有 title，读屏只能听到月份。补一张仅供读屏的数值表。 */}
            <table className="sr-only">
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
