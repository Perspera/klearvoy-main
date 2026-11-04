'use client';

import { useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { apiClient } from '@/lib/api';
import { productImages, invalidateCatalogCache } from '@/lib/catalog';
import { translationEntry } from '@/lib/translations';
import { DEFAULT_PRODUCT_SORT, PRODUCT_SORT_OPTIONS, resolveProductSort } from '@/lib/products-query';
import { useAdminFetch } from '@/lib/useAdminFetch';
import { useFlashMessage } from '@/lib/useFlashMessage';
import { AdminNarrow, AdminRecordCard, AdminWide, adminCardActionClass } from '@/components/admin/AdminRecordList';
import { ChevronEnd, ChevronStart, Copy, MagnifyingGlass, Pencil, Photo, Trash, XMark } from '@/components/icons';

const PAGE_SIZE = 10;
const PRODUCT_TABLE_HEADERS = ['图片', '编码', '名称', '系列', '类目', '风格系列', '材质', '状态', ''] as const;

/** 排序项的中文名——与 i18n 里 `products.sort_*` 的 zh 值同字（后台整体尚未接入 i18n）。 */
const SORT_LABELS: Record<string, string> = { newest: '最新', code: '编码（A–Z）' };

export default function AdminProducts() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [searchTerm, setSearchTerm] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [page, setPage] = useState(0);
  const { message: successMsg, show: showMsg } = useFlashMessage();
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<number | null>(null);
  const [showDeleted, setShowDeleted] = useState(false);
  const [showPurgeConfirm, setShowPurgeConfirm] = useState<number | null>(null);
  const [materials, setMaterials] = useState<{ code: string; name: string }[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [batchDeleting, setBatchDeleting] = useState(false);
  const [showBatchConfirm, setShowBatchConfirm] = useState(false);
  const [imagePreview, setImagePreview] = useState<{ urls: string[]; index: number } | null>(null);
  // 排序：状态存的是白名单**键**（`newest` / `code`），字段名由 lib/products-query 解析。
  // 那份枚举是「只能按最新/编码排、名称在翻译表里排不了」这条口径的唯一登记处，
  // 并由 products-query.test.ts 钉住「每个选项的 sortBy 都落在后端 SORTABLE_FIELDS 内」。
  // 默认 newest = createdAt desc，与后端 @RequestParam 的默认值一致。
  const [sortValue, setSortValue] = useState<string>(DEFAULT_PRODUCT_SORT);
  const { sortBy, sortDir } = resolveProductSort(sortValue);

  /**
   * 取数走 lib/useAdminFetch（OP-12）。
   *
   * 旧写法把 page/search/category/sort 当**参数**传给 `fetchProducts`，于是 5 个触发器
   * 各自拼一遍同样的 5 个实参；现在它们只改状态，由 deps 驱动取数——少一处"改了筛选忘了
   * 传参"的可能，也顺带拿到过期响应丢弃（旧写法连点翻页会被慢响应覆盖）。
   */
  const loadFailure = showDeleted ? '获取回收站失败' : '获取产品列表失败';
  const { data, loading, error, setError, reload } = useAdminFetch(
    async () => {
      const response = showDeleted
        ? await apiClient.getDeletedProducts(page, PAGE_SIZE)
        : await apiClient.getAdminProducts(
          page, PAGE_SIZE, searchTerm || undefined, selectedCategory, sortBy, sortDir,
        );
      if (!response.success || !response.data) throw new Error(response.message || loadFailure);
      const pageData = response.data;
      return {
        // 取数失败时 hook 会留下上一次的 data。用 mode 对上当前视图，
        // 避免回收站失败时把在售行画成「恢复 / 彻底清除」，或反过来。
        mode: showDeleted,
        products: pageData.content ?? [],
        totalPages: pageData.totalPages ?? 0,
        totalElements: pageData.totalElements ?? 0,
      };
    },
    [page, searchTerm, selectedCategory, sortBy, sortDir, showDeleted],
    loadFailure,
  );
  const aligned = data?.mode === showDeleted ? data : null;
  const products = aligned?.products ?? [];
  const totalPages = aligned?.totalPages ?? 0;
  const totalElements = aligned?.totalElements ?? 0;
  // 已选集合里不属于**当前页**的数量：跨页残留会让批量删除的范围超出用户眼前所见。
  // 下面的翻页 / 搜索 / 筛选 / 视图切换都会清空 selectedIds；这里仍如实统计，
  // 用于批量确认框把「选了多少、范围是否跨页」讲清楚。
  const offPageCount = Array.from(selectedIds).filter(id => !products.some(p => p.id === id)).length;

  // 材质下拉的选项：失败就静默留空（与旧行为一致，不因为下拉取不到而打断列表）。
  // setState 在 .then 回调里（不是 effect 同步体），因此无需 disable。
  useEffect(() => {
    apiClient.getMaterials()
      .then(res => { if (res.success && res.data) setMaterials(res.data as { code: string; name: string }[]); })
      .catch(() => {});
  }, []);

  // 从新建/编辑页重定向回来的一次性提示（?created=1 / ?updated=1）。
  // 统一走 useFlashMessage：它持有定时器并在卸载时清理，不再与另一套裸 setTimeout 并存。
  useEffect(() => {
    const flag = searchParams.get('created') === '1' ? '产品创建成功'
      : searchParams.get('updated') === '1' ? '产品更新成功' : '';
    if (flag) showMsg(flag);
  }, [searchParams, showMsg]);

  // 翻页 / 搜索 / 筛选会换掉整页内容：先清空跨页选中，避免批量删除动到用户已看不见的行。
  const handleSearch = (e: React.FormEvent) => { e.preventDefault(); setSearchTerm(searchInput); setSelectedIds(new Set()); setPage(0); };
  const handlePageChange = (next: number) => { setSelectedIds(new Set()); setPage(next); };

  const handleSelectAll = (checked: boolean) => setSelectedIds(checked ? new Set(products.map(p => p.id!)) : new Set());
  const handleSelectOne = (id: number, checked: boolean) => setSelectedIds(prev => {
    const n = new Set(prev);
    if (checked) n.add(id); else n.delete(id);
    return n;
  });

  const handleBatchDelete = async () => {
    setBatchDeleting(true); setShowBatchConfirm(false);
    try {
      const res = await apiClient.batchDeleteProducts(Array.from(selectedIds));
      // 后端返回 `{ deletedCount, missingIds }`（`ProductController.BatchDeleteResponse`）。
      // `deletedCount` 才是真正删掉的条数；旧写法拿 `selectedIds.size` 当删除数，遇到
      // 并发删除 / 重复提交（id 已不在库里）会报出偏大的数字。`missingIds` 不能静默：
      // 有缺失就明确说出"几个没找到"，否则用户以为整批都成功了。
      // `data` 缺省时（旧版本后端 / 响应被代理改写）退回选中数，避免把"没拿到结果"显示成 0。
      const deleted = res.data?.deletedCount ?? selectedIds.size;
      const missing = res.data?.missingIds?.length ?? 0;
      setSelectedIds(new Set()); setPage(0); reload();
      invalidateCatalogCache();
      showMsg(missing > 0 ? `${deleted} 个已删除，${missing} 个未找到` : `已将 ${deleted} 个产品移入回收站`);
    } catch { setError('批量删除失败'); } finally { setBatchDeleting(false); }
  };

  const openDeleted = () => { setShowDeleted(true); setPage(0); setSelectedIds(new Set()); setShowDeleteConfirm(null); setShowPurgeConfirm(null); };
  const closeDeleted = () => { setShowDeleted(false); setPage(0); setSelectedIds(new Set()); setShowPurgeConfirm(null); };

  // 删掉的是本页最后一条时退回上一页（否则会停在空页上）
  const retreatIfLastRow = () => setPage(products.length === 1 && page > 0 ? page - 1 : page);

  const handleDelete = async (id: number) => {
    try {
      await apiClient.deleteProduct(id);
      setShowDeleteConfirm(null);
      retreatIfLastRow();
      reload();
      invalidateCatalogCache();
      showMsg('产品已移入回收站');
    } catch { setError('删除产品失败'); }
  };
  const handleRestore = async (id: number) => {
    try {
      await apiClient.restoreProduct(id);
      retreatIfLastRow();
      reload();
      invalidateCatalogCache();
      showMsg('产品已恢复');
    } catch { setError('恢复产品失败'); }
  };
  const handlePurge = async (id: number) => {
    try {
      await apiClient.purgeProduct(id);
      setShowPurgeConfirm(null);
      retreatIfLastRow();
      reload();
      invalidateCatalogCache();
      showMsg('产品已彻底清除');
    } catch { setError('彻底清除失败'); }
  };
  const handleCopy = async (id: number) => {
    try {
      const res = await apiClient.copyProduct(id);
      // 200 + success:false 不能被当成成功：之前只在 `success && data` 时才提示，
      // 失败分支什么都不做，用户点了复制没有任何反馈。
      if (!res.success || !res.data) { setError(res.message || '复制失败'); return; }
      showMsg('产品复制成功');
      // 复制产生了一条新的公开产品，缓存必须立刻失效，否则首页要等 TTL 过期才看得到。
      invalidateCatalogCache();
      router.push(`/admin/products/${res.data.id}/edit`);
    } catch { setError('复制失败'); }
  };

  /** 导出走 blob 下载：`window.open` 带不上 Bearer 头，ADMIN 端点会 401 且没有任何提示。 */
  const handleExport = async () => {
    try {
      const { blob, filename } = await apiClient.downloadProductsCsv(searchTerm, selectedCategory);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : '导出失败');
    }
  };

  const pages = () => { const p: (number | string)[] = []; const s = Math.max(0, page - 2), e = Math.min(totalPages - 1, page + 2); if (s > 0) { p.push(0); if (s > 1) p.push('...'); } for (let i = s; i <= e; i++) p.push(i); if (e < totalPages - 1) { if (e < totalPages - 2) p.push('...'); p.push(totalPages - 1); } return p; };

  const s = { color: 'var(--admin-text)' }, sm = { color: 'var(--admin-text-muted)' }, ss = { color: 'var(--admin-text-secondary)' };

  const materialText = (p: (typeof products)[number]) => (
    p.materials && p.materials.length > 0
      ? p.materials.map(m => m.name || m.code).join('、')
      : (p.materialName || p.material || '-')
  );
  const statusStyle = (status?: string | null) => (
    status === 'ACTIVE' || status === '正常'
      ? { background: 'var(--admin-green-bg)', color: 'var(--admin-green)' }
      : { background: 'var(--admin-bg-hover)', color: 'var(--admin-text-muted)' }
  );
  const renderActions = (p: (typeof products)[number], variant: 'table' | 'card') => {
    if (showDeleted) {
      const cls = variant === 'card' ? adminCardActionClass : 'px-2 py-1 text-xs rounded-2xl cursor-pointer';
      return (
        <>
          <button type="button" onClick={() => handleRestore(p.id!)} className={cls} style={{ background: 'var(--admin-green-bg)', color: 'var(--admin-green)' }}>恢复</button>
          <button type="button" onClick={() => setShowPurgeConfirm(p.id!)} className={cls} style={{ background: 'rgba(239,68,68,0.1)', color: 'var(--danger)' }}>彻底清除</button>
        </>
      );
    }
    if (variant === 'card') {
      return (
        <>
          <button type="button" title="复制" onClick={() => handleCopy(p.id!)} className={adminCardActionClass} style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>复制</button>
          <Link href={`/admin/products/${p.id}/edit`} className={adminCardActionClass} style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text)' }}>编辑</Link>
          <button type="button" title="删除" onClick={() => setShowDeleteConfirm(p.id!)} className={adminCardActionClass} style={{ background: 'rgba(239,68,68,0.1)', color: 'var(--danger)' }}>删除</button>
        </>
      );
    }
    return (
      <>
        <button onClick={() => handleCopy(p.id!)} className="p-1.5 rounded-2xl transition-colors cursor-pointer hover:bg-[var(--admin-bg-hover)] hover:text-[var(--admin-text)] text-[var(--admin-text-muted)]" title="复制"><Copy size={16} /></button>
        <Link href={`/admin/products/${p.id}/edit`} className="p-1.5 rounded-2xl transition-colors hover:bg-[var(--admin-bg-hover)] hover:text-[var(--admin-text)] text-[var(--admin-text-muted)]" aria-label="编辑"><Pencil size={16} /></Link>
        <button type="button" onClick={() => setShowDeleteConfirm(p.id!)} title="删除" className="p-1.5 rounded-2xl transition-colors cursor-pointer hover:bg-[rgba(239,68,68,0.08)] hover:text-[var(--danger)] text-[var(--admin-text-muted)]"><Trash size={16} /></button>
      </>
    );
  };

  // 切换视图后、新数据到达前，loading 要等 effect 里的异步闭包才变成 true。
  // 这一帧如果仍画旧 data，回收站按钮会绑到在售行上。模式对不上就继续显示骨架，
  // 除非这次取数已经失败——失败要留在页面上，列表用空的 aligned。
  if (loading || (data?.mode !== showDeleted && !error)) return <div className="space-y-6"><div className="h-8 w-40 rounded-2xl animate-pulse" style={{ background: 'var(--admin-bg-card)' }} /><div className="admin-card p-6 space-y-3">{[1,2,3,4,5].map(i => <div key={i} className="h-10 rounded-2xl animate-pulse" style={{ background: 'var(--admin-bg-hover)' }} />)}</div></div>;

  return (
    <div className="space-y-6">
      {successMsg && <div className="p-3 rounded-2xl text-sm" style={{ background: 'var(--admin-green-bg)', color: 'var(--admin-green)' }}>{successMsg}</div>}
      {error && <div className="p-3 rounded-2xl text-sm flex items-center gap-2" style={{ background: 'rgba(239,68,68,0.08)', color: 'var(--danger)' }}>{error} <button onClick={() => setError('')} className="ms-auto text-xs underline cursor-pointer">关闭</button></div>}

      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div><h1 className="text-h3 font-bold" style={s}>{showDeleted ? '回收站' : '产品管理'}</h1><p className="text-body-sm mt-1" style={ss}>{showDeleted ? '已删除的产品可以恢复；彻底清除后无法恢复。' : (totalElements > 0 ? `共 ${totalElements} 条` : '')}</p></div>
        <div className="flex flex-wrap items-center gap-2">
          {showDeleted ? (
            <button type="button" onClick={closeDeleted} className="px-4 py-2.5 text-sm font-medium rounded-2xl transition-colors cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>返回列表</button>
          ) : (
            <>
              <button type="button" onClick={openDeleted} className="px-4 py-2.5 text-sm font-medium rounded-2xl transition-colors cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>回收站</button>
              <button onClick={handleExport} className="px-4 py-2.5 text-sm font-medium rounded-2xl transition-colors cursor-pointer" style={{ background: 'var(--admin-green-bg)', color: 'var(--admin-green)' }}>导出CSV</button>
              <Link href="/admin/products/new" className="px-5 py-2.5 text-sm font-medium rounded-2xl text-white transition-all active:scale-[0.98] cursor-pointer" style={{ background: 'var(--ink)' }}>添加产品</Link>
            </>
          )}
        </div>
      </div>

      {/* Search + Filter */}
      {!showDeleted && <form onSubmit={handleSearch} className="admin-card p-4 flex flex-col md:flex-row gap-3">
        <div className="flex-1 relative">
          <MagnifyingGlass size={16} className="absolute start-3.5 top-1/2 -translate-y-1/2" style={sm} />
          <input type="text" value={searchInput} onChange={e => setSearchInput(e.target.value)} placeholder="搜索产品名称、编码..." className="w-full ps-10 pe-4 py-2.5 rounded-2xl text-sm" style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }} />
        </div>
        <select value={selectedCategory} onChange={e => { setSelectedCategory(e.target.value); setSelectedIds(new Set()); setPage(0); }} className="px-4 py-2.5 rounded-2xl text-sm cursor-pointer" style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }}>
          {/* 这个下拉的选项来自 `materials`（见上方取数），筛的也是材质 code——文案必须跟着说材质。
              「全部分类」会让人以为按产品类目筛（类目是列表里另一列），选完发现结果对不上。 */}
          <option value="all">全部材质</option>
          {materials.map(m => <option key={m.code} value={m.code}>{m.name}</option>)}
        </select>
        {/* 排序入口。sortBy/sortDir 一直都在取数里，但 ee17650 那次「简化逻辑」重构把唯一的 UI
            入口删了（handleSort 留着没人调），列表于是永久钉死在 createdAt desc —— 用户侧看不出
            任何差别，因为列表压根没有排序按钮。选项直接来自 PRODUCT_SORT_OPTIONS（见文件头的
            import）：历史 UI 上那个「名称」键（nameCn）已经没有对应字段了（产品名在
            translations 里），恢复它只会被后端静默回退成 createdAt。 */}
        <select value={sortValue} onChange={e => { setSortValue(e.target.value); setSelectedIds(new Set()); setPage(0); }} aria-label="排序" className="px-4 py-2.5 rounded-2xl text-sm cursor-pointer" style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }}>
          {PRODUCT_SORT_OPTIONS.map(option => (
            <option key={option.value} value={option.value}>{SORT_LABELS[option.value] ?? option.value}</option>
          ))}
        </select>
        <button type="submit" className="px-5 py-2.5 text-sm font-medium rounded-2xl transition-colors cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>搜索</button>
        {(searchTerm || selectedCategory !== 'all') && <button type="button" onClick={() => { setSearchTerm(''); setSearchInput(''); setSelectedCategory('all'); setSelectedIds(new Set()); setPage(0); }} className="px-4 py-2.5 text-sm rounded-2xl transition-colors cursor-pointer" style={sm}>清除</button>}
      </form>}

      {/* Batch bar */}
      {!showDeleted && selectedIds.size > 0 && (
        <div className="flex items-center gap-3 admin-card p-3 rounded-2xl"><span className="text-sm" style={ss}>已选 {selectedIds.size} 项</span><button onClick={() => setShowBatchConfirm(true)} disabled={batchDeleting} className="px-4 py-1.5 text-sm rounded-2xl cursor-pointer" style={{ background: 'rgba(239,68,68,0.1)', color: 'var(--danger)' }}>{batchDeleting ? '删除中...' : '批量删除'}</button><button onClick={() => setSelectedIds(new Set())} className="px-3 py-1.5 text-sm rounded-2xl cursor-pointer" style={sm}>取消选择</button></div>
      )}

      {/* 桌面表格；<md 改成卡片，避免横向挤扁。 */}
      <div className="admin-card overflow-hidden">
        {products.length === 0 ? (
          <p className="text-center py-20 text-sm" style={sm}>{showDeleted ? '回收站是空的' : '暂无产品数据'}</p>
        ) : (
          <>
            <AdminWide>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead><tr style={{ borderBottom: '1px solid var(--admin-border)' }}>{!showDeleted && <th className="text-start py-3 px-4 w-10"><input type="checkbox" checked={products.length > 0 && selectedIds.size === products.length} onChange={e => handleSelectAll(e.target.checked)} className="cursor-pointer" /></th>}{PRODUCT_TABLE_HEADERS.map(h => <th key={h || 'actions'} className="text-start py-3 px-4 text-xs font-semibold uppercase tracking-wider" style={ss}>{h}</th>)}</tr></thead>
                  <tbody>
                    {products.map(p => {
                      // 缩略图与预览跟前台同一顺序，不读旧列 imagePath（新产品那里是空的）。
                      const urls = productImages(p);
                      const cover = urls[0];
                      const zhName = translationEntry(p.translations, 'zh')?.name || '';
                      return (
                      <tr key={p.id} className="transition-colors" style={{ borderBottom: '1px solid var(--admin-border)' }}>
                        {!showDeleted && <td className="py-3 px-4"><input type="checkbox" checked={selectedIds.has(p.id!)} onChange={e => handleSelectOne(p.id!, e.target.checked)} className="cursor-pointer" /></td>}
                        <td className="py-3 px-4">
                          {cover ? <img src={cover} alt={zhName} className="w-10 h-10 object-cover rounded-2xl cursor-pointer" onClick={e => { e.stopPropagation(); setImagePreview({ urls, index: 0 }); }} loading="lazy" /> : <div className="w-10 h-10 rounded-2xl flex items-center justify-center" style={{ background: 'var(--admin-bg-hover)' }}><Photo size={16} style={sm} /></div>}
                        </td>
                        <td className="py-3 px-4"><span className="text-sm font-mono" style={s}>{p.companyCode}</span></td>
                        <td className="py-3 px-4"><p className="text-sm font-medium truncate max-w-[160px]" style={s}>{zhName}</p><p className="text-xs truncate max-w-[160px]" style={sm}>{translationEntry(p.translations, 'en')?.name || ''}</p></td>
                        <td className="py-3 px-4 text-sm" style={ss}>{translationEntry(p.seriesTranslations, 'zh')?.name || '-'}</td>
                        {/* 类目 / 风格系列（T03 起在响应里；此前列表页看不到，运营得点进详情才知道）。
                            `category`/`style` 可空（导入时缺类不阻塞），故取不到时显示 '-'。 */}
                        <td className="py-3 px-4 text-sm" style={ss}>{p.category ? (translationEntry(p.category.translations, 'zh')?.name || p.category.code) : '-'}</td>
                        <td className="py-3 px-4 text-sm" style={ss}>{p.style ? (translationEntry(p.style.translations, 'zh')?.name || p.style.code) : '-'}</td>
                        {/* 材质改看多对多关系（复合材质能列全）；关系为空时才回退到遗留单列。 */}
                        <td className="py-3 px-4 text-sm" style={ss}>{materialText(p)}</td>
                        <td className="py-3 px-4"><span className="px-2 py-0.5 rounded-full text-xs font-medium" style={statusStyle(p.status)}>{p.status || '正常'}</span></td>
                        <td className="py-3 px-4"><div className="flex items-center gap-1">{renderActions(p, 'table')}</div></td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </AdminWide>
            <AdminNarrow>
              {!showDeleted && (
                <li className="flex items-center gap-3 px-4 py-3" style={{ borderBottom: '1px solid var(--admin-border)' }}>
                  <input type="checkbox" aria-label="全选本页" checked={products.length > 0 && selectedIds.size === products.length} onChange={e => handleSelectAll(e.target.checked)} className="cursor-pointer" />
                  <span className="text-sm" style={ss}>全选本页</span>
                </li>
              )}
              {products.map(p => {
                const urls = productImages(p);
                const cover = urls[0];
                const zhName = translationEntry(p.translations, 'zh')?.name || '';
                const enName = translationEntry(p.translations, 'en')?.name || '';
                return (
                  <AdminRecordCard
                    key={p.id}
                    leading={!showDeleted ? (
                      <input type="checkbox" aria-label={`选择 ${p.companyCode}`} checked={selectedIds.has(p.id!)} onChange={e => handleSelectOne(p.id!, e.target.checked)} className="mt-1 cursor-pointer" />
                    ) : undefined}
                    media={cover
                      ? <img src={cover} alt={zhName} className="h-12 w-12 shrink-0 rounded-2xl object-cover cursor-pointer" onClick={() => setImagePreview({ urls, index: 0 })} loading="lazy" />
                      : <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl" style={{ background: 'var(--admin-bg-hover)' }}><Photo size={16} style={sm} /></div>}
                    title={zhName || p.companyCode}
                    subtitle={enName ? `${p.companyCode} · ${enName}` : p.companyCode}
                    badge={<span className="whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium" style={statusStyle(p.status)}>{p.status || '正常'}</span>}
                    fields={[
                      { label: '系列', value: translationEntry(p.seriesTranslations, 'zh')?.name || '-' },
                      { label: '类目', value: p.category ? (translationEntry(p.category.translations, 'zh')?.name || p.category.code) : '-' },
                      { label: '风格系列', value: p.style ? (translationEntry(p.style.translations, 'zh')?.name || p.style.code) : '-' },
                      { label: '材质', value: materialText(p) },
                    ]}
                    actions={renderActions(p, 'card')}
                  />
                );
              })}
            </AdminNarrow>
          </>
        )}
        {totalPages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3" style={{ borderTop: '1px solid var(--admin-border)' }}>
            <span className="text-sm" style={sm}>第 {page + 1}/{totalPages} 页</span>
            <div className="flex flex-wrap items-center gap-1">
              <button onClick={() => handlePageChange(page - 1)} disabled={page === 0} className="px-3 py-1.5 text-sm rounded-2xl disabled:opacity-30 cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>上一页</button>
              {pages().map((p, i) => typeof p === 'string' ? <span key={`e${i}`} className="px-2 text-sm" style={sm}>...</span> : <button key={p} onClick={() => handlePageChange(p)} className="w-8 h-8 text-sm rounded-full cursor-pointer" style={p === page ? { background: 'var(--ink)', color: '#fff' } : { background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>{p + 1}</button>)}
              <button onClick={() => handlePageChange(page + 1)} disabled={page >= totalPages - 1} className="px-3 py-1.5 text-sm rounded-2xl disabled:opacity-30 cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>下一页</button>
            </div>
          </div>
        )}
      </div>

      {/* Batch delete modal：把「选了多少、范围是否跨页」说清楚，避免误删看不见的行 */}
      {showBatchConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(0,0,0,0.3)', backdropFilter: 'blur(2px)' }} onClick={() => setShowBatchConfirm(false)}>
          <div className="admin-card p-6 max-w-sm w-full mx-4" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-semibold mb-2" style={s}>确认批量删除</h3>
            <p className="text-sm mb-6" style={ss}>
              已选 {selectedIds.size} 个产品{offPageCount > 0 ? `，其中 ${offPageCount} 个不在当前页（跨页选择）` : '（均在当前页）'}。删除后进入回收站，可以恢复。
            </p>
            <div className="flex justify-end gap-3"><button type="button" onClick={() => setShowBatchConfirm(false)} className="px-4 py-2 text-sm rounded-2xl cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>取消</button><button type="button" onClick={handleBatchDelete} disabled={batchDeleting} className="px-4 py-2 text-sm rounded-2xl cursor-pointer disabled:opacity-50" style={{ background: 'var(--danger)', color: '#fff' }}>{batchDeleting ? '删除中...' : '确认删除'}</button></div>
          </div>
        </div>
      )}

      {/* Delete modal */}
      {showDeleteConfirm !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(0,0,0,0.3)', backdropFilter: 'blur(2px)' }} onClick={() => setShowDeleteConfirm(null)}>
          <div className="admin-card p-6 max-w-sm w-full mx-4" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-semibold mb-2" style={s}>确认删除</h3>
            <p className="text-sm mb-6" style={ss}>确定要删除这个产品吗？删除后进入回收站，可以恢复。</p>
            <div className="flex justify-end gap-3"><button onClick={() => setShowDeleteConfirm(null)} className="px-4 py-2 text-sm rounded-2xl cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>取消</button><button onClick={() => handleDelete(showDeleteConfirm)} className="px-4 py-2 text-sm rounded-2xl cursor-pointer" style={{ background: 'var(--danger)', color: '#fff' }}>确认删除</button></div>
          </div>
        </div>
      )}

      {showPurgeConfirm !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(0,0,0,0.3)', backdropFilter: 'blur(2px)' }} onClick={() => setShowPurgeConfirm(null)}>
          <div className="admin-card p-6 max-w-sm w-full mx-4" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-semibold mb-2" style={s}>彻底清除</h3>
            <p className="text-sm mb-6" style={ss}>彻底清除后无法恢复。产品、译文、规格和图片都会被永久删除。</p>
            <div className="flex justify-end gap-3"><button type="button" onClick={() => setShowPurgeConfirm(null)} className="px-4 py-2 text-sm rounded-2xl cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>取消</button><button type="button" onClick={() => handlePurge(showPurgeConfirm)} className="px-4 py-2 text-sm rounded-2xl cursor-pointer" style={{ background: 'var(--danger)', color: '#fff' }}>确认清除</button></div>
          </div>
        </div>
      )}

      {/* Image preview modal */}
      {imagePreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80" onClick={() => setImagePreview(null)}>
          <button onClick={() => setImagePreview(null)} className="absolute top-6 end-6 p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors cursor-pointer"><XMark size={24} className="text-white" /></button>
          {imagePreview.urls.length > 1 && <button onClick={() => setImagePreview(prev => prev ? { ...prev, index: prev.index === 0 ? prev.urls.length - 1 : prev.index - 1 } : null)} className="absolute start-6 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors cursor-pointer"><ChevronStart size={24} className="text-white" /></button>}
          <img src={imagePreview.urls[imagePreview.index]} alt="" className="max-w-[90vw] max-h-[85vh] object-contain rounded-2xl" onClick={e => e.stopPropagation()} />
          {imagePreview.urls.length > 1 && <button onClick={() => setImagePreview(prev => prev ? { ...prev, index: (prev.index + 1) % prev.urls.length } : null)} className="absolute end-6 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors cursor-pointer"><ChevronEnd size={24} className="text-white" /></button>}
          {imagePreview.urls.length > 1 && <div className="absolute bottom-6 text-white text-sm bg-black/50 px-3 py-1.5 rounded-full">{imagePreview.index + 1} / {imagePreview.urls.length}</div>}
        </div>
      )}
    </div>
  );
}
