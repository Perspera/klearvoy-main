import { useEffect, useState } from 'preact/hooks';
import { adminFetch, CONTACT_STATUS_LABELS, formatBytes, LANGS, LANG_NAMES, PRODUCT_STATUS_LABELS } from './adminApi';
import type { AdminTab, NavFilter } from './AdminShell';

interface Props {
  onNavigate: (tab: AdminTab, filter?: NavFilter) => void;
  onToast: (msg: string, isErr?: boolean) => void;
}

export default function DashboardView({ onNavigate, onToast }: Props) {
  const [summary, setSummary] = useState<any>(null);
  const [health, setHealth] = useState<any>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  function load() {
    setLoading(true);
    setError('');
    Promise.all([
      adminFetch('/api/klearvoy/admin/dashboard/summary'),
      adminFetch('/api/klearvoy/admin/health/readiness'),
    ])
      .then(([s, h]) => {
        setSummary(s);
        setHealth(h);
      })
      .catch((e: any) => {
        const msg = e?.message || '总览数据加载失败';
        setError(msg);
        onToast(msg, true);
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, []);

  if (error && !summary) {
    return (
      <div class="admin-top">
        <div>
          <h1 class="admin-page-title">工作台总览</h1>
          <p class="admin-top-meta" style="color:var(--danger)">{error}</p>
        </div>
        <div class="admin-top-actions">
          <button type="button" class="admin-btn-primary" onClick={load}>重新加载</button>
        </div>
      </div>
    );
  }

  if (loading || !summary) {
    return <div class="admin-top"><p class="admin-top-meta">正在加载总览数据...</p></div>;
  }

  const kpis: { label: string; value: number; delta?: number; tab: AdminTab; filter?: NavFilter }[] = [
    { label: '在售产品', value: summary.products_active ?? 0, delta: summary.products_this_month, tab: 'products', filter: { status: 'ACTIVE' } },
    { label: '草稿产品', value: summary.products_draft ?? 0, tab: 'products', filter: { status: 'DRAFT' } },
    { label: '回收站产品', value: summary.products_deleted ?? 0, tab: 'products', filter: { deleted: 'only' } },
    { label: '待处理询盘', value: summary.open_contacts ?? 0, delta: summary.contacts_this_month, tab: 'contacts', filter: { status: 'NEW' } },
    { label: '待审核采购商', value: summary.pending_users ?? 0, delta: summary.users_this_month, tab: 'users', filter: { pending: true } },
    { label: '已发布案例', value: summary.cases_published ?? 0, tab: 'cases' },
    { label: '已发布新闻', value: summary.news_published ?? 0, tab: 'news' },
    { label: '待发邮件', value: summary.email_pending ?? 0, tab: 'settings' },
  ];

  const trends: { month: string; products: number; contacts: number; users: number }[] = summary.trends || [];
  const maxTrend = Math.max(1, ...trends.map((t) => Math.max(t.products, t.contacts, t.users)));
  const recentContacts: any[] = summary.recent_contacts || [];
  const recentProducts: any[] = summary.recent_products || [];

  return (
    <div>
      <div class="admin-top">
        <div>
          <h1 class="admin-page-title">工作台总览</h1>
          <p class="admin-top-meta">轻量化单文件数据引擎 · 实时同步前台数据</p>
        </div>
        <div class="admin-top-actions">
          <button type="button" class="admin-btn-primary" onClick={() => onNavigate('products', { openCreate: true })}>+ 新增产品</button>
          <button type="button" class="admin-btn-ghost" onClick={() => onNavigate('logs')}>查看日志</button>
          <a href="/api/klearvoy/admin/export/products" class="admin-btn-ghost">导出产品表格</a>
          <a href="/api/klearvoy/admin/export/contacts" class="admin-btn-ghost">导出询盘表格</a>
        </div>
      </div>

      <div class="admin-kpi-grid">
        {kpis.map((k) => (
          <button key={k.label} type="button" class="admin-kpi" onClick={() => onNavigate(k.tab, k.filter)}>
            <div class="k">{k.label}</div>
            <div style="display:flex;align-items:baseline;gap:8px">
              <div class="v">{k.value}</div>
              {typeof k.delta === 'number' && k.delta > 0 && (
                <span class="admin-pill ok" style="font-size:10px">本月 +{k.delta}</span>
              )}
            </div>
          </button>
        ))}
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px;margin:0 20px 18px">
        <div class="admin-paper" style="margin:0">
          <div class="admin-toolbar" style="justify-content:space-between">
            <strong>待处理询盘</strong>
            <button type="button" class="admin-btn-ghost" style="min-height:26px;font-size:12px" onClick={() => onNavigate('contacts', { status: 'NEW' })}>全部询盘 →</button>
          </div>
          <div class="admin-paper-pad" style="display:grid;gap:8px">
            {recentContacts.length === 0 && (
              <p style="margin:0;color:var(--muted);font-size:13px">暂无待处理询盘</p>
            )}
            {recentContacts.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onNavigate('contacts', { openContactId: c.id })}
                style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 10px;border:1px solid var(--border-soft);border-radius:8px;background:#F8FBFA;cursor:pointer;text-align:start"
              >
                <div style="min-width:0">
                  <div style="font-size:13px;font-weight:600;color:var(--ink)">{c.name} <span style="font-weight:400;color:var(--muted)">{c.email}</span></div>
                  <div style="font-size:12px;color:var(--slate);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{c.subject || '无主题'}</div>
                </div>
                <span class={`admin-pill ${c.status === 'NEW' ? 'warn' : 'accent'}`}>{CONTACT_STATUS_LABELS[c.status] || c.status}</span>
              </button>
            ))}
          </div>
        </div>

        <div class="admin-paper" style="margin:0">
          <div class="admin-toolbar" style="justify-content:space-between">
            <strong>最近更新产品</strong>
            <button type="button" class="admin-btn-ghost" style="min-height:26px;font-size:12px" onClick={() => onNavigate('products')}>全部产品 →</button>
          </div>
          <div class="admin-paper-pad" style="display:grid;gap:8px">
            {recentProducts.length === 0 && (
              <p style="margin:0;color:var(--muted);font-size:13px">暂无产品记录</p>
            )}
            {recentProducts.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onNavigate('products', { editId: p.id })}
                style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 10px;border:1px solid var(--border-soft);border-radius:8px;background:#F8FBFA;cursor:pointer;text-align:start"
              >
                <div style="min-width:0">
                  <div style="font-size:13px;font-weight:600;color:var(--ink)">{p.name_zh || p.name_en || p.company_code}</div>
                  <div style="font-size:11px;color:var(--muted)">{p.company_code} · {(p.updated || '').slice(0, 10)}</div>
                </div>
                <span class={`admin-pill ${p.status === 'ACTIVE' ? 'ok' : p.status === 'DRAFT' ? 'warn' : 'neutral'}`}>{PRODUCT_STATUS_LABELS[p.status] || p.status}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {trends.length > 0 && (
        <div class="admin-paper">
          <div class="admin-toolbar" style="justify-content:space-between">
            <strong>近 6 个月趋势</strong>
            <div style="display:flex;gap:12px;font-size:11px;color:var(--muted)">
              <span><i style="display:inline-block;width:8px;height:8px;border-radius:2px;background:#2F8A76;margin-inline-end:4px" />产品</span>
              <span><i style="display:inline-block;width:8px;height:8px;border-radius:2px;background:#D97706;margin-inline-end:4px" />询盘</span>
              <span><i style="display:inline-block;width:8px;height:8px;border-radius:2px;background:#4F46E5;margin-inline-end:4px" />采购商</span>
            </div>
          </div>
          <div class="admin-paper-pad">
            <div style="display:grid;grid-template-columns:repeat(6,1fr);gap:12px;align-items:end;height:120px;padding:8px 0">
              {trends.map((t) => (
                <div key={t.month} style="display:flex;flex-direction:column;align-items:center;gap:6px;height:100%">
                  <div style="flex:1;display:flex;align-items:end;gap:4px;width:100%;justify-content:center">
                    <div title={`产品 ${t.products}`} style={`width:10px;border-radius:3px 3px 0 0;background:#2F8A76;height:${Math.max(2, (t.products / maxTrend) * 100)}%`} />
                    <div title={`询盘 ${t.contacts}`} style={`width:10px;border-radius:3px 3px 0 0;background:#D97706;height:${Math.max(2, (t.contacts / maxTrend) * 100)}%`} />
                    <div title={`采购商 ${t.users}`} style={`width:10px;border-radius:3px 3px 0 0;background:#4F46E5;height:${Math.max(2, (t.users / maxTrend) * 100)}%`} />
                  </div>
                  <span style="font-size:11px;color:var(--muted)">{t.month.slice(5)}月</span>
                </div>
              ))}
            </div>
            <table class="admin-table" style="margin-top:8px">
              <thead><tr><th>月份</th><th>新增产品</th><th>新增询盘</th><th>新增采购商</th></tr></thead>
              <tbody>
                {trends.map((t) => (
                  <tr key={t.month}><td>{t.month}</td><td>{t.products}</td><td>{t.contacts}</td><td>{t.users}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div class="admin-paper">
        <div class="admin-toolbar" style="justify-content:space-between">
          <strong>10 语言译文审核进度</strong>
          <button type="button" class="admin-btn-ghost" onClick={() => onNavigate('translations')}>进入翻译工作台 →</button>
        </div>
        <div class="admin-paper-pad" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px">
          {LANGS.map((l) => {
            const st = summary.i18n_progress?.[l] || { reviewed: 0, draft: 0 };
            const total = st.reviewed + st.draft;
            const pct = total > 0 ? Math.round((st.reviewed / total) * 100) : 0;
            return (
              <div key={l} style="border:1px solid var(--border-soft);border-radius:10px;padding:10px 12px;background:#F8FBFA">
                <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:600">
                  <span>{LANG_NAMES[l] || l}</span>
                  <span style="color:var(--accent-deep)">{pct}%</span>
                </div>
                <div style="height:6px;background:#E1EAE5;border-radius:99px;overflow:hidden;margin:6px 0">
                  <div style={`height:100%;width:${pct}%;background:var(--accent)`} />
                </div>
                <div style="font-size:11px;color:var(--muted)">
                  已审 {st.reviewed} · 草稿 {st.draft}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {health && (
        <div class="admin-paper">
          <div class="admin-toolbar"><strong>系统运行状态</strong></div>
          <div class="admin-paper-pad" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;font-size:13px">
            <div><span style="color:var(--muted)">数据库体积：</span><strong>{formatBytes(health.db_size_bytes)}</strong></div>
            <div><span style="color:var(--muted)">运行日志体积：</span><strong>{formatBytes(health.wal_size_bytes)}</strong></div>
            <div><span style="color:var(--muted)">对象存储：</span><span class={`admin-pill ${health.s3_configured ? 'ok' : 'warn'}`}>{health.s3_configured ? '已启用' : '未配置'}</span></div>
            <div><span style="color:var(--muted)">智能翻译：</span><span class={`admin-pill ${health.translation_enabled ? 'ok' : 'neutral'}`}>{health.translation_enabled ? health.translation_model : '已关闭'}</span></div>
            <div><span style="color:var(--muted)">邮件服务：</span><span class={`admin-pill ${health.smtp_configured && health.mail_enabled ? 'ok' : 'neutral'}`}>{health.smtp_configured && health.mail_enabled ? '已启用' : '未开启'}</span></div>
            <div><span style="color:var(--muted)">待发 / 失败邮件：</span><strong>{health.email_pending} / {health.email_failed}</strong></div>
          </div>
        </div>
      )}
    </div>
  );
}
