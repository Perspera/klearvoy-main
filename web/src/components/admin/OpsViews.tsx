import { useEffect, useRef, useState } from 'preact/hooks';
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
import type { AdminTab, NavFilter } from './AdminShell';

const RTL_LANGS = new Set(['ar', 'he']);
const LONG_FIELDS = new Set(['description', 'summary', 'content', 'design_features', 'target_customers']);

function utf8ByteLength(str: string): number {
  return new TextEncoder().encode(str).length;
}

export function ContactsView({
  onToast,
  onContactsChanged,
  initialFilter,
}: {
  onToast: (msg: string, isErr?: boolean) => void;
  onContactsChanged?: (count: number) => void;
  initialFilter?: NavFilter;
}) {
  const [items, setItems] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<Record<string, number>>({ all: 0, NEW: 0, PROCESSING: 0, REPLIED: 0, CLOSED: 0 });
  const [statusFilter, setStatusFilter] = useState(initialFilter?.status || '');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<any | null>(null);
  const handledOpenTsRef = useRef<number | null>(null);

  async function load(override?: { status?: string; page?: number; tryOpenId?: string }) {
    try {
      const st = override?.status !== undefined ? override.status : statusFilter;
      const p = override?.page !== undefined ? override.page : page;
      const qs = new URLSearchParams({ page: String(p), size: '20' });
      if (st) qs.set('status', st);
      if (q.trim()) qs.set('q', q.trim());
      const data = await adminFetch(`/api/klearvoy/admin/contacts?${qs.toString()}`);
      const list = data.items || [];
      setItems(list);
      setTotal(data.total || 0);
      if (data.counts) setCounts(data.counts);
      onContactsChanged?.(data.open_count ?? 0);
      setSelected([]);
      if (override?.tryOpenId) {
        let hit = list.find((x: any) => x.id === override.tryOpenId);
        if (!hit) {
          const allData = await adminFetch('/api/klearvoy/admin/contacts?page=1&size=200').catch(() => null);
          hit = (allData?.items || []).find((x: any) => x.id === override.tryOpenId);
        }
        if (hit) openContact(hit);
      }
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  useEffect(() => {
    if (initialFilter?.status !== undefined) {
      setStatusFilter(initialFilter.status);
      setPage(1);
      load({ status: initialFilter.status, page: 1 });
    } else if (initialFilter?.openContactId && initialFilter.ts !== handledOpenTsRef.current) {
      handledOpenTsRef.current = initialFilter.ts ?? Date.now();
      load({ tryOpenId: initialFilter.openContactId });
    }
  }, [initialFilter?.ts]);

  useEffect(() => { load(); }, [statusFilter, page]);

  async function openContact(c: any) {
    if (c.status === 'NEW') {
      try {
        const updated = await adminFetch(`/api/klearvoy/admin/contacts/${c.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'PROCESSING', expected_updated: c.updated }),
        });
        setEditing({ ...c, status: updated.status, updated: updated.updated });
        load();
        return;
      } catch {
        // Fallback to opening current record
      }
    }
    setEditing({ ...c });
  }

  async function saveReply() {
    if (!editing) return;
    if ((editing.admin_reply || '').length > 2000) {
      onToast('回复内容不能超过 2000 字', true);
      return;
    }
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
      if (e.status === 409) load();
    }
  }

  async function deleteOne(id: string) {
    if (!confirm('确认删除这条询盘记录？')) return;
    try {
      await adminFetch(`/api/klearvoy/admin/contacts/${id}`, { method: 'DELETE' });
      onToast('询盘已删除');
      if (editing?.id === id) setEditing(null);
      load();
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  async function batchStatus(status: string) {
    if (!selected.length) return;
    try {
      const r = await adminFetch('/api/klearvoy/admin/contacts/batch-status', {
        method: 'POST',
        body: JSON.stringify({ ids: selected, status }),
      });
      const failed: Array<{ id?: string; error?: string }> = Array.isArray(r?.failed) ? r.failed : [];
      if (failed.length > 0) {
        const preview = failed.slice(0, 3).map((f) => `${f.id || '?'}: ${f.error || '失败'}`).join('；');
        onToast(`已更新 ${r?.updated ?? 0} 条询盘，失败 ${failed.length} 条（${preview}）`, true);
      } else {
        onToast(`已批量更新 ${r.updated} 条询盘`);
      }
      load();
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  async function batchDelete() {
    if (!selected.length || !confirm(`确认删除选中的 ${selected.length} 条询盘？`)) return;
    try {
      const r = await adminFetch('/api/klearvoy/admin/contacts/batch-delete', {
        method: 'POST',
        body: JSON.stringify({ ids: selected }),
      });
      const failed: Array<{ id?: string; error?: string }> = Array.isArray(r?.failed) ? r.failed : [];
      if (failed.length > 0) {
        const preview = failed.slice(0, 3).map((f) => `${f.id || '?'}: ${f.error || '失败'}`).join('；');
        onToast(`已删除 ${r?.deleted ?? 0} 条询盘，失败 ${failed.length} 条（${preview}）`, true);
      } else {
        onToast(`已批量删除 ${r.deleted} 条询盘`);
      }
      load();
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  const allSelected = items.length > 0 && items.every((c) => selected.includes(c.id));
  const totalPages = Math.max(1, Math.ceil(total / 20));
  const exportQs = new URLSearchParams();
  if (statusFilter) exportQs.set('status', statusFilter);
  if (q.trim()) exportQs.set('q', q.trim());

  return (
    <div>
      <div class="admin-top">
        <div>
          <h1 class="admin-page-title">联系询盘</h1>
          <p class="admin-top-meta">共 {total} 条 · 打开新询盘自动标记为处理中，支持并发防覆盖校验与筛选导出</p>
        </div>
        <div class="admin-top-actions">
          {selected.length > 0 && (
            <>
              <button type="button" class="admin-btn-ghost" onClick={() => batchStatus('REPLIED')}>批量标为已回复 ({selected.length})</button>
              <button type="button" class="admin-btn-danger" onClick={batchDelete}>批量删除</button>
            </>
          )}
          <a href={`/api/klearvoy/admin/export/contacts?${exportQs.toString()}`} class="admin-btn-ghost">导出当前表格</a>
        </div>
      </div>

      <div class="admin-paper">
        <div class="admin-toolbar" style="flex-wrap:wrap;gap:8px">
          {[
            ['', `全部 (${counts.all ?? 0})`],
            ['NEW', `新询盘 (${counts.NEW ?? 0})`],
            ['PROCESSING', `处理中 (${counts.PROCESSING ?? 0})`],
            ['REPLIED', `已回复 (${counts.REPLIED ?? 0})`],
            ['CLOSED', `已关闭 (${counts.CLOSED ?? 0})`],
          ].map(([st, label]) => (
            <button
              key={st || 'ALL'}
              type="button"
              onClick={() => { setStatusFilter(st!); setPage(1); }}
              class={`admin-lang-tab ${statusFilter === st ? 'active' : ''}`}
            >
              {label}
            </button>
          ))}
          <span style="margin-inline-start:auto;display:flex;gap:6px">
            <input
              data-admin-search
              class="admin-input"
              style="width:200px"
              placeholder="搜索姓名 / 邮箱 / 公司..."
              value={q}
              onInput={(e) => setQ((e.target as HTMLInputElement).value)}
              onKeyDown={(e) => e.key === 'Enter' && (setPage(1), load({ page: 1 }))}
            />
            <button type="button" class="admin-btn-ghost" onClick={() => { setPage(1); load({ page: 1 }); }}>查询</button>
          </span>
        </div>

        <table class="admin-table">
          <thead>
            <tr>
              <th style="width:32px">
                <input type="checkbox" checked={allSelected} onChange={() => setSelected(allSelected ? [] : items.map((c) => c.id))} />
              </th>
              <th>客户</th>
              <th>公司</th>
              <th>主题</th>
              <th>状态</th>
              <th>时间</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {items.map((c) => (
              <tr key={c.id}>
                <td>
                  <input
                    type="checkbox"
                    checked={selected.includes(c.id)}
                    onChange={() => setSelected((prev) => prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id])}
                  />
                </td>
                <td><strong>{c.name}</strong><div style="font-size:11px;color:var(--muted)">{c.email}</div></td>
                <td>{c.company || '-'}</td>
                <td>{c.subject || '-'}</td>
                <td><span class={`admin-pill ${c.status === 'NEW' ? 'warn' : c.status === 'REPLIED' ? 'ok' : c.status === 'PROCESSING' ? 'accent' : 'neutral'}`}>{CONTACT_STATUS_LABELS[c.status] || c.status}</span></td>
                <td style="font-size:12px;color:var(--muted);white-space:nowrap">{(c.created || '').slice(0, 16)}</td>
                <td>
                  <div style="display:flex;gap:6px">
                    <button type="button" class="admin-btn-ghost" style="min-height:28px;font-size:12px" onClick={() => openContact(c)}>查看 / 回复</button>
                    <button type="button" class="admin-btn-danger" style="min-height:28px;font-size:12px" onClick={() => deleteOne(c.id)}>删除</button>
                  </div>
                </td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr><td colSpan={7} style="text-align:center;color:var(--muted);padding:32px">暂无询盘</td></tr>
            )}
          </tbody>
        </table>

        <div class="admin-toolbar" style="justify-content:flex-end;border-top:1px solid var(--border-soft);border-bottom:0">
          <button type="button" class="admin-btn-ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>上一页</button>
          <span style="font-size:12px;color:var(--muted)">{page} / {totalPages}</span>
          <button type="button" class="admin-btn-ghost" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>下一页</button>
        </div>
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
                <div><strong>邮箱：</strong><a href={`mailto:${editing.email}`} style="color:var(--accent-deep)">{editing.email}</a></div>
                <div><strong>电话：</strong>{editing.phone || '-'}</div>
                <div><strong>公司：</strong>{editing.company || '-'}</div>
                <div><strong>主题：</strong>{editing.subject || '-'}</div>
                <div style="margin-top:8px;white-space:pre-wrap;border-top:1px solid var(--border-soft);padding-top:8px">{editing.message}</div>
              </div>
              {(editing.replied_by || editing.replied_at) && (
                <div style="font-size:12px;color:var(--muted)">
                  上次处理人：{editing.replied_by || '-'} · 时间：{(editing.replied_at || '').slice(0, 19) || '-'}
                </div>
              )}
              <label style="font-size:12px">状态
                <select class="admin-select mt-1" value={editing.status} onChange={(e) => setEditing({ ...editing, status: (e.target as HTMLSelectElement).value })}>
                  <option value="NEW">新询盘</option>
                  <option value="PROCESSING">处理中</option>
                  <option value="REPLIED">已回复</option>
                  <option value="CLOSED">已关闭</option>
                </select>
              </label>
              <label style="font-size:12px">管理员回复记录（上限 2000 字）
                <textarea class="admin-textarea mt-1" rows={5} maxLength={2000} value={editing.admin_reply || ''} onInput={(e) => setEditing({ ...editing, admin_reply: (e.target as HTMLTextAreaElement).value })} />
              </label>
            </div>
            <div class="admin-drawer-foot" style="justify-content:space-between">
              <button type="button" class="admin-btn-danger" onClick={() => deleteOne(editing.id)}>删除询盘</button>
              <div style="display:flex;gap:8px">
                <button type="button" class="admin-btn-ghost" onClick={() => setEditing(null)}>取消</button>
                <button type="button" class="admin-btn-primary" onClick={saveReply}>保存回复</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function TranslationsView({
  onToast,
  onNavigate,
}: {
  onToast: (msg: string, isErr?: boolean) => void;
  onNavigate?: (tab: AdminTab) => void;
}) {
  const [type, setType] = useState('products');
  const [items, setItems] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [aiEnabled, setAiEnabled] = useState(false);
  const [aiModel, setAiModel] = useState('');
  const [active, setActive] = useState<any | null>(null);
  const [focusLang, setFocusLang] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Record<string, string>>>({});
  const [sourceLang, setSourceLang] = useState('en');
  const [targetLangs, setTargetLangs] = useState<string[]>([]);
  const [genResult, setGenResult] = useState<{ updated: string[]; skipped: string[] } | null>(null);
  const [busy, setBusy] = useState(false);

  const fieldsFor = (t: string, item: any) => {
    if (t === 'cases') return ['title', 'description'];
    if (t === 'news') return ['title', 'summary', 'content'];
    if (t === 'dictionaries' && item?.type === 'style') {
      return ['name', 'description', 'style_keywords', 'target_customers', 'price_positioning', 'design_features'];
    }
    if (t === 'dictionaries') return ['name'];
    return ['name', 'description'];
  };

  function syncDrafts(item: any, t = type) {
    const next: Record<string, Record<string, string>> = {};
    const fields = fieldsFor(t, item);
    for (const l of LANGS) {
      const entry = item?.i18n?.[l] || {};
      next[l] = {};
      for (const f of fields) next[l]![f] = String(entry[f] || '');
    }
    setDrafts(next);
  }

  async function load(p = page, keepActiveId?: string) {
    try {
      const qs = new URLSearchParams({ page: String(p), size: '50' });
      if (q.trim()) qs.set('q', q.trim());
      const data = await adminFetch(`/api/klearvoy/admin/translations/${type}?${qs.toString()}`);
      const list = data.items || [];
      setItems(list);
      setTotal(data.total || list.length);
      setAiEnabled(Boolean(data.ai_enabled));
      setAiModel(data.ai_model || '');
      if (keepActiveId) {
        const hit = list.find((x: any) => x.id === keepActiveId);
        if (hit) {
          setActive(hit);
          syncDrafts(hit);
        }
      }
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  useEffect(() => {
    setActive(null);
    setFocusLang(null);
    setGenResult(null);
    setPage(1);
    load(1);
  }, [type]);
  useEffect(() => { load(); }, [page]);

  useEffect(() => {
    if (!active || !focusLang) return;
    const timer = window.setTimeout(() => {
      const card = document.getElementById(`trans-lang-${focusLang}`);
      if (card) {
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const input = card.querySelector<HTMLElement>('input, textarea');
        input?.focus({ preventScroll: true });
      }
      setFocusLang(null);
    }, 60);
    return () => window.clearTimeout(timer);
  }, [active, focusLang]);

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
    setGenResult(null);
    try {
      const payload: Record<string, any> = { source_lang: sourceLang };
      if (targetLangs.length > 0) payload.target_langs = targetLangs;
      const r = await adminFetch(`/api/klearvoy/admin/translations/${type}/${active.id}/generate`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const updated = r.updated || [];
      const skipped = r.skipped_reviewed || [];
      setGenResult({ updated, skipped });
      onToast(`已完成翻译：${updated.length} 个语种更新，跳过 ${skipped.length} 个已审核语种`);
      await load(page, active.id);
    } catch (e: any) {
      onToast(e.message, true);
    } finally {
      setBusy(false);
    }
  }

  async function saveLang(lang: string, status: 'REVIEWED' | 'DRAFT', fieldsOverride?: Record<string, string>) {
    if (!active) return;
    try {
      const fields = fieldsOverride ?? drafts[lang] ?? {};
      const res = await adminFetch(`/api/klearvoy/admin/translations/${type}/${active.id}/${lang}/review`, {
        method: 'POST',
        body: JSON.stringify({ review_status: status, fields }),
      });
      onToast(`${LANG_NAMES[lang] || lang} 已保存为${REVIEW_STATUS_LABELS[status] || status}`);
      // Update only the saved language so unsaved edits in other languages are preserved.
      const savedEntry = res?.i18n?.[lang] ?? { ...fields, review_status: status };
      setActive((prev: any) =>
        prev ? { ...prev, i18n: { ...(prev.i18n || {}), [lang]: savedEntry } } : prev,
      );
      setItems((prev) =>
        prev.map((it) =>
          it.id === active.id ? { ...it, i18n: { ...(it.i18n || {}), [lang]: savedEntry } } : it,
        ),
      );
      setDrafts((prev) => ({
        ...prev,
        [lang]: Object.fromEntries(
          fieldsFor(type, active).map((f) => [f, String(savedEntry[f] ?? fields[f] ?? '')]),
        ),
      }));
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  function toggleTargetLang(l: string) {
    setTargetLangs((prev) => prev.includes(l) ? prev.filter((x) => x !== l) : [...prev, l]);
  }

  const totalPages = Math.max(1, Math.ceil(total / 50));

  return (
    <div>
      <div class="admin-top">
        <div>
          <h1 class="admin-page-title">10 语言翻译与校对</h1>
          <p class="admin-top-meta">共 {total} 条 · 智能翻译绝不覆盖人工「已审核」译文；仅「已审核」语种会在前台公开</p>
        </div>
        <div class="admin-top-actions">
          <span class={`admin-pill ${aiEnabled ? 'ok' : 'warn'}`}>
            {aiEnabled ? `智能翻译已启用（${aiModel || '默认模型'}）` : '智能翻译未启用'}
          </span>
          {!aiEnabled && onNavigate && (
            <button type="button" class="admin-btn-ghost" onClick={() => onNavigate('settings')}>去系统设置开启</button>
          )}
          <button type="button" class="admin-btn-ghost" disabled={busy || !aiEnabled} onClick={testAI}>测试翻译连通性</button>
        </div>
      </div>

      <div class="admin-paper">
        <div class="admin-toolbar" style="flex-wrap:wrap;gap:8px">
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
          <span style="margin-inline-start:auto;display:flex;gap:6px">
            <input
              data-admin-search
              class="admin-input"
              style="width:200px"
              placeholder="搜索编码 / 中英文名称..."
              value={q}
              onInput={(e) => setQ((e.target as HTMLInputElement).value)}
              onKeyDown={(e) => e.key === 'Enter' && (setPage(1), load(1))}
            />
            <button type="button" class="admin-btn-ghost" onClick={() => { setPage(1); load(1); }}>查询</button>
          </span>
        </div>

        <table class="admin-table">
          <thead><tr><th>标识</th><th>英文名称</th><th>10 语言状态（点击语种可快速切换）</th><th>操作</th></tr></thead>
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
                      return (
                        <button
                          key={l}
                          type="button"
                          class={`admin-pill ${cls}`}
                          title={`${LANG_NAMES[l] || l}: ${REVIEW_STATUS_LABELS[e?.review_status || 'EMPTY']}（点击直接定位校对）`}
                          style="font-size:10px;padding:1px 6px;border:0;cursor:pointer"
                          onClick={() => {
                            setActive(it);
                            setGenResult(null);
                            setTargetLangs([]);
                            syncDrafts(it);
                            setFocusLang(l);
                          }}
                        >
                          {LANG_SHORT[l] || l}
                        </button>
                      );
                    })}
                  </div>
                </td>
                <td>
                  <button
                    type="button"
                    class="admin-btn-ghost"
                    style="min-height:28px;font-size:12px"
                    onClick={() => {
                      setActive(it);
                      setGenResult(null);
                      setTargetLangs([]);
                      syncDrafts(it);
                    }}
                  >
                    校对 / 翻译
                  </button>
                </td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr><td colSpan={4} style="text-align:center;color:var(--muted);padding:32px">暂无匹配条目</td></tr>
            )}
          </tbody>
        </table>

        <div class="admin-toolbar" style="justify-content:space-between;border-top:1px solid var(--border-soft);border-bottom:0">
          <span style="font-size:12px;color:var(--muted)">第 {page} / {totalPages} 页（共 {total} 条）</span>
          <div style="display:flex;gap:8px">
            <button type="button" class="admin-btn-ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>上一页</button>
            <button type="button" class="admin-btn-ghost" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>下一页</button>
          </div>
        </div>
      </div>

      {active && (
        <div class="admin-drawer-root">
          <button type="button" class="admin-drawer-overlay" onClick={() => setActive(null)} />
          <div class="admin-drawer" style="width:min(820px,100%)">
            <div class="admin-drawer-head">
              <h2>翻译校对 · {active.label}</h2>
              <button type="button" class="admin-btn-ghost" onClick={() => setActive(null)}>关闭</button>
            </div>
            <div class="admin-drawer-body" style="display:grid;gap:12px">
              <div style="border:1px solid var(--border);border-radius:10px;padding:12px;background:#fff;display:grid;gap:8px">
                <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center">
                  <label style="font-size:12px;display:flex;align-items:center;gap:6px">源语言
                    <select
                      class="admin-select"
                      style="width:120px"
                      value={sourceLang}
                      onChange={(e) => {
                        const nextSrc = (e.target as HTMLSelectElement).value;
                        setSourceLang(nextSrc);
                        setTargetLangs((prev) => prev.filter((l) => l !== nextSrc));
                      }}
                    >
                      <option value="en">英语</option>
                      <option value="zh">简体中文</option>
                    </select>
                  </label>
                  <button type="button" class="admin-btn-primary" disabled={busy || !aiEnabled} onClick={generateAI}>
                    {busy ? '翻译中...' : targetLangs.length ? `翻译选中的 ${targetLangs.length} 个语种` : '智能翻译全部缺失/草稿'}
                  </button>
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:4px;align-items:center">
                  <span style="font-size:11px;color:var(--muted);margin-inline-end:4px">指定目标语种（不选则默认全部）：</span>
                  {LANGS.filter((l) => l !== sourceLang).map((l) => (
                    <button key={l} type="button" class={`admin-lang-tab ${targetLangs.includes(l) ? 'active' : ''}`} onClick={() => toggleTargetLang(l)}>
                      {LANG_SHORT[l] || l}
                    </button>
                  ))}
                </div>
                {genResult && (
                  <div style="font-size:12px;background:#F8FBFA;border:1px solid var(--border-soft);border-radius:8px;padding:8px 10px">
                    <div><strong>已生成/更新：</strong>{genResult.updated.map((k) => LANG_NAMES[k] || k).join('、') || '无'}</div>
                    <div><strong>已跳过（已审核保护）：</strong>{genResult.skipped.map((k) => LANG_NAMES[k] || k).join('、') || '无'}</div>
                  </div>
                )}
              </div>

              {LANGS.map((l) => {
                const entry = active.i18n?.[l] || {};
                const fields = fieldsFor(type, active);
                const isRtl = RTL_LANGS.has(l);
                return (
                  <div key={`${active.id}-${l}`} id={`trans-lang-${l}`} style="border:1px solid var(--border);border-radius:10px;padding:12px;background:#F8FBFA">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
                      <strong style="font-size:13px">{LANG_NAMES[l] || l}</strong>
                      <span class={`admin-pill ${entry.review_status === 'REVIEWED' ? 'ok' : entry.review_status === 'DRAFT' ? 'warn' : 'neutral'}`}>
                        {REVIEW_STATUS_LABELS[entry.review_status || 'EMPTY'] || entry.review_status}
                      </span>
                    </div>
                    <div style="display:grid;gap:6px">
                      {fields.map((f) => {
                        const val = drafts[l]?.[f] ?? '';
                        const setVal = (next: string) =>
                          setDrafts((prev) => ({ ...prev, [l]: { ...(prev[l] || {}), [f]: next } }));
                        return LONG_FIELDS.has(f) ? (
                          <textarea
                            key={f}
                            dir={isRtl ? 'rtl' : 'ltr'}
                            rows={f === 'content' ? 4 : 2}
                            class="admin-textarea"
                            placeholder={TRANSLATION_FIELD_LABELS[f] || f}
                            value={val}
                            onInput={(e) => setVal((e.target as HTMLTextAreaElement).value)}
                          />
                        ) : (
                          <input
                            key={f}
                            dir={isRtl ? 'rtl' : 'ltr'}
                            class="admin-input"
                            placeholder={TRANSLATION_FIELD_LABELS[f] || f}
                            value={val}
                            onInput={(e) => setVal((e.target as HTMLInputElement).value)}
                          />
                        );
                      })}
                    </div>
                    <div style="margin-top:8px;display:flex;gap:6px">
                      <button type="button" class="admin-btn-primary" style="min-height:28px;font-size:12px" onClick={() => saveLang(l, 'REVIEWED')}>
                        标记为已审核
                      </button>
                      <button type="button" class="admin-btn-ghost" style="min-height:28px;font-size:12px" onClick={() => saveLang(l, 'DRAFT')}>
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

export function UsersView({
  onToast,
  initialFilter,
}: {
  onToast: (msg: string, isErr?: boolean) => void;
  initialFilter?: NavFilter;
}) {
  const [items, setItems] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [pendingOnly, setPendingOnly] = useState(Boolean(initialFilter?.pending));
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [resetTarget, setResetTarget] = useState<any | null>(null);
  const [newPassword, setNewPassword] = useState('');

  async function load(override?: { pending?: boolean; page?: number }) {
    try {
      const pend = override?.pending !== undefined ? override.pending : pendingOnly;
      const p = override?.page !== undefined ? override.page : page;
      const qs = new URLSearchParams({ page: String(p), size: '20' });
      if (q.trim()) qs.set('q', q.trim());
      if (pend) qs.set('pending', 'true');
      const data = await adminFetch(`/api/klearvoy/admin/users?${qs.toString()}`);
      setItems(data.items || []);
      setTotal(data.total || 0);
      setPendingCount(data.pending_count ?? 0);
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  useEffect(() => {
    if (initialFilter?.pending !== undefined) {
      setPendingOnly(Boolean(initialFilter.pending));
      setPage(1);
      load({ pending: Boolean(initialFilter.pending), page: 1 });
    }
  }, [initialFilter?.ts]);

  useEffect(() => { load(); }, [pendingOnly, page]);

  async function patch(id: string, body: any, okMsg: string): Promise<boolean> {
    try {
      await adminFetch(`/api/klearvoy/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
      onToast(okMsg);
      load();
      return true;
    } catch (e: any) {
      onToast(e.message, true);
      return false;
    }
  }

  async function handleRoleChange(u: any) {
    const nextRole = u.role === 'ADMIN' ? 'USER' : 'ADMIN';
    const msg = nextRole === 'ADMIN'
      ? `确认将「${u.email}」设为管理员？其将拥有完整后台管理权限。`
      : `确认将「${u.email}」降级为普通采购商？（系统会保护最后一名可用管理员）`;
    if (!confirm(msg)) return;
    await patch(u.id, { role: nextRole }, '角色已更新');
  }

  async function handleResetPassword() {
    if (!resetTarget) return;
    const len = utf8ByteLength(newPassword);
    if (len < 12 || len > 72) {
      onToast('新密码长度必须在 12 到 72 字节之间', true);
      return;
    }
    const ok = await patch(resetTarget.id, { password: newPassword }, `已重置 ${resetTarget.email} 的密码`);
    if (ok) {
      setResetTarget(null);
      setNewPassword('');
    }
  }

  async function handleDelete(u: any) {
    if (!confirm(`确认彻底删除用户「${u.email}」？（系统会保护最后一名可用管理员）`)) return;
    try {
      await adminFetch(`/api/klearvoy/admin/users/${u.id}`, { method: 'DELETE' });
      onToast('用户已删除');
      load();
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / 20));

  return (
    <div>
      <div class="admin-top">
        <div>
          <h1 class="admin-page-title">用户与权限</h1>
          <p class="admin-top-meta">共 {total} 位 · 已启用最后可用管理员保护，防误删、误禁用或误降级</p>
        </div>
      </div>

      <div class="admin-paper">
        <div class="admin-toolbar" style="flex-wrap:wrap;gap:8px">
          <button type="button" class={`admin-lang-tab ${!pendingOnly ? 'active' : ''}`} onClick={() => { setPendingOnly(false); setPage(1); }}>
            全部用户
          </button>
          <button type="button" class={`admin-lang-tab ${pendingOnly ? 'active' : ''}`} onClick={() => { setPendingOnly(true); setPage(1); }}>
            仅看待审核/禁用 ({pendingCount})
          </button>
          <span style="margin-inline-start:auto;display:flex;gap:6px">
            <input
              data-admin-search
              class="admin-input"
              style="width:200px"
              placeholder="搜索邮箱 / 姓名 / 公司 / 国家..."
              value={q}
              onInput={(e) => setQ((e.target as HTMLInputElement).value)}
              onKeyDown={(e) => e.key === 'Enter' && (setPage(1), load({ page: 1 }))}
            />
            <button type="button" class="admin-btn-ghost" onClick={() => { setPage(1); load({ page: 1 }); }}>查询</button>
          </span>
        </div>

        <div style="overflow-x:auto">
          <table class="admin-table">
            <thead>
              <tr><th>邮箱</th><th>姓名 / 职位</th><th>公司 / 国家</th><th>电话 / 来源</th><th>角色</th><th>状态</th><th>注册时间</th><th>操作</th></tr>
            </thead>
            <tbody>
              {items.map((u) => (
                <tr key={u.id}>
                  <td><strong>{u.email}</strong></td>
                  <td>
                    <div>{u.name}</div>
                    {u.position && <div style="font-size:11px;color:var(--muted)">{u.position}</div>}
                  </td>
                  <td>
                    <div>{u.company || '-'}</div>
                    {u.country && <div style="font-size:11px;color:var(--muted)">{u.country}</div>}
                  </td>
                  <td>
                    <div style="font-size:12px">{u.phone || '-'}</div>
                    {u.source_channel && <div style="font-size:11px;color:var(--muted)">{u.source_channel}</div>}
                  </td>
                  <td><span class={`admin-pill ${u.role === 'ADMIN' ? 'accent' : 'neutral'}`}>{USER_ROLE_LABELS[u.role] || u.role}</span></td>
                  <td><span class={`admin-pill ${u.enabled ? 'ok' : 'warn'}`}>{u.enabled ? '已启用' : '待审/禁用'}</span></td>
                  <td style="font-size:12px;color:var(--muted);white-space:nowrap">{(u.created || '').slice(0, 10)}</td>
                  <td>
                    <div style="display:flex;gap:5px;flex-wrap:wrap">
                      <button type="button" class="admin-btn-ghost" style="min-height:26px;padding:2px 8px;font-size:12px" onClick={() => patch(u.id, { enabled: !u.enabled }, u.enabled ? '已禁用' : '已启用')}>
                        {u.enabled ? '禁用' : '审核通过'}
                      </button>
                      <button type="button" class="admin-btn-ghost" style="min-height:26px;padding:2px 8px;font-size:12px" onClick={() => handleRoleChange(u)}>
                        {u.role === 'ADMIN' ? '设为采购商' : '设为管理员'}
                      </button>
                      <button type="button" class="admin-btn-ghost" style="min-height:26px;padding:2px 8px;font-size:12px" onClick={() => { setResetTarget(u); setNewPassword(''); }}>
                        重置密码
                      </button>
                      <button type="button" class="admin-btn-danger" style="min-height:26px;padding:2px 8px;font-size:12px" onClick={() => handleDelete(u)}>
                        删除
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {items.length === 0 && (
                <tr><td colSpan={8} style="text-align:center;color:var(--muted);padding:32px">暂无匹配用户</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div class="admin-toolbar" style="justify-content:flex-end;border-top:1px solid var(--border-soft);border-bottom:0">
          <button type="button" class="admin-btn-ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>上一页</button>
          <span style="font-size:12px;color:var(--muted)">{page} / {totalPages}</span>
          <button type="button" class="admin-btn-ghost" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>下一页</button>
        </div>
      </div>

      {resetTarget && (
        <div class="admin-cmd-root" onClick={() => setResetTarget(null)}>
          <div class="admin-cmd" style="max-width:420px" onClick={(e) => e.stopPropagation()}>
            <div style="padding:18px 20px;display:grid;gap:10px">
              <h3 style="margin:0;font-size:15px">重置密码 · {resetTarget.email}</h3>
              <label style="font-size:12px">新密码（12–72 字节）
                <input
                  type="password"
                  class="admin-input mt-1"
                  value={newPassword}
                  onInput={(e) => setNewPassword((e.target as HTMLInputElement).value)}
                  placeholder="请输入至少 12 位新密码"
                />
              </label>
            </div>
            <div class="admin-drawer-foot">
              <button type="button" class="admin-btn-ghost" onClick={() => setResetTarget(null)}>取消</button>
              <button type="button" class="admin-btn-primary" onClick={handleResetPassword}>确认重置</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
