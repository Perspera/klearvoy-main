import { useEffect, useState } from 'preact/hooks';
import { adminFetch, LANGS, LANG_NAMES, PRODUCT_STATUS_LABELS } from './adminApi';

interface Props {
  onToast: (msg: string, isErr?: boolean) => void;
}

export default function ProductsView({ onToast }: Props) {
  const [items, setItems] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [deletedMode, setDeletedMode] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [dicts, setDicts] = useState<any[]>([]);
  const [series, setSeries] = useState<any[]>([]);
  const [editing, setEditing] = useState<any | null>(null);
  const [langTab, setLangTab] = useState('en');

  async function load() {
    try {
      const qs = new URLSearchParams({ page: String(page), size: '20' });
      if (q.trim()) qs.set('q', q.trim());
      if (status) qs.set('status', status);
      if (deletedMode) qs.set('deleted', deletedMode);
      const data = await adminFetch(`/api/klearvoy/admin/products?${qs.toString()}`);
      setItems(data.items || []);
      setTotal(data.total || 0);
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  useEffect(() => {
    Promise.all([
      adminFetch('/api/klearvoy/admin/dictionaries'),
      adminFetch('/api/klearvoy/admin/series'),
    ])
      .then(([d, s]) => {
        setDicts(d.items || []);
        setSeries(s.items || []);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [page, status, deletedMode]);

  const dictOf = (t: string) => dicts.filter((d) => d.type === t);
  const dictLabel = (id: string) => {
    const d = dicts.find((x) => x.id === id);
    if (!d) return '-';
    return d.i18n?.zh?.name || d.i18n?.en?.name || d.code;
  };

  function openCreate() {
    setLangTab('en');
    setEditing({
      isNew: true,
      company_code: '',
      sht_model: '',
      series: '',
      category: '',
      style: '',
      install_method: '',
      materials: [],
      finishes: [],
      subtype: '',
      status: 'DRAFT',
      remark: '',
      i18n: { en: { name: '', description: '', review_status: 'DRAFT' }, zh: { name: '', description: '', review_status: 'DRAFT' } },
      variants: [],
    });
  }

  async function openEdit(id: string) {
    try {
      const detail = await adminFetch(`/api/klearvoy/admin/products/${id}`);
      setLangTab('en');
      setEditing({ ...detail, isNew: false, i18n: detail.i18n || {}, variants: detail.variants || [] });
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  async function saveEditing() {
    if (!editing) return;
    try {
      const payload = {
        company_code: editing.company_code,
        sht_model: editing.sht_model,
        series: editing.series,
        category: editing.category,
        style: editing.style,
        install_method: editing.install_method,
        materials: editing.materials || [],
        finishes: editing.finishes || [],
        subtype: editing.subtype,
        status: editing.status,
        remark: editing.remark,
        i18n: editing.i18n,
        variants: editing.variants,
      };
      if (editing.isNew) {
        await adminFetch('/api/klearvoy/admin/products', { method: 'POST', body: JSON.stringify(payload) });
        onToast('产品已创建');
      } else {
        await adminFetch(`/api/klearvoy/admin/products/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        onToast('产品已保存');
      }
      setEditing(null);
      load();
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  async function handleCopy(id: string) {
    try {
      await adminFetch(`/api/klearvoy/admin/products/${id}/copy`, { method: 'POST' });
      onToast('已复制产品及全部变体');
      load();
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  async function handleSoftDelete(id: string) {
    if (!confirm('确认移入回收站？')) return;
    try {
      await adminFetch(`/api/klearvoy/admin/products/${id}`, { method: 'DELETE' });
      onToast('已移入回收站');
      load();
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  async function handleRestore(id: string) {
    try {
      await adminFetch(`/api/klearvoy/admin/products/${id}/restore`, { method: 'POST' });
      onToast('已从回收站恢复');
      load();
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  async function handlePurge(id: string) {
    if (!confirm('物理清理不可恢复，确认彻底删除该产品？')) return;
    try {
      await adminFetch(`/api/klearvoy/admin/products/${id}/purge`, { method: 'DELETE' });
      onToast('已彻底清理');
      load();
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  async function handleBatchDelete() {
    if (!selected.length || !confirm(`确认批量软删除选中的 ${selected.length} 个产品？`)) return;
    try {
      await adminFetch('/api/klearvoy/admin/products/batch-delete', {
        method: 'POST',
        body: JSON.stringify({ ids: selected }),
      });
      setSelected([]);
      onToast('批量软删除完成');
      load();
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / 20));
  const curLang = editing?.i18n?.[langTab] || { name: '', description: '', review_status: 'DRAFT' };

  return (
    <div>
      <div class="admin-top">
        <div>
          <h1 class="admin-page-title">产品管理</h1>
          <p class="admin-top-meta">共 {total} 款 · 支持复制、软删除回收站、多规格变体与 10 语言维护</p>
        </div>
        <div class="admin-top-actions">
          <a href="/api/klearvoy/admin/export/products" class="admin-btn-ghost">导出表格</a>
          {selected.length > 0 && (
            <button type="button" class="admin-btn-danger" onClick={handleBatchDelete}>
              批量删除 ({selected.length})
            </button>
          )}
          <button type="button" class="admin-btn-primary" onClick={openCreate}>+ 新建产品</button>
        </div>
      </div>

      <div class="admin-paper">
        <div class="admin-toolbar">
          <input
            class="admin-input"
            style="max-width:240px"
            placeholder="搜索编码 / 型号 / 名称..."
            value={q}
            onInput={(e) => setQ((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => e.key === 'Enter' && (setPage(1), load())}
          />
          <button type="button" class="admin-btn-ghost" onClick={() => { setPage(1); load(); }}>查询</button>
          <select class="admin-select" style="width:130px" value={status} onChange={(e) => { setStatus((e.target as HTMLSelectElement).value); setPage(1); }}>
            <option value="">全部状态</option>
            <option value="ACTIVE">在售</option>
            <option value="DRAFT">草稿</option>
            <option value="INACTIVE">停产</option>
          </select>
          <select class="admin-select" style="width:130px" value={deletedMode} onChange={(e) => { setDeletedMode((e.target as HTMLSelectElement).value); setPage(1); }}>
            <option value="">正常列表</option>
            <option value="only">回收站</option>
            <option value="all">全部含已删</option>
          </select>
        </div>

        <div style="overflow-x:auto">
          <table class="admin-table">
            <thead>
              <tr>
                <th style="width:32px"></th>
                <th>编码</th>
                <th>名称（中 / 英）</th>
                <th>类目</th>
                <th>变体</th>
                <th>状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.id}>
                  <td>
                    <input
                      type="checkbox"
                      checked={selected.includes(p.id)}
                      onChange={() =>
                        setSelected((prev) =>
                          prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id],
                        )
                      }
                    />
                  </td>
                  <td>
                    <code style="font-size:12px">{p.company_code}</code>
                    {p.sht_model && <div style="font-size:11px;color:var(--muted)">{p.sht_model}</div>}
                  </td>
                  <td>
                    <div style="font-weight:600">{p.i18n?.zh?.name || p.i18n?.en?.name || '-'}</div>
                    <div style="font-size:11px;color:var(--muted)">{p.i18n?.en?.name || ''}</div>
                  </td>
                  <td>{dictLabel(p.category)}</td>
                  <td>{p.variants_count ?? 0}</td>
                  <td>
                    {p.deleted_at ? (
                      <span class="admin-pill err">已删除</span>
                    ) : (
                      <span class={`admin-pill ${p.status === 'ACTIVE' ? 'ok' : p.status === 'DRAFT' ? 'warn' : 'neutral'}`}>
                        {PRODUCT_STATUS_LABELS[p.status] || p.status}
                      </span>
                    )}
                  </td>
                  <td>
                    <div style="display:flex;gap:6px;flex-wrap:wrap">
                      <button type="button" class="admin-btn-ghost" style="min-height:28px;padding:3px 8px;font-size:12px" onClick={() => openEdit(p.id)}>编辑</button>
                      <button type="button" class="admin-btn-ghost" style="min-height:28px;padding:3px 8px;font-size:12px" onClick={() => handleCopy(p.id)}>复制</button>
                      {p.deleted_at ? (
                        <>
                          <button type="button" class="admin-btn-ghost" style="min-height:28px;padding:3px 8px;font-size:12px" onClick={() => handleRestore(p.id)}>恢复</button>
                          <button type="button" class="admin-btn-danger" style="min-height:28px;padding:3px 8px;font-size:12px" onClick={() => handlePurge(p.id)}>彻底删除</button>
                        </>
                      ) : (
                        <button type="button" class="admin-btn-danger" style="min-height:28px;padding:3px 8px;font-size:12px" onClick={() => handleSoftDelete(p.id)}>删除</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {items.length === 0 && (
                <tr><td colSpan={7} style="text-align:center;color:var(--muted);padding:32px">暂无匹配产品</td></tr>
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

      {editing && (
        <div class="admin-drawer-root">
          <button type="button" class="admin-drawer-overlay" onClick={() => setEditing(null)} />
          <div class="admin-drawer">
            <div class="admin-drawer-head">
              <h2>{editing.isNew ? '新建产品' : `编辑产品 · ${editing.company_code}`}</h2>
              <button type="button" class="admin-btn-ghost" onClick={() => setEditing(null)}>关闭</button>
            </div>
            <div class="admin-drawer-body" style="display:grid;gap:14px">
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
                <label style="font-size:12px">我司编码 *<input class="admin-input mt-1" value={editing.company_code} onInput={(e) => setEditing({ ...editing, company_code: (e.target as HTMLInputElement).value })} /></label>
                <label style="font-size:12px">工厂型号<input class="admin-input mt-1" value={editing.sht_model || ''} onInput={(e) => setEditing({ ...editing, sht_model: (e.target as HTMLInputElement).value })} /></label>
                <label style="font-size:12px">状态
                  <select class="admin-select mt-1" value={editing.status} onChange={(e) => setEditing({ ...editing, status: (e.target as HTMLSelectElement).value })}>
                    <option value="ACTIVE">在售</option>
                    <option value="DRAFT">草稿</option>
                    <option value="INACTIVE">停产</option>
                  </select>
                </label>
                <label style="font-size:12px">系列
                  <select class="admin-select mt-1" value={editing.series || ''} onChange={(e) => setEditing({ ...editing, series: (e.target as HTMLSelectElement).value })}>
                    <option value="">未选择</option>
                    {series.map((s) => <option key={s.id} value={s.id}>{s.i18n?.zh?.name || s.slug}</option>)}
                  </select>
                </label>
                <label style="font-size:12px">类目
                  <select class="admin-select mt-1" value={editing.category || ''} onChange={(e) => setEditing({ ...editing, category: (e.target as HTMLSelectElement).value })}>
                    <option value="">未选择</option>
                    {dictOf('category').map((d) => <option key={d.id} value={d.id}>{d.i18n?.zh?.name || d.code}</option>)}
                  </select>
                </label>
                <label style="font-size:12px">风格
                  <select class="admin-select mt-1" value={editing.style || ''} onChange={(e) => setEditing({ ...editing, style: (e.target as HTMLSelectElement).value })}>
                    <option value="">未选择</option>
                    {dictOf('style').map((d) => <option key={d.id} value={d.id}>{d.i18n?.zh?.name || d.code}</option>)}
                  </select>
                </label>
              </div>

              <label style="font-size:12px">内部备注（公开接口绝不下发）<textarea class="admin-textarea mt-1" rows={2} value={editing.remark || ''} onInput={(e) => setEditing({ ...editing, remark: (e.target as HTMLTextAreaElement).value })} /></label>

              <div style="border-top:1px solid var(--border-soft);padding-top:12px">
                <div style="font-size:12px;font-weight:600;margin-bottom:8px">10 语言名称与描述</div>
                <div class="admin-lang-tabs">
                  {LANGS.map((l) => {
                    const st = editing.i18n?.[l]?.review_status;
                    return (
                      <button
                        key={l}
                        type="button"
                        onClick={() => setLangTab(l)}
                        class={`admin-lang-tab ${langTab === l ? 'active' : ''} ${st === 'REVIEWED' ? 'reviewed' : ''}`}
                      >
                        {LANG_NAMES[l] || l} {st === 'REVIEWED' ? '✓' : ''}
                      </button>
                    );
                  })}
                </div>
                <div style="display:grid;gap:8px;background:#F8FBFA;padding:12px;border-radius:10px;border:1px solid var(--border-soft)">
                  <div style="font-size:12px;font-weight:600">{LANG_NAMES[langTab]}</div>
                  <input
                    class="admin-input"
                    placeholder="产品名称"
                    value={curLang.name || ''}
                    onInput={(e) =>
                      setEditing({
                        ...editing,
                        i18n: {
                          ...editing.i18n,
                          [langTab]: { ...curLang, name: (e.target as HTMLInputElement).value, review_status: curLang.review_status || 'DRAFT' },
                        },
                      })
                    }
                  />
                  <textarea
                    class="admin-textarea"
                    rows={3}
                    placeholder="产品描述"
                    value={curLang.description || ''}
                    onInput={(e) =>
                      setEditing({
                        ...editing,
                        i18n: {
                          ...editing.i18n,
                          [langTab]: { ...curLang, description: (e.target as HTMLTextAreaElement).value, review_status: curLang.review_status || 'DRAFT' },
                        },
                      })
                    }
                  />
                  <select
                    class="admin-select"
                    style="width:160px"
                    value={curLang.review_status || 'DRAFT'}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        i18n: {
                          ...editing.i18n,
                          [langTab]: { ...curLang, review_status: (e.target as HTMLSelectElement).value },
                        },
                      })
                    }
                  >
                    <option value="DRAFT">草稿（未公开）</option>
                    <option value="REVIEWED">已审核（前台公开）</option>
                  </select>
                </div>
              </div>

              <div style="border-top:1px solid var(--border-soft);padding-top:12px">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
                  <span style="font-size:12px;font-weight:600">规格变体 ({(editing.variants || []).length})</span>
                  <button
                    type="button"
                    class="admin-btn-ghost"
                    style="min-height:28px;font-size:12px"
                    onClick={() =>
                      setEditing({
                        ...editing,
                        variants: [...(editing.variants || []), { size_text: '', install_method_code: '', length_mm: 0, is_default: false }],
                      })
                    }
                  >
                    + 添加变体
                  </button>
                </div>
                {(editing.variants || []).map((v: any, idx: number) => (
                  <div key={idx} style="display:grid;grid-template-columns:1fr 90px 80px 56px;gap:6px;margin-bottom:6px;align-items:center">
                    <input
                      class="admin-input"
                      placeholder="尺寸文案"
                      value={v.size_text || ''}
                      onInput={(e) => {
                        const next = [...editing.variants];
                        next[idx] = { ...v, size_text: (e.target as HTMLInputElement).value };
                        setEditing({ ...editing, variants: next });
                      }}
                    />
                    <input
                      class="admin-input"
                      placeholder="安装码"
                      value={v.install_method_code || ''}
                      onInput={(e) => {
                        const next = [...editing.variants];
                        next[idx] = { ...v, install_method_code: (e.target as HTMLInputElement).value };
                        setEditing({ ...editing, variants: next });
                      }}
                    />
                    <input
                      class="admin-input"
                      type="number"
                      placeholder="长度(毫米)"
                      value={v.length_mm || 0}
                      onInput={(e) => {
                        const next = [...editing.variants];
                        next[idx] = { ...v, length_mm: Number((e.target as HTMLInputElement).value) || 0 };
                        setEditing({ ...editing, variants: next });
                      }}
                    />
                    <button
                      type="button"
                      class="admin-btn-danger"
                      style="min-height:32px;padding:0 6px;font-size:12px"
                      onClick={() => setEditing({ ...editing, variants: editing.variants.filter((_: any, i: number) => i !== idx) })}
                    >
                      删
                    </button>
                  </div>
                ))}
              </div>
            </div>
            <div class="admin-drawer-foot">
              <button type="button" class="admin-btn-ghost" onClick={() => setEditing(null)}>取消</button>
              <button type="button" class="admin-btn-primary" onClick={saveEditing}>保存产品</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
