'use client';

import { memo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '@/lib/auth';
import { useAdminFetch } from '@/lib/useAdminFetch';
import { apiClient, type ProductResponse, type ContactResponse, type UserResponse } from '@/lib/api';
import { translationEntry } from '@/lib/translations';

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
const TREND_PRODUCTS_LIMIT = 500;
const TREND_CONTACTS_LIMIT = 200;
const TREND_USERS_LIMIT = 500;

const statDefs = [
  { key: 'products' as const, label: '产品总数', color: 'var(--accent-deep)', bg: 'var(--accent-soft)' },
  { key: 'contacts' as const, label: '联系表单', color: 'var(--success)', bg: 'var(--success-soft)' },
  { key: 'users' as const, label: '注册用户', color: 'var(--warning)', bg: 'var(--warning-soft)' },
  { key: 'series' as const, label: '产品系列', color: 'var(--admin-purple)', bg: 'var(--admin-purple-bg)' },
];

const StatCard = memo(function StatCard({ def, val, idx, available }: { def: typeof statDefs[0]; val: { total: number; monthly: number | null }; idx: number; available: boolean }) {
  const total = def.key === 'series' ? val.total : val.total;
  const monthly = val.monthly;
  // 取数失败时显示破折号：0 是一个"看起来可信"的错误答案，会把"接口挂了"读成"数据是空的"。
  const display = available ? total : '—';
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: idx * 0.06, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      className="admin-card p-6">
      <div className="flex items-center justify-between mb-4">
        <span className="text-xs font-medium tracking-wide uppercase" style={{ color: 'var(--admin-text-muted)' }}>{def.label}</span>
        <div className="w-9 h-9 rounded-2xl flex items-center justify-center" style={{ background: def.bg, color: def.color }}>
          <span className="text-sm font-bold">{display}</span>
        </div>
      </div>
      <p className="text-3xl font-semibold tracking-tight" style={{ color: 'var(--admin-text)' }}>{display}</p>
      <div className="flex items-center gap-1.5 mt-2 h-5">
        {available && monthly != null && monthly > 0 && (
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
                    className="flex items-center gap-3 py-2.5 px-3 -mx-3 rounded-2xl transition-colors group hover:bg-[var(--admin-bg-hover)]">
                    <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: color }} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium truncate" style={{ color: 'var(--admin-text)' }}>{item.label}</p>
                      <p className="text-xs truncate mt-0.5" style={{ color: 'var(--admin-text-muted)' }}>{item.detail}</p>
                    </div>
                    <span className="text-xs flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" style={{ color: 'var(--admin-text-muted)' }}>{item.time}</span>
                  </Link>
                ) : (
                  <div className="flex items-center gap-3 py-2.5 px-3 -mx-3 rounded-2xl transition-colors group hover:bg-[var(--admin-bg-hover)]">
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

        // Build 6-month trend
        const months: { label: string; start: Date; end: Date }[] = [];
        for (let i = 5; i >= 0; i--) {
          const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
          months.push({ label: `${d.getMonth() + 1}月`, start: d, end: new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59) });
        }
        const trend: TrendData = months.map(m => ({
          month: m.label,
          products: (allProducts ?? []).filter(p => p.createdAt && new Date(p.createdAt) >= m.start && new Date(p.createdAt) <= m.end).length,
          contacts: (allContacts ?? []).filter(c => c.createdAt && new Date(c.createdAt) >= m.start && new Date(c.createdAt) <= m.end).length,
          users: (allUsers ?? []).filter(u => u.createdAt && new Date(u.createdAt) >= m.start && new Date(u.createdAt) <= m.end).length,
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
      <div className="space-y-6">
        <div className="h-8 w-40 rounded-2xl animate-pulse" style={{ background: 'var(--admin-bg-card)' }} />
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
          {[1,2,3,4].map(i => <div key={i} className="admin-card p-6 animate-pulse"><div className="h-4 w-16 rounded-2xl mb-4" style={{ background: 'var(--admin-bg-hover)' }} /><div className="h-8 w-20 rounded-2xl" style={{ background: 'var(--admin-bg-hover)' }} /></div>)}
        </div>
      </div>
    );
  }

  const sv = [stats.products, stats.contacts, stats.users, { total: stats.series, monthly: null as number | null }];

  // Trend chart — find max value for scaling
  const trendMax = Math.max(1, ...trend.flatMap(t => [t.products, t.contacts, t.users]));

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-4 rounded-2xl text-sm flex items-center gap-2"
          style={{ background: 'rgba(239,68,68,0.08)', color: 'var(--danger)' }}>
          {error}
          <button onClick={reload} className="ms-auto text-xs underline cursor-pointer">重试</button>
        </div>
      )}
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
      {/*
        `sv[i]!`：`statDefs`（:31）与 `sv`（:214）是**必须等长的平行数组**——两者一一对应，
        长度不一致时 StatCard 会读到 undefined 再取 `.total` 而崩。非空断言在此表达这条不变量；
        改其中一个数组时必须同步改另一个。
      */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {statDefs.map((def, i) => <StatCard key={def.key} def={def} val={sv[i]!} idx={i} available={available[def.key]} />)}
      </div>

      {/* Trend Chart */}
      {trend.length > 0 && (
        <div className="admin-card p-6">
          <h2 className="text-sm font-semibold tracking-tight mb-1" style={{ color: 'var(--admin-text)' }}>近 6 个月趋势</h2>
          {/* C9：趋势与「本月新增」都只基于本次拉回的明细（上限见 TREND_*_LIMIT），
              数据超过上限时它们会偏小。这里明说口径，避免把"抽样统计"读成"全量"。 */}
          <p className="text-[11px] mb-4" style={{ color: 'var(--admin-text-muted)' }}>
            基于最多最近 {TREND_PRODUCTS_LIMIT} 条产品 / {TREND_CONTACTS_LIMIT} 条联系记录 / {TREND_USERS_LIMIT} 位用户的明细统计（超出部分不计入；「本月新增」同此口径）
          </p>
          <div className="flex items-end gap-1 h-32" style={{ borderBottom: '1px solid var(--admin-border)' }}>
            {trend.map((t, i) => (
              <div key={i} className="flex-1 flex items-end justify-center gap-[2px] h-full pb-0.5">
                <div className="w-[10px] rounded-t-sm transition-all duration-700" style={{ height: `${(t.products / trendMax) * 100}%`, background: 'var(--accent)', minHeight: t.products > 0 ? 2 : 0 }} title={`产品: ${t.products}`} />
                <div className="w-[10px] rounded-t-sm transition-all duration-700" style={{ height: `${(t.contacts / trendMax) * 100}%`, background: 'var(--success)', minHeight: t.contacts > 0 ? 2 : 0 }} title={`联系: ${t.contacts}`} />
                <div className="w-[10px] rounded-t-sm transition-all duration-700" style={{ height: `${(t.users / trendMax) * 100}%`, background: 'var(--warning)', minHeight: t.users > 0 ? 2 : 0 }} title={`用户: ${t.users}`} />
              </div>
            ))}
          </div>
          <div className="flex gap-1 mt-2">
            {trend.map((t, i) => <div key={i} className="flex-1 text-center"><span className="text-[10px]" style={{ color: 'var(--admin-text-muted)' }}>{t.month}</span></div>)}
          </div>
          <div className="flex items-center justify-center gap-6 mt-4">
            <span className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--admin-text-muted)' }}><span className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--accent)' }} /> 产品</span>
            <span className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--admin-text-muted)' }}><span className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--success)' }} /> 联系</span>
            <span className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--admin-text-muted)' }}><span className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--warning)' }} /> 用户</span>
          </div>
        </div>
      )}

      {/* Content Grid — 3:2 ratio on desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <div className="lg:col-span-3 space-y-4">
          <RecentList title="最近产品" href="/admin/products" items={recentProducts} color="var(--accent-deep)" empty="暂无产品数据" />
        </div>
        <div className="lg:col-span-2 space-y-4">
          <RecentList title="最近联系" href="/admin/contacts" items={recentContacts} color="var(--success)" empty="暂无联系数据" />
        </div>
      </div>
    </div>
  );
}
