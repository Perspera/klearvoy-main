import { useEffect, useState } from 'preact/hooks';
import { adminFetch, ARTICLE_STATUS_LABELS, FILE_TYPE_LABELS, formatBytes, LANGS, LANG_NAMES } from './adminApi';

interface Props {
  onToast: (msg: string, isErr?: boolean) => void;
}

const RTL_LANGS = new Set(['ar', 'he']);

const CASE_SECTORS: [string, string][] = [
  ['office', '办公空间'],
  ['hotel', '酒店工程'],
  ['hospital', '医疗康养'],
  ['education', '教育机构'],
  ['residential', '住宅定制'],
  ['retail', '商业零售'],
];

const NEWS_CATEGORIES: [string, string][] = [
  ['product', '产品动态'],
  ['exhibition', '展会资讯'],
  ['company', '企业新闻'],
  ['industry', '行业洞察'],
];

const IMAGE_SUFFIXES = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg']);

export function FilesView({ onToast }: Props) {
  const [items, setItems] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [sensitive, setSensitive] = useState(false);
  const [businessType, setBusinessType] = useState('CATALOG');
  const [uploading, setUploading] = useState(false);
  const [orphanReport, setOrphanReport] = useState<any | null>(null);
  const [orphanScanning, setOrphanScanning] = useState(false);
  const [orphanCleaning, setOrphanCleaning] = useState(false);

  async function scanOrphans() {
    setOrphanScanning(true);
    try {
      const rep = await adminFetch('/api/klearvoy/admin/media/orphans/scan', {
        method: 'POST',
        body: JSON.stringify({ min_age_hours: 24 }),
      });
      setOrphanReport(rep);
      onToast(rep.orphan_count > 0 ? `扫描完成：发现 ${rep.orphan_count} 个孤儿文件` : '扫描完成：未发现超过 24 小时的孤儿文件');
    } catch (e: any) {
      onToast(e.message, true);
    } finally {
      setOrphanScanning(false);
    }
  }

  async function cleanupOrphans() {
    if (!orphanReport || orphanReport.orphan_count <= 0) return;
    if (!confirm(`确认永久清理 ${orphanReport.orphan_count} 个未引用孤儿文件？（已保护软删除记录与缩略图）`)) return;
    setOrphanCleaning(true);
    try {
      const rep = await adminFetch('/api/klearvoy/admin/media/orphans/cleanup', {
        method: 'POST',
        body: JSON.stringify({ min_age_hours: 24 }),
      });
      setOrphanReport(rep);
      onToast(`孤儿文件清理完成：已删除 ${rep.deleted} 个对象`);
    } catch (e: any) {
      onToast(e.message, true);
    } finally {
      setOrphanCleaning(false);
    }
  }

  async function load(p = page) {
    try {
      const qs = new URLSearchParams({ page: String(p), size: '20' });
      if (q.trim()) qs.set('q', q.trim());
      if (typeFilter) qs.set('business_type', typeFilter);
      const data = await adminFetch(`/api/klearvoy/admin/files?${qs.toString()}`);
      setItems(data.items || []);
      setTotal(data.total || 0);
    } catch (e: any) {
      onToast(e.message, true);
    }
  }
  useEffect(() => { load(); }, [page, typeFilter]);

  async function handleUpload(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('business_type', businessType);
      fd.append('sensitive', sensitive ? 'true' : 'false');
      await adminFetch('/api/klearvoy/admin/files', { method: 'POST', body: fd });
      onToast('文件上传成功');
      input.value = '';
      setPage(1);
      load(1);
    } catch (err: any) {
      onToast(err.message, true);
    } finally {
      setUploading(false);
    }
  }

  async function handleDownload(id: string) {
    try {
      const data = await adminFetch<{ url: string }>(`/api/klearvoy/files/${id}/download-url`);
      if (data?.url) window.open(data.url, '_blank', 'noopener,noreferrer');
    } catch (err: any) {
      onToast(err.message, true);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('确认删除该文件？')) return;
    try {
      await adminFetch(`/api/klearvoy/admin/files/${id}`, { method: 'DELETE' });
      onToast('文件已删除');
      load();
    } catch (err: any) {
      onToast(err.message, true);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / 20));

  return (
    <div>
      <div class="admin-top">
        <div>
          <h1 class="admin-page-title">文件管理</h1>
          <p class="admin-top-meta">共 {total} 个文件 · 支持对象存储直传、文件头安全校验与敏感文件登录鉴权</p>
        </div>
      </div>

      <div class="admin-paper">
        <div class="admin-toolbar" style="flex-wrap:wrap;gap:8px">
          <input
            data-admin-search
            class="admin-input"
            style="max-width:200px"
            placeholder="搜索文件名..."
            value={q}
            onInput={(e) => setQ((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => e.key === 'Enter' && (setPage(1), load(1))}
          />
          <button type="button" class="admin-btn-ghost" onClick={() => { setPage(1); load(1); }}>查询</button>
          <select class="admin-select" style="width:130px" value={typeFilter} onChange={(e) => { setTypeFilter((e.target as HTMLSelectElement).value); setPage(1); }}>
            <option value="">全部类型</option>
            <option value="CATALOG">产品目录</option>
            <option value="MANUAL">安装说明书</option>
            <option value="DOCUMENT">技术文档</option>
          </select>
          <span style="margin-inline-start:auto;display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <select class="admin-select" style="width:120px" value={businessType} onChange={(e) => setBusinessType((e.target as HTMLSelectElement).value)}>
              <option value="CATALOG">产品目录</option>
              <option value="MANUAL">安装说明书</option>
              <option value="DOCUMENT">技术文档</option>
            </select>
            <label style="display:flex;align-items:center;gap:6px;font-size:12px">
              <input type="checkbox" checked={sensitive} onChange={(e) => setSensitive((e.target as HTMLInputElement).checked)} />
              敏感文件
            </label>
            <label class="admin-btn-primary" style="cursor:pointer">
              {uploading ? '上传中...' : '上传文件'}
              <input type="file" hidden disabled={uploading} onChange={handleUpload} />
            </label>
            <button type="button" class="admin-btn-ghost" disabled={orphanScanning} onClick={scanOrphans}>
              {orphanScanning ? '扫描中...' : '扫描孤儿文件'}
            </button>
          </span>
        </div>

        {orphanReport && (
          <div style="margin:0 16px 12px;padding:12px;border:1px solid var(--border);border-radius:10px;background:var(--surface);font-size:12px;display:grid;gap:8px">
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
              <strong>{orphanReport.dry_run ? '孤儿文件预览（未删除）' : '孤儿文件清理结果'}</strong>
              <span class="admin-pill">已扫描 {orphanReport.scanned} 个对象</span>
              <span class={`admin-pill ${orphanReport.orphan_count > 0 ? 'warn' : 'ok'}`}>孤儿 {orphanReport.orphan_count} 个</span>
              {!orphanReport.dry_run && <span class="admin-pill accent">已删除 {orphanReport.deleted} 个</span>}
              <button type="button" class="admin-btn-ghost" style="margin-inline-start:auto;min-height:26px;font-size:11px" onClick={() => setOrphanReport(null)}>关闭</button>
              {orphanReport.dry_run && orphanReport.orphan_count > 0 && (
                <button type="button" class="admin-btn-danger" style="min-height:26px;font-size:11px" disabled={orphanCleaning} onClick={cleanupOrphans}>
                  {orphanCleaning ? '清理中...' : '确认清理孤儿文件'}
                </button>
              )}
            </div>
            {Array.isArray(orphanReport.orphans) && orphanReport.orphans.length > 0 && (
              <div style="max-height:140px;overflow-y:auto;font-family:monospace;font-size:11px;color:var(--slate);display:grid;gap:2px">
                {orphanReport.orphans.slice(0, 30).map((o: any) => (
                  <div key={o.key}>[{o.collection}] {o.key} ({formatBytes(o.size)})</div>
                ))}
                {(orphanReport.truncated || orphanReport.orphans.length > 30) && (
                  <div style="color:var(--muted)">…仅展示前 30 条（共 {orphanReport.orphan_count} 条）</div>
                )}
              </div>
            )}
          </div>
        )}

        <table class="admin-table">
          <thead><tr><th style="width:52px">预览</th><th>文件名</th><th>类型</th><th>大小</th><th>权限</th><th>上传人</th><th>时间</th><th>操作</th></tr></thead>
          <tbody>
            {items.map((f) => {
              const isImg = IMAGE_SUFFIXES.has((f.suffix || '').toLowerCase());
              return (
                <tr key={f.id}>
                  <td>
                    {isImg && f.preview_url ? (
                      <img src={f.preview_url} alt="" style="width:36px;height:36px;object-fit:cover;border-radius:6px;border:1px solid var(--border)" />
                    ) : (
                      <div style="width:36px;height:36px;border-radius:6px;background:var(--surface-muted);display:grid;place-items:center;font-size:10px;color:var(--muted)">{(f.suffix || '文件').replace('.', '').toUpperCase().slice(0, 4)}</div>
                    )}
                  </td>
                  <td><strong>{f.original_name}</strong></td>
                  <td>{FILE_TYPE_LABELS[f.business_type] || f.business_type || f.suffix || '-'}</td>
                  <td>{formatBytes(f.file_size)}</td>
                  <td><span class={`admin-pill ${f.sensitive ? 'warn' : 'ok'}`}>{f.sensitive ? '需登录' : '公开'}</span></td>
                  <td style="font-size:12px;color:var(--slate)">{f.uploader_name || '-'}</td>
                  <td style="font-size:12px;color:var(--muted);white-space:nowrap">{(f.created || '').slice(0, 10)}</td>
                  <td>
                    <div style="display:flex;gap:6px">
                      <button type="button" class="admin-btn-ghost" style="min-height:28px;font-size:12px" onClick={() => handleDownload(f.id)}>下载</button>
                      <button type="button" class="admin-btn-danger" style="min-height:28px;font-size:12px" onClick={() => handleDelete(f.id)}>删除</button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {items.length === 0 && (
              <tr><td colSpan={8} style="text-align:center;color:var(--muted);padding:32px">暂无上传文件</td></tr>
            )}
          </tbody>
        </table>

        <div class="admin-toolbar" style="justify-content:flex-end;border-top:1px solid var(--border-soft);border-bottom:0">
          <button type="button" class="admin-btn-ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>上一页</button>
          <span style="font-size:12px;color:var(--muted)">{page} / {totalPages}</span>
          <button type="button" class="admin-btn-ghost" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>下一页</button>
        </div>
      </div>
    </div>
  );
}

export function ArticleManagerView({ kind, onToast }: { kind: 'cases' | 'news'; onToast: (msg: string, isErr?: boolean) => void }) {
  const isCase = kind === 'cases';
  const title = isCase ? '案例管理' : '新闻管理';
  const [items, setItems] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [deletedMode, setDeletedMode] = useState('');
  const [editing, setEditing] = useState<any | null>(null);
  const [langTab, setLangTab] = useState('en');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  async function load(p = page) {
    try {
      const qs = new URLSearchParams({ page: String(p), size: '20' });
      if (deletedMode) qs.set('deleted', deletedMode);
      if (q.trim()) qs.set('q', q.trim());
      const data = await adminFetch(`/api/klearvoy/admin/${kind}?${qs.toString()}`);
      setItems(data.items || []);
      setTotal(data.total || 0);
    } catch (e: any) {
      onToast(e.message, true);
    }
  }
  useEffect(() => { setPage(1); load(1); }, [kind, deletedMode]);
  useEffect(() => { load(); }, [page]);

  const catLabel = (val: string) => {
    const list = isCase ? CASE_SECTORS : NEWS_CATEGORIES;
    return list.find(([k]) => k === val)?.[1] || val || '-';
  };

  async function save() {
    if (!editing || saving) return;
    setSaving(true);
    try {
      const body: Record<string, any> = {
        status: editing.status,
        sort_order: Number(editing.sort_order) || 0,
        legacy_image: editing.legacy_image || '',
        i18n: editing.i18n,
      };
      if (isCase) {
        body.sector = editing.sector;
      } else {
        body.category = editing.category;
        body.featured = Boolean(editing.featured);
        if (editing.published_at) body.published_at = editing.published_at;
      }
      if (editing.isNew) {
        const res = await adminFetch(`/api/klearvoy/admin/${kind}`, { method: 'POST', body: JSON.stringify(body) });
        onToast('已创建，可继续上传封面图');
        setEditing({ ...editing, id: res.id, isNew: false });
      } else {
        await adminFetch(`/api/klearvoy/admin/${kind}/${editing.id}`, { method: 'PATCH', body: JSON.stringify(body) });
        onToast('已保存');
        setEditing(null);
      }
      load();
    } catch (e: any) {
      onToast(e.message, true);
    } finally {
      setSaving(false);
    }
  }

  async function uploadCover(e: Event) {
    if (!editing || editing.isNew) return;
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await adminFetch(`/api/klearvoy/admin/${kind}/${editing.id}/image`, { method: 'POST', body: fd });
      setEditing((prev: any) => ({ ...prev, image: res.image, image_url: res.image_url }));
      onToast('封面图已上传（已自动压缩）');
      input.value = '';
      load();
    } catch (err: any) {
      onToast(err.message, true);
    } finally {
      setUploading(false);
    }
  }

  async function remove(id: string) {
    if (!confirm('确认移入回收站？')) return;
    try {
      await adminFetch(`/api/klearvoy/admin/${kind}/${id}`, { method: 'DELETE' });
      onToast('已移入回收站');
      load();
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  async function restore(id: string) {
    try {
      await adminFetch(`/api/klearvoy/admin/${kind}/${id}/restore`, { method: 'POST' });
      onToast('已恢复');
      load();
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / 20));
  const curLang = editing?.i18n?.[langTab] || { title: '', description: '', summary: '', content: '', review_status: 'DRAFT' };
  const setLangField = (k: string, val: string) =>
    setEditing({ ...editing, i18n: { ...editing.i18n, [langTab]: { ...curLang, [k]: val } } });

  return (
    <div>
      <div class="admin-top">
        <div>
          <h1 class="admin-page-title">{title}</h1>
          <p class="admin-top-meta">发布状态设为「已发布」且至少英语「已审核」后会在前台自动显示</p>
        </div>
        <button
          type="button"
          class="admin-btn-primary"
          onClick={() => {
            setLangTab('en');
            setEditing({
              isNew: true,
              status: 'DRAFT',
              sort_order: 0,
              sector: 'hotel',
              category: 'product',
              featured: false,
              published_at: new Date().toISOString().slice(0, 10),
              legacy_image: '',
              image_url: '',
              i18n: {
                en: { title: '', description: '', summary: '', content: '', review_status: 'DRAFT' },
                zh: { title: '', description: '', summary: '', content: '', review_status: 'DRAFT' },
              },
            });
          }}
        >
          + 新建{isCase ? '案例' : '新闻'}
        </button>
      </div>

      <div class="admin-paper">
        <div class="admin-toolbar" style="flex-wrap:wrap;gap:8px">
          <input
            data-admin-search
            class="admin-input"
            style="max-width:220px"
            placeholder="搜索标题 / 分类..."
            value={q}
            onInput={(e) => setQ((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => e.key === 'Enter' && (setPage(1), load(1))}
          />
          <button type="button" class="admin-btn-ghost" onClick={() => { setPage(1); load(1); }}>查询</button>
          <select class="admin-select" style="width:130px;margin-inline-start:auto" value={deletedMode} onChange={(e) => setDeletedMode((e.target as HTMLSelectElement).value)}>
            <option value="">正常列表</option>
            <option value="only">回收站</option>
            <option value="all">全部含已删</option>
          </select>
        </div>

        <table class="admin-table">
          <thead>
            <tr>
              <th style="width:56px">封面</th>
              <th>标题</th>
              <th>{isCase ? '行业' : '分类'}</th>
              {!isCase && <th>精选</th>}
              {!isCase && <th>发布日期</th>}
              <th>状态</th>
              <th>排序</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.id}>
                <td>
                  {it.image_url ? (
                    <img src={it.image_url} alt="" style="width:44px;height:32px;object-fit:cover;border-radius:6px;border:1px solid var(--border)" />
                  ) : (
                    <div style="width:44px;height:32px;border:1px dashed var(--border);border-radius:6px;display:grid;place-items:center;font-size:10px;color:var(--muted)">无图</div>
                  )}
                </td>
                <td><strong>{it.i18n?.zh?.title || it.i18n?.en?.title || '(未命名)'}</strong></td>
                <td>{catLabel(isCase ? it.sector : it.category)}</td>
                {!isCase && <td>{it.featured ? <span class="admin-pill accent">精选</span> : '-'}</td>}
                {!isCase && <td style="font-size:12px;color:var(--muted)">{(it.published_at || '').slice(0, 10) || '-'}</td>}
                <td>
                  {it.deleted_at ? (
                    <span class="admin-pill err">已删除</span>
                  ) : (
                    <span class={`admin-pill ${it.status === 'PUBLISHED' ? 'ok' : 'warn'}`}>{ARTICLE_STATUS_LABELS[it.status] || it.status}</span>
                  )}
                </td>
                <td>{it.sort_order}</td>
                <td>
                  <div style="display:flex;gap:6px">
                    <button type="button" class="admin-btn-ghost" style="min-height:28px;font-size:12px" onClick={() => { setLangTab('en'); setEditing({ ...it, isNew: false }); }}>编辑</button>
                    {it.deleted_at ? (
                      <button type="button" class="admin-btn-ghost" style="min-height:28px;font-size:12px" onClick={() => restore(it.id)}>恢复</button>
                    ) : (
                      <button type="button" class="admin-btn-danger" style="min-height:28px;font-size:12px" onClick={() => remove(it.id)}>删除</button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr><td colSpan={isCase ? 6 : 8} style="text-align:center;color:var(--muted);padding:32px">暂无{isCase ? '案例' : '新闻'}数据</td></tr>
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
          <div class="admin-drawer" style="width:min(720px,100%)">
            <div class="admin-drawer-head">
              <h2>{editing.isNew ? `新建${isCase ? '案例' : '新闻'}` : `编辑${isCase ? '案例' : '新闻'}`}</h2>
              <button type="button" class="admin-btn-ghost" onClick={() => setEditing(null)}>关闭</button>
            </div>
            <div class="admin-drawer-body" style="display:grid;gap:12px">
              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px">
                <label style="font-size:12px">{isCase ? '行业分类' : '新闻分类'}
                  <select class="admin-select mt-1" value={isCase ? editing.sector || 'hotel' : editing.category || 'product'} onChange={(e) => setEditing({ ...editing, [isCase ? 'sector' : 'category']: (e.target as HTMLSelectElement).value })}>
                    {(isCase ? CASE_SECTORS : NEWS_CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                </label>
                <label style="font-size:12px">发布状态
                  <select class="admin-select mt-1" value={editing.status} onChange={(e) => setEditing({ ...editing, status: (e.target as HTMLSelectElement).value })}>
                    <option value="DRAFT">草稿</option>
                    <option value="PUBLISHED">已发布</option>
                  </select>
                </label>
                <label style="font-size:12px">排序（越小越靠前）
                  <input class="admin-input mt-1" type="number" value={editing.sort_order ?? 0} onInput={(e) => setEditing({ ...editing, sort_order: Number((e.target as HTMLInputElement).value) || 0 })} />
                </label>
                {!isCase && (
                  <label style="font-size:12px">发布日期
                    <input class="admin-input mt-1" type="date" value={(editing.published_at || '').slice(0, 10)} onInput={(e) => setEditing({ ...editing, published_at: (e.target as HTMLInputElement).value })} />
                  </label>
                )}
              </div>

              {!isCase && (
                <label style="display:flex;align-items:center;gap:6px;font-size:12px">
                  <input type="checkbox" checked={Boolean(editing.featured)} onChange={(e) => setEditing({ ...editing, featured: (e.target as HTMLInputElement).checked })} />
                  设为精选新闻
                </label>
              )}

              <div style="display:grid;gap:8px;border:1px solid var(--border-soft);border-radius:10px;padding:12px;background:#F8FBFA">
                <div style="display:flex;justify-content:space-between;align-items:center">
                  <span style="font-size:12px;font-weight:600">封面图</span>
                  {!editing.isNew ? (
                    <label class="admin-btn-primary" style="min-height:26px;font-size:12px;cursor:pointer">
                      {uploading ? '上传中...' : '上传图片'}
                      <input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={uploading} onChange={uploadCover} />
                    </label>
                  ) : (
                    <span style="font-size:11px;color:var(--muted)">先保存创建后可上传本地图片</span>
                  )}
                </div>
                {editing.image_url && (
                  <img src={editing.image_url} alt="" style="max-height:140px;object-fit:contain;border-radius:8px;background:#fff;padding:4px;border:1px solid var(--border)" />
                )}
                <label style="font-size:11px;color:var(--muted)">或直接填写图片链接
                  <input class="admin-input mt-1" value={editing.legacy_image || ''} onInput={(e) => setEditing({ ...editing, legacy_image: (e.target as HTMLInputElement).value })} />
                </label>
              </div>

              <div class="admin-lang-tabs">
                {LANGS.map((l) => {
                  const st = editing.i18n?.[l]?.review_status;
                  return (
                    <button key={l} type="button" onClick={() => setLangTab(l)} class={`admin-lang-tab ${langTab === l ? 'active' : ''} ${st === 'REVIEWED' ? 'reviewed' : ''}`}>
                      {LANG_NAMES[l] || l} {st === 'REVIEWED' ? '✓' : ''}
                    </button>
                  );
                })}
              </div>
              <div style="background:#F8FBFA;border:1px solid var(--border-soft);border-radius:10px;padding:12px;display:grid;gap:8px">
                <div style="display:flex;justify-content:space-between;align-items:center">
                  <strong style="font-size:12px">{LANG_NAMES[langTab] || langTab}</strong>
                  <select class="admin-select" style="width:130px" value={curLang.review_status || 'DRAFT'} onChange={(e) => setLangField('review_status', (e.target as HTMLSelectElement).value)}>
                    <option value="DRAFT">草稿</option>
                    <option value="REVIEWED">已审核</option>
                  </select>
                </div>
                <input dir={RTL_LANGS.has(langTab) ? 'rtl' : 'ltr'} class="admin-input" placeholder="标题" value={curLang.title || ''} onInput={(e) => setLangField('title', (e.target as HTMLInputElement).value)} />
                {isCase ? (
                  <textarea dir={RTL_LANGS.has(langTab) ? 'rtl' : 'ltr'} class="admin-textarea" rows={4} placeholder="案例描述" value={curLang.description || ''} onInput={(e) => setLangField('description', (e.target as HTMLTextAreaElement).value)} />
                ) : (
                  <>
                    <input dir={RTL_LANGS.has(langTab) ? 'rtl' : 'ltr'} class="admin-input" placeholder="摘要" value={curLang.summary || ''} onInput={(e) => setLangField('summary', (e.target as HTMLInputElement).value)} />
                    <textarea dir={RTL_LANGS.has(langTab) ? 'rtl' : 'ltr'} class="admin-textarea" rows={6} placeholder="正文" value={curLang.content || ''} onInput={(e) => setLangField('content', (e.target as HTMLTextAreaElement).value)} />
                  </>
                )}
              </div>
            </div>
            <div class="admin-drawer-foot">
              <button type="button" class="admin-btn-ghost" onClick={() => setEditing(null)}>取消</button>
              <button type="button" class="admin-btn-primary" disabled={saving} onClick={save}>{saving ? '保存中...' : '保存'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
