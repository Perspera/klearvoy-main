import { useEffect, useState } from 'preact/hooks';
import {
  adminFetch,
  CONTACT_STATUS_LABELS,
  LANGS,
  LANG_NAMES,
  LANG_SHORT,
  REVIEW_STATUS_LABELS,
  TRANSLATION_FIELD_LABELS,
  USER_ROLE_LABELS,
} from './adminApi';

interface Props {
  onToast: (msg: string, isErr?: boolean) => void;
  onContactsChanged?: (count: number) => void;
}

export function ContactsView({ onToast, onContactsChanged }: Props) {
  const [items, setItems] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [editing, setEditing] = useState<any | null>(null);

  async function load() {
    try {
      const qs = statusFilter ? `?status=${statusFilter}&size=100` : '?size=100';
      const data = await adminFetch(`/api/klearvoy/admin/contacts${qs}`);
      setItems(data.items || []);
      onContactsChanged?.(data.open_count ?? 0);
    } catch (e: any) {
      onToast(e.message, true);
    }
  }
  useEffect(() => { load(); }, [statusFilter]);

  async function saveReply() {
    if (!editing) return;
    try {
      await adminFetch(`/api/klearvoy/admin/contacts/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: editing.status,
          admin_reply: editing.admin_reply || '',
          expected_updated: editing.updated,
        }),
      });
      onToast('询盘处理已保存');
      setEditing(null);
      load();
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  return (
    <div>
      <div class="admin-top">
        <div>
          <h1 class="admin-page-title">联系询盘</h1>
          <p class="admin-top-meta">支持并发防覆盖校验与安全表格导出</p>
        </div>
        <div class="admin-top-actions">
          <a href="/api/klearvoy/admin/export/contacts" class="admin-btn-ghost">导出询盘表格</a>
        </div>
      </div>

      <div class="admin-paper">
        <div class="admin-toolbar">
          {['', 'NEW', 'PROCESSING', 'REPLIED', 'CLOSED'].map((st) => (
            <button
              key={st || 'ALL'}
              type="button"
              onClick={() => setStatusFilter(st)}
              class={`admin-lang-tab ${statusFilter === st ? 'active' : ''}`}
            >
              {st ? CONTACT_STATUS_LABELS[st] || st : '全部'}
            </button>
          ))}
        </div>

        <table class="admin-table">
          <thead><tr><th>客户</th><th>公司</th><th>主题</th><th>状态</th><th>时间</th><th>操作</th></tr></thead>
          <tbody>
            {items.map((c) => (
              <tr key={c.id}>
                <td><strong>{c.name}</strong><div style="font-size:11px;color:var(--muted)">{c.email}</div></td>
                <td>{c.company || '-'}</td>
                <td>{c.subject || '-'}</td>
                <td><span class={`admin-pill ${c.status === 'NEW' ? 'warn' : c.status === 'REPLIED' ? 'ok' : 'neutral'}`}>{CONTACT_STATUS_LABELS[c.status] || c.status}</span></td>
                <td style="font-size:12px;color:var(--muted)">{(c.created || '').slice(0, 16)}</td>
                <td><button type="button" class="admin-btn-ghost" style="min-height:28px;font-size:12px" onClick={() => setEditing({ ...c })}>查看 / 回复</button></td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr><td colSpan={6} style="text-align:center;color:var(--muted);padding:32px">暂无询盘</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {editing && (
        <div class="admin-drawer-root">
          <button type="button" class="admin-drawer-overlay" onClick={() => setEditing(null)} />
          <div class="admin-drawer">
            <div class="admin-drawer-head">
              <h2>询盘详情 · {editing.name}</h2>
              <button type="button" class="admin-btn-ghost" onClick={() => setEditing(null)}>关闭</button>
            </div>
            <div class="admin-drawer-body" style="display:grid;gap:12px">
              <div style="font-size:13px;background:#F8FBFA;padding:12px;border-radius:10px;border:1px solid var(--border-soft)">
                <div><strong>邮箱：</strong>{editing.email}</div>
                <div><strong>电话：</strong>{editing.phone || '-'}</div>
                <div><strong>公司：</strong>{editing.company || '-'}</div>
                <div style="margin-top:8px;white-space:pre-wrap">{editing.message}</div>
              </div>
              <label style="font-size:12px">状态
                <select class="admin-select mt-1" value={editing.status} onChange={(e) => setEditing({ ...editing, status: (e.target as HTMLSelectElement).value })}>
                  <option value="NEW">新询盘</option>
                  <option value="PROCESSING">处理中</option>
                  <option value="REPLIED">已回复</option>
                  <option value="CLOSED">已关闭</option>
                </select>
              </label>
              <label style="font-size:12px">管理员回复记录
                <textarea class="admin-textarea mt-1" rows={4} value={editing.admin_reply || ''} onInput={(e) => setEditing({ ...editing, admin_reply: (e.target as HTMLTextAreaElement).value })} />
              </label>
            </div>
            <div class="admin-drawer-foot">
              <button type="button" class="admin-btn-ghost" onClick={() => setEditing(null)}>取消</button>
              <button type="button" class="admin-btn-primary" onClick={saveReply}>保存回复</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function TranslationsView({ onToast }: { onToast: (msg: string, isErr?: boolean) => void }) {
  const [type, setType] = useState('products');
  const [items, setItems] = useState<any[]>([]);
  const [active, setActive] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const data = await adminFetch(`/api/klearvoy/admin/translations/${type}`);
      setItems(data.items || []);
    } catch (e: any) {
      onToast(e.message, true);
    }
  }
  useEffect(() => { setActive(null); load(); }, [type]);

  const fieldsFor = (t: string, item: any) => {
    if (t === 'cases') return ['title', 'description'];
    if (t === 'news') return ['title', 'summary', 'content'];
    if (t === 'dictionaries' && item.type === 'style') {
      return ['name', 'description', 'style_keywords', 'target_customers', 'price_positioning', 'design_features'];
    }
    if (t === 'dictionaries') return ['name'];
    return ['name', 'description'];
  };

  async function testAI() {
    setBusy(true);
    try {
      const r = await adminFetch('/api/klearvoy/admin/translations/test', { method: 'POST' });
      onToast(`翻译接口连通正常：${r.reply}`);
    } catch (e: any) {
      onToast(e.message, true);
    } finally {
      setBusy(false);
    }
  }

  async function generateAI() {
    if (!active) return;
    setBusy(true);
    try {
      const r = await adminFetch(`/api/klearvoy/admin/translations/${type}/${active.id}/generate`, {
        method: 'POST',
        body: JSON.stringify({ source_lang: 'en' }),
      });
      const updatedNames = (r.updated || []).map((k: string) => LANG_NAMES[k] || k).join('、') || '无';
      const skippedNames = (r.skipped_reviewed || []).map((k: string) => LANG_NAMES[k] || k).join('、') || '无';
      onToast(`已完成翻译：${updatedNames}（已跳过已审核：${skippedNames}）`);
      await load();
      const fresh = await adminFetch(`/api/klearvoy/admin/translations/${type}`);
      setActive((fresh.items || []).find((x: any) => x.id === active.id) || null);
    } catch (e: any) {
      onToast(e.message, true);
    } finally {
      setBusy(false);
    }
  }

  async function saveLang(lang: string, status: 'REVIEWED' | 'DRAFT', fields: Record<string, string>) {
    if (!active) return;
    try {
      await adminFetch(`/api/klearvoy/admin/translations/${type}/${active.id}/${lang}/review`, {
        method: 'POST',
        body: JSON.stringify({ review_status: status, fields }),
      });
      onToast(`${LANG_NAMES[lang] || lang} 已保存为${REVIEW_STATUS_LABELS[status] || status}`);
      const fresh = await adminFetch(`/api/klearvoy/admin/translations/${type}`);
      setItems(fresh.items || []);
      setActive((fresh.items || []).find((x: any) => x.id === active.id) || null);
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  return (
    <div>
      <div class="admin-top">
        <div>
          <h1 class="admin-page-title">10 语言翻译与校对</h1>
          <p class="admin-top-meta">智能翻译绝不覆盖人工「已审核」译文；仅「已审核」语种会在前台公开</p>
        </div>
        <div class="admin-top-actions">
          <button type="button" class="admin-btn-ghost" disabled={busy} onClick={testAI}>测试翻译连通性</button>
        </div>
      </div>

      <div class="admin-paper">
        <div class="admin-toolbar">
          {[
            ['products', '产品'],
            ['series', '系列'],
            ['dictionaries', '字典'],
            ['cases', '案例'],
            ['news', '新闻'],
          ].map(([k, l]) => (
            <button key={k} type="button" onClick={() => setType(k!)} class={`admin-lang-tab ${type === k ? 'active' : ''}`}>
              {l}
            </button>
          ))}
        </div>

        <table class="admin-table">
          <thead><tr><th>标识</th><th>英文名称</th><th>10 语言状态</th><th>操作</th></tr></thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.id}>
                <td><code>{it.label}</code></td>
                <td>{it.i18n?.en?.name || it.i18n?.en?.title || '-'}</td>
                <td>
                  <div style="display:flex;flex-wrap:wrap;gap:3px">
                    {LANGS.map((l) => {
                      const e = it.i18n?.[l];
                      const cls = !e ? 'neutral' : e.review_status === 'REVIEWED' ? 'ok' : 'warn';
                      return <span key={l} class={`admin-pill ${cls}`} title={LANG_NAMES[l] || l} style="font-size:10px;padding:1px 6px">{LANG_SHORT[l] || l}</span>;
                    })}
                  </div>
                </td>
                <td><button type="button" class="admin-btn-ghost" style="min-height:28px;font-size:12px" onClick={() => setActive(it)}>校对 / 机翻</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {active && (
        <div class="admin-drawer-root">
          <button type="button" class="admin-drawer-overlay" onClick={() => setActive(null)} />
          <div class="admin-drawer" style="width:min(760px,100%)">
            <div class="admin-drawer-head">
              <h2>翻译校对 · {active.label}</h2>
              <div style="display:flex;gap:8px">
                <button type="button" class="admin-btn-primary" disabled={busy} onClick={generateAI}>
                  {busy ? '翻译中...' : '智能翻译缺失/草稿'}
                </button>
                <button type="button" class="admin-btn-ghost" onClick={() => setActive(null)}>关闭</button>
              </div>
            </div>
            <div class="admin-drawer-body" style="display:grid;gap:12px">
              {LANGS.map((l) => {
                const entry = active.i18n?.[l] || {};
                const fields = fieldsFor(type, active);
                return (
                  <div key={`${active.id}-${l}`} style="border:1px solid var(--border);border-radius:10px;padding:12px;background:#F8FBFA">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
                      <strong style="font-size:13px">{LANG_NAMES[l] || l}</strong>
                      <span class={`admin-pill ${entry.review_status === 'REVIEWED' ? 'ok' : entry.review_status === 'DRAFT' ? 'warn' : 'neutral'}`}>
                        {REVIEW_STATUS_LABELS[entry.review_status || 'EMPTY'] || entry.review_status}
                      </span>
                    </div>
                    <div style="display:grid;gap:6px">
                      {fields.map((f) => (
                        <input
                          key={f}
                          id={`tr-${l}-${f}`}
                          class="admin-input"
                          placeholder={TRANSLATION_FIELD_LABELS[f] || f}
                          defaultValue={entry[f] || ''}
                        />
                      ))}
                    </div>
                    <div style="margin-top:8px;display:flex;gap:6px">
                      <button
                        type="button"
                        class="admin-btn-primary"
                        style="min-height:28px;font-size:12px"
                        onClick={() => {
                          const vals: Record<string, string> = {};
                          for (const f of fields) {
                            vals[f] = (document.getElementById(`tr-${l}-${f}`) as HTMLInputElement)?.value || '';
                          }
                          saveLang(l, 'REVIEWED', vals);
                        }}
                      >
                        标记为已审核
                      </button>
                      <button
                        type="button"
                        class="admin-btn-ghost"
                        style="min-height:28px;font-size:12px"
                        onClick={() => {
                          const vals: Record<string, string> = {};
                          for (const f of fields) {
                            vals[f] = (document.getElementById(`tr-${l}-${f}`) as HTMLInputElement)?.value || '';
                          }
                          saveLang(l, 'DRAFT', vals);
                        }}
                      >
                        存为草稿
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function UsersView({ onToast }: { onToast: (msg: string, isErr?: boolean) => void }) {
  const [items, setItems] = useState<any[]>([]);

  async function load() {
    try {
      const data = await adminFetch('/api/klearvoy/admin/users');
      setItems(data.items || []);
    } catch (e: any) {
      onToast(e.message, true);
    }
  }
  useEffect(() => { load(); }, []);

  async function patch(id: string, body: any, okMsg: string) {
    try {
      await adminFetch(`/api/klearvoy/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
      onToast(okMsg);
      load();
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  return (
    <div>
      <div class="admin-top">
        <div>
          <h1 class="admin-page-title">用户与权限</h1>
          <p class="admin-top-meta">已启用最后可用管理员保护，防误删或误禁用</p>
        </div>
      </div>

      <div class="admin-paper">
        <table class="admin-table">
          <thead><tr><th>邮箱</th><th>姓名</th><th>公司</th><th>角色</th><th>状态</th><th>操作</th></tr></thead>
          <tbody>
            {items.map((u) => (
              <tr key={u.id}>
                <td><strong>{u.email}</strong></td>
                <td>{u.name}</td>
                <td>{u.company || '-'}</td>
                <td><span class={`admin-pill ${u.role === 'ADMIN' ? 'accent' : 'neutral'}`}>{USER_ROLE_LABELS[u.role] || u.role}</span></td>
                <td><span class={`admin-pill ${u.enabled ? 'ok' : 'warn'}`}>{u.enabled ? '已启用' : '待审/禁用'}</span></td>
                <td>
                  <div style="display:flex;gap:6px;flex-wrap:wrap">
                    <button type="button" class="admin-btn-ghost" style="min-height:28px;font-size:12px" onClick={() => patch(u.id, { enabled: !u.enabled }, u.enabled ? '已禁用' : '已启用')}>
                      {u.enabled ? '禁用' : '审核通过'}
                    </button>
                    <button type="button" class="admin-btn-ghost" style="min-height:28px;font-size:12px" onClick={() => patch(u.id, { role: u.role === 'ADMIN' ? 'USER' : 'ADMIN' }, '角色已更新')}>
                      {u.role === 'ADMIN' ? '设为采购商' : '设为管理员'}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
