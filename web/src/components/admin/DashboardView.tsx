import { useEffect, useState } from 'preact/hooks';
import { adminFetch, formatBytes, LANGS } from './adminApi';
import type { AdminTab } from './AdminShell';

interface Props {
  onNavigate: (tab: AdminTab) => void;
  onToast: (msg: string, isErr?: boolean) => void;
  onPublish: () => void;
  publishing: boolean;
}

export default function DashboardView({ onNavigate, onToast, onPublish, publishing }: Props) {
  const [summary, setSummary] = useState<any>(null);
  const [health, setHealth] = useState<any>(null);

  useEffect(() => {
    Promise.all([
      adminFetch('/api/klearvoy/admin/dashboard/summary'),
      adminFetch('/api/klearvoy/admin/health/readiness'),
    ])
      .then(([s, h]) => {
        setSummary(s);
        setHealth(h);
      })
      .catch((e) => onToast(e.message, true));
  }, []);

  if (!summary) {
    return <div class="admin-top"><p class="admin-top-meta">正在加载总览数据...</p></div>;
  }

  const kpis: { label: string; value: number; tab: AdminTab }[] = [
    { label: '在售产品', value: summary.products_active ?? 0, tab: 'products' },
    { label: '草稿产品', value: summary.products_draft ?? 0, tab: 'products' },
    { label: '回收站产品', value: summary.products_deleted ?? 0, tab: 'products' },
    { label: '待处理询盘', value: summary.open_contacts ?? 0, tab: 'contacts' },
    { label: '待审核采购商', value: summary.pending_users ?? 0, tab: 'users' },
    { label: '已发布案例', value: summary.cases_published ?? 0, tab: 'cases' },
    { label: '已发布新闻', value: summary.news_published ?? 0, tab: 'news' },
    { label: '待发邮件', value: summary.email_pending ?? 0, tab: 'settings' },
  ];

  return (
    <div>
      <div class="admin-top">
        <div>
          <h1 class="admin-page-title">工作台总览</h1>
          <p class="admin-top-meta">PocketBase 单二进制引擎 · 10 语言静态站数据状态</p>
        </div>
        <div class="admin-top-actions">
          <a href="/api/klearvoy/admin/export/products" class="admin-btn-ghost">导出产品 CSV</a>
          <a href="/api/klearvoy/admin/export/contacts" class="admin-btn-ghost">导出询盘 CSV</a>
          <button type="button" class="admin-btn-primary" disabled={publishing} onClick={onPublish}>
            {publishing ? '发布中...' : '一键发布前台'}
          </button>
        </div>
      </div>

      <div class="admin-kpi-grid">
        {kpis.map((k) => (
          <button key={k.label} type="button" class="admin-kpi" onClick={() => onNavigate(k.tab)}>
            <div class="k">{k.label}</div>
            <div class="v">{k.value}</div>
          </button>
        ))}
      </div>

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
                  <span>{l.toUpperCase()}</span>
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
            <div><span style="color:var(--muted)">SQLite 库大小：</span><strong>{formatBytes(health.db_size_bytes)}</strong></div>
            <div><span style="color:var(--muted)">WAL 日志：</span><strong>{formatBytes(health.wal_size_bytes)}</strong></div>
            <div><span style="color:var(--muted)">OSS S3 存储：</span><span class={`admin-pill ${health.s3_configured ? 'ok' : 'warn'}`}>{health.s3_configured ? '已启用' : '未配置'}</span></div>
            <div><span style="color:var(--muted)">AI 机翻：</span><span class={`admin-pill ${health.translation_enabled ? 'ok' : 'neutral'}`}>{health.translation_enabled ? health.translation_model : '已关闭'}</span></div>
            <div><span style="color:var(--muted)">SMTP 邮件：</span><span class={`admin-pill ${health.smtp_configured && health.mail_enabled ? 'ok' : 'neutral'}`}>{health.smtp_configured && health.mail_enabled ? '已启用' : '未开启'}</span></div>
            <div><span style="color:var(--muted)">待发 / 失败邮件：</span><strong>{health.email_pending} / {health.email_failed}</strong></div>
          </div>
        </div>
      )}
    </div>
  );
}
