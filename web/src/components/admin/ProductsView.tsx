import { useEffect, useState } from 'preact/hooks';
import { adminFetch, LANGS, LANG_NAMES, PRODUCT_STATUS_LABELS } from './adminApi';
import type { NavFilter } from './AdminShell';

interface Props {
  onToast: (msg: string, isErr?: boolean) => void;
  initialFilter?: NavFilter;
}

const RTL_LANGS = new Set(['ar', 'he']);

export default function ProductsView({ onToast, initialFilter }: Props) {
  const [items, setItems] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<Record<string, number>>({ all: 0, ACTIVE: 0, DRAFT: 0, INACTIVE: 0 });
  const [q, setQ] = useState('');
  const [status, setStatus] = useState(initialFilter?.status || '');
  const [deletedMode, setDeletedMode] = useState(initialFilter?.deleted || '');
  const [seriesFilter, setSeriesFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [materialFilter, setMaterialFilter] = useState('');
  const [sortBy, setSortBy] = useState('newest');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selected, setSelected] = useState<string[]>([]);
  const [dicts, setDicts] = useState<any[]>([]);
  const [series, setSeries] = useState<any[]>([]);
  const [editing, setEditing] = useState<any | null>(null);
  const [langTab, setLangTab] = useState('en');
  const [uploadingImgs, setUploadingImgs] = useState(false);
  const [saving, setSaving] = useState(false);
  const [lightbox, setLightbox] = useState<{ imgs: { url: string; alt: string }[]; idx: number } | null>(null);

  function buildFilterParams(includePage = true) {
    const qs = new URLSearchParams();
    if (includePage) {
      qs.set('page', String(page));
      qs.set('size', String(pageSize));
    }
    if (q.trim()) qs.set('q', q.trim());
    if (status) qs.set('status', status);
    if (deletedMode) qs.set('deleted', deletedMode);
    if (seriesFilter) qs.set('series', seriesFilter);
    if (categoryFilter) qs.set('category', categoryFilter);
    if (materialFilter) qs.set('material', materialFilter);
    if (sortBy && sortBy !== 'newest') qs.set('sort', sortBy);
    return qs;
  }

  async function load(override?: { q?: string; status?: string; deleted?: string; series?: string; category?: string; material?: string; sort?: string; page?: number }) {
    try {
      const qs = buildFilterParams(true);
      const applyOpt = (key: string, val?: string, defaultVal = '') => {
        if (val === undefined) return;
        if (val && val !== defaultVal) qs.set(key, val);
        else qs.delete(key);
      };
      applyOpt('q', override?.q);
      applyOpt('status', override?.status);
      applyOpt('deleted', override?.deleted);
      applyOpt('series', override?.series);
      applyOpt('category', override?.category);
      applyOpt('material', override?.material);
      applyOpt('sort', override?.sort, 'newest');
      if (override?.page !== undefined) qs.set('page', String(override.page));
      const data = await adminFetch(`/api/klearvoy/admin/products?${qs.toString()}`);
      setItems(data.items || []);
      setTotal(data.total || 0);
      if (data.counts) setCounts(data.counts);
      setSelected([]);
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
    if (!initialFilter) return;
    if (initialFilter.openCreate) {
      openCreate();
    } else if (initialFilter.editId) {
      openEdit(initialFilter.editId);
    }
    if (initialFilter.status !== undefined) setStatus(initialFilter.status);
    if (initialFilter.deleted !== undefined) setDeletedMode(initialFilter.deleted);
    setPage(1);
    load({
      status: initialFilter.status ?? status,
      deleted: initialFilter.deleted ?? deletedMode,
      page: 1,
    });
  }, [initialFilter?.ts]);

  useEffect(() => {
    load();
  }, [page, pageSize, status, deletedMode, seriesFilter, categoryFilter, materialFilter, sortBy]);

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null);
      if (e.key === 'ArrowRight') setLightbox((lb) => lb ? { ...lb, idx: (lb.idx + 1) % lb.imgs.length } : null);
      if (e.key === 'ArrowLeft') setLightbox((lb) => lb ? { ...lb, idx: (lb.idx - 1 + lb.imgs.length) % lb.imgs.length } : null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox]);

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
      needs_review: false,
      remark: '',
      images_list: [],
      images: [],
      legacy_images: [],
      i18n: { en: { name: '', description: '', review_status: 'DRAFT' }, zh: { name: '', description: '', review_status: 'DRAFT' } },
      variants: [],
    });
  }

  async function openEdit(id: string) {
    try {
      const detail = await adminFetch(`/api/klearvoy/admin/products/${id}`);
      setLangTab('en');
      setEditing({
        ...detail,
        isNew: false,
        materials: detail.materials || [],
        finishes: detail.finishes || [],
        images_list: detail.images_list || [],
        i18n: detail.i18n || {},
        variants: detail.variants || [],
      });
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  async function saveEditing() {
    if (!editing || saving) return;
    if (!editing.company_code?.trim()) {
      onToast('请填写我司编码', true);
      return;
    }
    setSaving(true);
    try {
      const payload = {
        company_code: editing.company_code.trim(),
        sht_model: editing.sht_model || '',
        series: editing.series || '',
        category: editing.category || '',
        style: editing.style || '',
        install_method: editing.install_method || '',
        materials: editing.materials || [],
        finishes: editing.finishes || [],
        subtype: editing.subtype || '',
        status: editing.status,
        needs_review: Boolean(editing.needs_review),
        remark: editing.remark || '',
        i18n: editing.i18n,
        variants: (editing.variants || []).map((v: any) => ({
          ...v,
          length_mm: Number(v.length_mm) || 0,
          width_mm: Number(v.width_mm) || 0,
          height_mm: Number(v.height_mm) || 0,
          thickness_mm: Number(v.thickness_mm) || 0,
          is_default: Boolean(v.is_default),
          needs_review: Boolean(v.needs_review),
        })),
      };
      if (editing.isNew) {
        const created = await adminFetch('/api/klearvoy/admin/products', { method: 'POST', body: JSON.stringify(payload) });
        onToast('产品已创建，可继续上传产品图片');
        await openEdit(created.id);
      } else {
        await adminFetch(`/api/klearvoy/admin/products/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        onToast('产品已保存');
        setEditing(null);
      }
      load();
    } catch (e: any) {
      onToast(e.message, true);
    } finally {
      setSaving(false);
    }
  }

  async function uploadProductImages(e: Event) {
    if (!editing || editing.isNew) return;
    const input = e.target as HTMLInputElement;
    const files = Array.from(input.files || []);
    if (!files.length) return;
    setUploadingImgs(true);
    try {
      const fd = new FormData();
      files.forEach((f) => fd.append('images', f));
      const updated = await adminFetch(`/api/klearvoy/admin/products/${editing.id}/images`, { method: 'POST', body: fd });
      setEditing((prev: any) => ({ ...prev, images: updated.images || [], legacy_images: updated.legacy_images || [], images_list: updated.images_list || [] }));
      onToast(`已上传 ${files.length} 张图片（已自动压缩为 WebP）`);
      input.value = '';
      load();
    } catch (err: any) {
      onToast(err.message, true);
    } finally {
      setUploadingImgs(false);
    }
  }

  async function deleteProductImage(img: any) {
    if (!editing || editing.isNew || !confirm('确认删除这张图片？')) return;
    try {
      const updated = await adminFetch(`/api/klearvoy/admin/products/${editing.id}/images`, {
        method: 'DELETE',
        body: JSON.stringify({ kind: img.kind, name: img.name, url: img.url }),
      });
      setEditing((prev: any) => ({ ...prev, images: updated.images || [], legacy_images: updated.legacy_images || [], images_list: updated.images_list || [] }));
      onToast('图片已删除');
      load();
    } catch (err: any) {
      onToast(err.message, true);
    }
  }

  async function setCoverImage(img: any) {
    if (!editing || editing.isNew) return;
    try {
      const updated = await adminFetch(`/api/klearvoy/admin/products/${editing.id}/images/order`, {
        method: 'PATCH',
        body: JSON.stringify({ cover_kind: img.kind, cover_key: img.kind === 'pb' ? img.name : img.url }),
      });
      setEditing((prev: any) => ({ ...prev, images: updated.images || [], legacy_images: updated.legacy_images || [], images_list: updated.images_list || [] }));
      onToast('已设为主图');
      load();
    } catch (err: any) {
      onToast(err.message, true);
    }
  }

  async function movePBImage(name: string, dir: -1 | 1) {
    if (!editing || editing.isNew) return;
    const cur: string[] = [...(editing.images || [])];
    const idx = cur.indexOf(name);
    const nextIdx = idx + dir;
    if (idx < 0 || nextIdx < 0 || nextIdx >= cur.length) return;
    [cur[idx], cur[nextIdx]] = [cur[nextIdx]!, cur[idx]!];
    try {
      const updated = await adminFetch(`/api/klearvoy/admin/products/${editing.id}/images/order`, {
        method: 'PATCH',
        body: JSON.stringify({ pb_order: cur }),
      });
      setEditing((prev: any) => ({ ...prev, images: updated.images || [], images_list: updated.images_list || [] }));
      load();
    } catch (err: any) {
      onToast(err.message, true);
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
    if (!confirm('彻底删除后不可恢复，确认继续？')) return;
    try {
      await adminFetch(`/api/klearvoy/admin/products/${id}/purge`, { method: 'DELETE' });
      onToast('已彻底删除');
      load();
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  async function handleBatchStatus(nextStatus: 'ACTIVE' | 'DRAFT' | 'INACTIVE') {
    if (!selected.length) return;
    try {
      const r = await adminFetch('/api/klearvoy/admin/products/batch-status', {
        method: 'POST',
        body: JSON.stringify({ ids: selected, status: nextStatus }),
      });
      const failed: Array<{ id?: string; error?: string }> = Array.isArray(r?.failed) ? r.failed : [];
      if (failed.length > 0) {
        const preview = failed.slice(0, 3).map((f) => `${f.id || '?'}: ${f.error || '失败'}`).join('；');
        onToast(`已更新 ${r?.updated ?? 0} 款为「${PRODUCT_STATUS_LABELS[nextStatus]}」，失败 ${failed.length} 款（${preview}）`, true);
      } else {
        onToast(`已批量更新 ${r.updated} 款产品为「${PRODUCT_STATUS_LABELS[nextStatus]}」`);
      }
      load();
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  async function handleBatchDelete() {
    if (!selected.length || !confirm(`确认批量移入回收站选中的 ${selected.length} 款产品？`)) return;
    try {
      const r = await adminFetch('/api/klearvoy/admin/products/batch-delete', {
        method: 'POST',
        body: JSON.stringify({ ids: selected }),
      });
      const failed: Array<{ id?: string; error?: string }> = Array.isArray(r?.failed) ? r.failed : [];
      if (failed.length > 0) {
        const preview = failed.slice(0, 3).map((f) => `${f.id || '?'}: ${f.error || '失败'}`).join('；');
        onToast(`已移入回收站 ${r?.deleted ?? 0} 款，失败 ${failed.length} 款（${preview}）`, true);
      } else {
        onToast(`已批量移入回收站 ${r?.deleted ?? selected.length} 款产品`);
      }
      load();
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  function toggleMulti(field: 'materials' | 'finishes', id: string) {
    setEditing((prev: any) => {
      const cur: string[] = prev[field] || [];
      return { ...prev, [field]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] };
    });
  }

  const allSelected = items.length > 0 && items.every((p) => selected.includes(p.id));
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const curLang = editing?.i18n?.[langTab] || { name: '', description: '', review_status: 'DRAFT' };
  const exportHref = `/api/klearvoy/admin/export/products?${buildFilterParams(false).toString()}`;

  return (
    <div>
      <div class="admin-top">
        <div>
          <h1 class="admin-page-title">产品管理</h1>
          <p class="admin-top-meta">共 {total} 款 · 支持图库上传排序、多维筛选、批量上下架、多规格变体与 10 语言维护</p>
        </div>
        <div class="admin-top-actions">
          <a href={exportHref} class="admin-btn-ghost">导出当前表格</a>
          {selected.length > 0 && (
            <>
              <button type="button" class="admin-btn-ghost" onClick={() => handleBatchStatus('ACTIVE')}>批量上架 ({selected.length})</button>
              <button type="button" class="admin-btn-ghost" onClick={() => handleBatchStatus('INACTIVE')}>批量下架</button>
              <button type="button" class="admin-btn-danger" onClick={handleBatchDelete}>批量删除</button>
            </>
          )}
          <button type="button" class="admin-btn-primary" onClick={openCreate}>+ 新建产品</button>
        </div>
      </div>

      <div class="admin-paper">
        <div class="admin-toolbar" style="flex-wrap:wrap;gap:8px">
          {[
            ['', `全部 (${counts.all ?? 0})`],
            ['ACTIVE', `在售 (${counts.ACTIVE ?? 0})`],
            ['DRAFT', `草稿 (${counts.DRAFT ?? 0})`],
            ['INACTIVE', `停产 (${counts.INACTIVE ?? 0})`],
          ].map(([k, l]) => (
            <button key={k || 'all'} type="button" onClick={() => { setStatus(k!); setPage(1); }} class={`admin-lang-tab ${status === k ? 'active' : ''}`}>
              {l}
            </button>
          ))}
          <select class="admin-select" style="width:120px;margin-inline-start:auto" value={deletedMode} onChange={(e) => { setDeletedMode((e.target as HTMLSelectElement).value); setPage(1); }}>
            <option value="">正常列表</option>
            <option value="only">回收站</option>
            <option value="all">全部含已删</option>
          </select>
        </div>

        <div class="admin-toolbar" style="flex-wrap:wrap;gap:8px">
          <input
            data-admin-search
            class="admin-input"
            style="max-width:220px"
            placeholder="搜索编码 / 型号 / 名称..."
            value={q}
            onInput={(e) => setQ((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => e.key === 'Enter' && (setPage(1), load({ page: 1 }))}
          />
          <button type="button" class="admin-btn-ghost" onClick={() => { setPage(1); load({ page: 1 }); }}>查询</button>
          <select class="admin-select" style="width:130px" value={seriesFilter} onChange={(e) => { setSeriesFilter((e.target as HTMLSelectElement).value); setPage(1); }}>
            <option value="">全部系列</option>
            {series.map((s) => <option key={s.id} value={s.id}>{s.i18n?.zh?.name || s.slug}</option>)}
          </select>
          <select class="admin-select" style="width:130px" value={categoryFilter} onChange={(e) => { setCategoryFilter((e.target as HTMLSelectElement).value); setPage(1); }}>
            <option value="">全部类目</option>
            {dictOf('category').map((d) => <option key={d.id} value={d.id}>{d.i18n?.zh?.name || d.code}</option>)}
          </select>
          <select class="admin-select" style="width:130px" value={materialFilter} onChange={(e) => { setMaterialFilter((e.target as HTMLSelectElement).value); setPage(1); }}>
            <option value="">全部材质</option>
            {dictOf('material').map((d) => <option key={d.id} value={d.id}>{d.i18n?.zh?.name || d.code}</option>)}
          </select>
          <select class="admin-select" style="width:120px" value={sortBy} onChange={(e) => { setSortBy((e.target as HTMLSelectElement).value); setPage(1); }}>
            <option value="newest">最新更新</option>
            <option value="code_asc">编码升序</option>
            <option value="code_desc">编码降序</option>
          </select>
          {(q || seriesFilter || categoryFilter || materialFilter || status || deletedMode) && (
            <button type="button" class="admin-btn-ghost" style="font-size:12px" onClick={() => { setQ(''); setSeriesFilter(''); setCategoryFilter(''); setMaterialFilter(''); setSortBy('newest'); setStatus(''); setDeletedMode(''); setPage(1); load({ q: '', series: '', category: '', material: '', sort: 'newest', status: '', deleted: '', page: 1 }); }}>清空筛选</button>
          )}
        </div>

        <div style="overflow-x:auto">
          <table class="admin-table">
            <thead>
              <tr>
                <th style="width:32px">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={() => setSelected(allSelected ? [] : items.map((p) => p.id))}
                  />
                </th>
                <th style="width:58px">主图</th>
                <th>编码</th>
                <th>名称（中 / 英）</th>
                <th>类目</th>
                <th>变体</th>
                <th>状态</th>
                <th>更新时间</th>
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
                    {p.thumbnail ? (
                      <button
                        type="button"
                        onClick={() => setLightbox({ imgs: (p.images_list || []).map((im: any) => ({ url: im.url, alt: p.company_code })), idx: 0 })}
                        style="width:44px;height:44px;padding:2px;border:1px solid var(--border);border-radius:6px;background:#fff;cursor:pointer;overflow:hidden"
                      >
                        <img src={p.thumbnail} alt={p.company_code} style="width:100%;height:100%;object-fit:contain" loading="lazy" />
                      </button>
                    ) : (
                      <div style="width:44px;height:44px;border:1px dashed var(--border);border-radius:6px;display:grid;place-items:center;font-size:10px;color:var(--muted)">无图</div>
                    )}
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
                  <td style="font-size:12px;color:var(--muted);white-space:nowrap">{(p.updated || '').slice(0, 10)}</td>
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
                <tr><td colSpan={9} style="text-align:center;color:var(--muted);padding:32px">暂无匹配产品</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div class="admin-toolbar" style="justify-content:space-between;border-top:1px solid var(--border-soft);border-bottom:0">
          <select class="admin-select" style="width:110px" value={pageSize} onChange={(e) => { setPageSize(Number((e.target as HTMLSelectElement).value)); setPage(1); }}>
            <option value={10}>10 条/页</option>
            <option value={20}>20 条/页</option>
            <option value={40}>40 条/页</option>
          </select>
          <div style="display:flex;align-items:center;gap:8px">
            <button type="button" class="admin-btn-ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>上一页</button>
            <span style="font-size:12px;color:var(--muted)">{page} / {totalPages}</span>
            <button type="button" class="admin-btn-ghost" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>下一页</button>
          </div>
        </div>
      </div>

      {lightbox && (
        <div class="admin-cmd-root" style="padding:4vh 16px;align-items:center" onClick={() => setLightbox(null)}>
          <div style="position:relative;max-width:90vw;max-height:85vh;background:#fff;border-radius:12px;padding:12px" onClick={(e) => e.stopPropagation()}>
            <img src={lightbox.imgs[lightbox.idx]?.url} alt={lightbox.imgs[lightbox.idx]?.alt} style="max-width:85vw;max-height:72vh;object-fit:contain;display:block;margin:0 auto" />
            <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;gap:12px">
              <button type="button" class="admin-btn-ghost" disabled={lightbox.imgs.length <= 1} onClick={() => setLightbox({ ...lightbox, idx: (lightbox.idx - 1 + lightbox.imgs.length) % lightbox.imgs.length })}>上一张</button>
              <span style="font-size:12px;color:var(--muted)">{lightbox.idx + 1} / {lightbox.imgs.length}</span>
              <button type="button" class="admin-btn-ghost" disabled={lightbox.imgs.length <= 1} onClick={() => setLightbox({ ...lightbox, idx: (lightbox.idx + 1) % lightbox.imgs.length })}>下一张</button>
              <button type="button" class="admin-btn-ghost" onClick={() => setLightbox(null)}>关闭</button>
            </div>
          </div>
        </div>
      )}

      {editing && (
        <div class="admin-drawer-root">
          <button type="button" class="admin-drawer-overlay" onClick={() => setEditing(null)} />
          <div class="admin-drawer" style="width:min(760px,100%)">
            <div class="admin-drawer-head">
              <h2>{editing.isNew ? '新建产品' : `编辑产品 · ${editing.company_code}`}</h2>
              <button type="button" class="admin-btn-ghost" onClick={() => setEditing(null)}>关闭</button>
            </div>
            <div class="admin-drawer-body" style="display:grid;gap:14px">
              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px">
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
                <label style="font-size:12px">安装方式
                  <select class="admin-select mt-1" value={editing.install_method || ''} onChange={(e) => setEditing({ ...editing, install_method: (e.target as HTMLSelectElement).value })}>
                    <option value="">未选择</option>
                    {dictOf('install_method').map((d) => <option key={d.id} value={d.id}>{d.i18n?.zh?.name || d.code}</option>)}
                  </select>
                </label>
                <label style="font-size:12px">细分类型
                  <input class="admin-input mt-1" placeholder="如：拉手 / 暗拉手" value={editing.subtype || ''} onInput={(e) => setEditing({ ...editing, subtype: (e.target as HTMLInputElement).value })} />
                </label>
              </div>

              <div style="display:grid;gap:8px">
                <div style="font-size:12px;font-weight:600">材质（多选）</div>
                <div style="display:flex;flex-wrap:wrap;gap:6px">
                  {dictOf('material').map((d) => {
                    const active = (editing.materials || []).includes(d.id);
                    return (
                      <button key={d.id} type="button" class={`admin-lang-tab ${active ? 'active' : ''}`} onClick={() => toggleMulti('materials', d.id)}>
                        {d.i18n?.zh?.name || d.code}
                      </button>
                    );
                  })}
                </div>
                <div style="font-size:12px;font-weight:600;margin-top:4px">表面处理（多选）</div>
                <div style="display:flex;flex-wrap:wrap;gap:6px">
                  {dictOf('finish').map((d) => {
                    const active = (editing.finishes || []).includes(d.id);
                    return (
                      <button key={d.id} type="button" class={`admin-lang-tab ${active ? 'active' : ''}`} onClick={() => toggleMulti('finishes', d.id)}>
                        {d.i18n?.zh?.name || d.code}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label style="display:flex;align-items:center;gap:6px;font-size:12px">
                <input type="checkbox" checked={Boolean(editing.needs_review)} onChange={(e) => setEditing({ ...editing, needs_review: (e.target as HTMLInputElement).checked })} />
                标记为待人工复核
              </label>

              <div style="border-top:1px solid var(--border-soft);padding-top:12px">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
                  <span style="font-size:12px;font-weight:600">产品图库 ({(editing.images_list || []).length})</span>
                  {!editing.isNew ? (
                    <label class="admin-btn-primary" style="min-height:28px;font-size:12px;cursor:pointer">
                      {uploadingImgs ? '上传压缩中...' : '+ 上传图片（自动转高清网页图）'}
                      <input type="file" multiple accept="image/jpeg,image/png,image/webp" hidden disabled={uploadingImgs} onChange={uploadProductImages} />
                    </label>
                  ) : (
                    <span style="font-size:11px;color:var(--muted)">保存创建后即可上传多张产品图</span>
                  )}
                </div>
                {(editing.images_list || []).length > 0 && (
                  <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px">
                    {(editing.images_list || []).map((img: any, idx: number) => (
                      <div key={img.url} style="border:1px solid var(--border);border-radius:8px;padding:6px;background:#F8FBFA;display:grid;gap:6px">
                        <div style="position:relative;aspect-ratio:1/1;background:#fff;border-radius:6px;overflow:hidden">
                          <img src={img.thumb || img.url} alt="" style="width:100%;height:100%;object-fit:contain" />
                          {img.is_cover && (
                            <span class="admin-pill ok" style="position:absolute;top:4px;inset-inline-start:4px;font-size:10px">主图</span>
                          )}
                        </div>
                        <div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:center">
                          {!img.is_cover && (
                            <button type="button" class="admin-btn-ghost" style="min-height:22px;padding:1px 6px;font-size:10px" onClick={() => setCoverImage(img)}>设为主图</button>
                          )}
                          {img.kind === 'pb' && (
                            <>
                              <button type="button" class="admin-btn-ghost" style="min-height:22px;padding:1px 5px;font-size:10px" onClick={() => movePBImage(img.name, -1)}>←</button>
                              <button type="button" class="admin-btn-ghost" style="min-height:22px;padding:1px 5px;font-size:10px" onClick={() => movePBImage(img.name, 1)}>→</button>
                            </>
                          )}
                          <button type="button" class="admin-btn-danger" style="min-height:22px;padding:1px 6px;font-size:10px" onClick={() => deleteProductImage(img)}>删</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <label style="font-size:12px">内部备注（公开接口绝不下发）<textarea class="admin-textarea mt-1" rows={2} value={editing.remark || ''} onInput={(e) => setEditing({ ...editing, remark: (e.target as HTMLTextAreaElement).value })} /></label>

              <div style="border-top:1px solid var(--border-soft);padding-top:12px">
                <div style="font-size:12px;font-weight:600;margin-bottom:8px">10 语言名称与描述</div>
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
                <div style="display:grid;gap:8px;background:#F8FBFA;padding:12px;border-radius:10px;border:1px solid var(--border-soft)">
                  <div style="font-size:12px;font-weight:600">{LANG_NAMES[langTab]}</div>
                  <input
                    dir={RTL_LANGS.has(langTab) ? 'rtl' : 'ltr'}
                    class="admin-input"
                    placeholder="产品名称"
                    value={curLang.name || ''}
                    onInput={(e) => setEditing({ ...editing, i18n: { ...editing.i18n, [langTab]: { ...curLang, name: (e.target as HTMLInputElement).value, review_status: curLang.review_status || 'DRAFT' } } })}
                  />
                  <textarea
                    dir={RTL_LANGS.has(langTab) ? 'rtl' : 'ltr'}
                    class="admin-textarea"
                    rows={3}
                    placeholder="产品描述"
                    value={curLang.description || ''}
                    onInput={(e) => setEditing({ ...editing, i18n: { ...editing.i18n, [langTab]: { ...curLang, description: (e.target as HTMLTextAreaElement).value, review_status: curLang.review_status || 'DRAFT' } } })}
                  />
                  <select class="admin-select" style="width:160px" value={curLang.review_status || 'DRAFT'} onChange={(e) => setEditing({ ...editing, i18n: { ...editing.i18n, [langTab]: { ...curLang, review_status: (e.target as HTMLSelectElement).value } } })}>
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
                        variants: [
                          ...(editing.variants || []),
                          { variant_code: '', size_text: '', install_method_code: '', length_mm: '', width_mm: '', height_mm: '', thickness_mm: '', is_default: (editing.variants || []).length === 0, needs_review: false },
                        ],
                      })
                    }
                  >
                    + 添加变体
                  </button>
                </div>
                {(editing.variants || []).map((v: any, idx: number) => {
                  const updateV = (patch: Record<string, any>) => {
                    const next = [...editing.variants];
                    next[idx] = { ...v, ...patch };
                    setEditing({ ...editing, variants: next });
                  };
                  return (
                    <div key={idx} style="border:1px solid var(--border-soft);background:#F8FBFA;border-radius:8px;padding:8px;margin-bottom:8px;display:grid;gap:6px">
                      <div style="display:grid;grid-template-columns:120px 1fr 130px auto;gap:6px;align-items:center">
                        <input class="admin-input" placeholder="规格编码" value={v.variant_code || ''} onInput={(e) => updateV({ variant_code: (e.target as HTMLInputElement).value })} />
                        <input class="admin-input" placeholder="尺寸文案（如 564×475mm）" value={v.size_text || ''} onInput={(e) => updateV({ size_text: (e.target as HTMLInputElement).value })} />
                        <select class="admin-select" value={v.install_method_code || ''} onChange={(e) => updateV({ install_method_code: (e.target as HTMLSelectElement).value })}>
                          <option value="">安装方式</option>
                          {dictOf('install_method').map((d) => <option key={d.code} value={d.code}>{d.i18n?.zh?.name || d.code}</option>)}
                        </select>
                        <button type="button" class="admin-btn-danger" style="min-height:32px;padding:0 8px;font-size:12px" onClick={() => setEditing({ ...editing, variants: editing.variants.filter((_: any, i: number) => i !== idx) })}>删</button>
                      </div>
                      <div style="display:grid;grid-template-columns:repeat(4,1fr) auto auto;gap:6px;align-items:center;font-size:11px">
                        <input class="admin-input" type="number" placeholder="长(毫米)" value={v.length_mm || ''} onInput={(e) => updateV({ length_mm: (e.target as HTMLInputElement).value })} />
                        <input class="admin-input" type="number" placeholder="宽(毫米)" value={v.width_mm || ''} onInput={(e) => updateV({ width_mm: (e.target as HTMLInputElement).value })} />
                        <input class="admin-input" type="number" placeholder="高(毫米)" value={v.height_mm || ''} onInput={(e) => updateV({ height_mm: (e.target as HTMLInputElement).value })} />
                        <input class="admin-input" type="number" placeholder="厚(毫米)" value={v.thickness_mm || ''} onInput={(e) => updateV({ thickness_mm: (e.target as HTMLInputElement).value })} />
                        <label style="display:flex;align-items:center;gap:4px;white-space:nowrap">
                          <input
                            type="radio"
                            name="default-variant"
                            checked={Boolean(v.is_default)}
                            onChange={() => setEditing({ ...editing, variants: editing.variants.map((item: any, i: number) => ({ ...item, is_default: i === idx })) })}
                          />
                          默认
                        </label>
                        <label style="display:flex;align-items:center;gap:4px;white-space:nowrap">
                          <input type="checkbox" checked={Boolean(v.needs_review)} onChange={(e) => updateV({ needs_review: (e.target as HTMLInputElement).checked })} />
                          待复核
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            <div class="admin-drawer-foot">
              <button type="button" class="admin-btn-ghost" onClick={() => setEditing(null)}>取消</button>
              <button type="button" class="admin-btn-primary" disabled={saving} onClick={saveEditing}>{saving ? '保存中...' : '保存产品'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
