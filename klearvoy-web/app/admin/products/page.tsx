'use client';

import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { apiClient, type ProductResponse } from '@/lib/api';
import { productImages, invalidateCatalogCache } from '@/lib/catalog';
import { translationEntry } from '@/lib/translations';
import { DEFAULT_PRODUCT_SORT, PRODUCT_SORT_OPTIONS, resolveProductSort } from '@/lib/products-query';
import { useAdminFetch } from '@/lib/useAdminFetch';
import { useFocusTrap } from '@/lib/useFocusTrap';
import { useFlashMessage } from '@/lib/useFlashMessage';
import { useAdminNarrow } from '@/lib/useAdminNarrow';
import { AdminPageHead } from '@/components/admin/AdminPageHead';
import AdminDialog from '@/components/admin/AdminDialog';
import { AdminBanner, AdminStatusChips } from '@/components/admin/AdminListChrome';
import { ProductCreatePanel } from '@/app/admin/products/new/page';
import { ProductEditPanel } from '@/app/admin/products/[id]/edit/page';
import type { ProductFormHandle } from '@/components/admin/ProductForm';
import { adminDangerText, adminErrorStyle } from '@/lib/admin-theme';
import { isProductSearchTooLong, PRODUCT_SEARCH_MAX_LENGTH } from '@/lib/product-search-limit';
import { ChevronEnd, ChevronStart, Copy, Download, MagnifyingGlass, Photo, Sliders, Trash, XMark } from '@/components/icons';

const PAGE_SIZE_OPTIONS = [10, 20, 40] as const;
/** 状态计数与列表共用同一组其他筛选，size=1 只取 totalElements。 */
const PRESS_MS = 450;

const STATUS_PUBLISHED = '正常';
const STATUS_TESTING = '测试中';
const STATUS_RETIRED = '停产';
const STATUS_FILTERS = [STATUS_PUBLISHED, STATUS_TESTING, STATUS_RETIRED] as const;

/** 排序项的中文名——与 i18n 里 `products.sort_*` 的 zh 值同字（后台整体尚未接入 i18n）。 */
const SORT_LABELS: Record<string, string> = { newest: '排序：最新', code: '排序：编码 A–Z' };

type Tone = 'on' | 'draft' | 'off';

/** 空状态和历史 `ACTIVE` 都按发布态「正常」看，和旧列表的展示口径一致。 */
function canonicalStatus(status?: string | null): string {
  if (!status || status === 'ACTIVE' || status === STATUS_PUBLISHED) return STATUS_PUBLISHED;
  return status;
}

function statusTone(status?: string | null): { label: string; tone: Tone } {
  const key = canonicalStatus(status);
  if (key === STATUS_TESTING) return { label: STATUS_TESTING, tone: 'draft' };
  if (key === STATUS_RETIRED) return { label: STATUS_RETIRED, tone: 'off' };
  if (key === STATUS_PUBLISHED) return { label: status && status !== 'ACTIVE' ? status : STATUS_PUBLISHED, tone: 'on' };
  return { label: key, tone: 'off' };
}

function productPillClass(tone: Tone): string {
  if (tone === 'draft') return 'admin-pill is-draft';
  if (tone === 'off') return 'admin-pill is-danger';
  return 'admin-pill';
}

function formatDay(value?: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('zh-CN');
}

function isControlTarget(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest('a,button,input,label,select,textarea');
}

export default function AdminProducts() {
  const searchParams = useSearchParams();
  const narrow = useAdminNarrow();
  const searchRef = useRef<HTMLInputElement>(null);
  const searchTimer = useRef<number | null>(null);
  const pressRef = useRef<{ timer: number } | null>(null);
  const skipClickRef = useRef(false);
  const batchDialogRef = useRef<HTMLDivElement>(null);
  const deleteDialogRef = useRef<HTMLDivElement>(null);
  const purgeDialogRef = useRef<HTMLDivElement>(null);
  const previewDialogRef = useRef<HTMLDivElement>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [seriesId, setSeriesId] = useState(0);
  const [categoryId, setCategoryId] = useState(0);
  const [metric, setMetric] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<Set<string>>(new Set());
  const [filterOpen, setFilterOpen] = useState(false);
  const [view, setView] = useState<'table' | 'cards'>('table');
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState<number>(10);
  const { message: successMsg, show: showMsg } = useFlashMessage();
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<number | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [showDeleted, setShowDeleted] = useState(false);
  const [showPurgeConfirm, setShowPurgeConfirm] = useState<number | null>(null);
  const [purgeError, setPurgeError] = useState('');
  const [materials, setMaterials] = useState<{ code: string; name: string }[]>([]);
  const [seriesOptions, setSeriesOptions] = useState<{ id: number; label: string }[]>([]);
  const [categoryOptions, setCategoryOptions] = useState<{ id: number; label: string }[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [multiMode, setMultiMode] = useState(false);
  const [batchDeleting, setBatchDeleting] = useState(false);
  const [batchStatus, setBatchStatus] = useState<string | null>(null);
  const [showBatchConfirm, setShowBatchConfirm] = useState(false);
  const editParam = searchParams.get('edit');
  const [editor, setEditor] = useState<null | { mode: 'create' } | { mode: 'edit'; id: number }>(
    editParam && /^\d+$/.test(editParam) ? { mode: 'edit', id: Number(editParam) } : null,
  );
  const formRef = useRef<ProductFormHandle>(null);
  const [imagePreview, setImagePreview] = useState<{ urls: string[]; index: number; alt: string } | null>(null);
  // 排序：状态存的是白名单键（newest / code），字段名由 lib/products-query 解析。
  const [sortValue, setSortValue] = useState<string>(DEFAULT_PRODUCT_SORT);

  // 确认框继续用 admin-paper，不换成 AdminDialog。补焦点陷阱、Escape 取消和背景滚动锁。
  useFocusTrap(batchDialogRef, showBatchConfirm);
  useFocusTrap(deleteDialogRef, showDeleteConfirm !== null);
  useFocusTrap(purgeDialogRef, showPurgeConfirm !== null);
  useFocusTrap(previewDialogRef, imagePreview !== null);
  const confirmOrPreviewOpen = showBatchConfirm || showDeleteConfirm !== null || showPurgeConfirm !== null || imagePreview !== null;
  useEffect(() => {
    if (!confirmOrPreviewOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setShowBatchConfirm(false);
      setShowDeleteConfirm(null);
      setDeleteError('');
      setShowPurgeConfirm(null);
      setPurgeError('');
      setImagePreview(null);
    };
    document.addEventListener('keydown', onKeyDown);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previous;
    };
  }, [confirmOrPreviewOpen]);
  const { sortBy, sortDir } = resolveProductSort(sortValue);

  // KV-19：状态筛选走服务端。指标按钮与高级筛选最终都归一到同一个 status 值。
  const activeStatus = showDeleted ? '' : metric !== 'all' ? metric : filterStatus.size > 0 ? Array.from(filterStatus)[0]! : '';

  const loadFailure = showDeleted ? '获取回收站失败' : '获取产品列表失败';
  const { data, loading, error, setError, reload } = useAdminFetch(
    async () => {
      const response = showDeleted
        ? await apiClient.getDeletedProducts(page, pageSize)
        : await apiClient.getAdminProducts(
          page, pageSize, searchTerm || undefined, selectedCategory, sortBy, sortDir,
          seriesId || undefined, categoryId || undefined, activeStatus || undefined,
        );
      if (!response.success || !response.data) throw new Error(response.message || loadFailure);
      const pageData = response.data;
      return {
        mode: showDeleted,
        products: pageData.content ?? [],
        totalPages: pageData.totalPages ?? 0,
        totalElements: pageData.totalElements ?? 0,
      };
    },
    [page, pageSize, searchTerm, selectedCategory, sortBy, sortDir, showDeleted, seriesId, categoryId, activeStatus],
    loadFailure,
  );

  // KV-19：各状态的全局条数。size=1 只取 totalElements；与列表共用同一组其他筛选条件。
  const { data: statusCounts, reload: reloadStatusCounts } = useAdminFetch(
    async () => {
      if (showDeleted) return null;
      const [all, published, testing, retired] = await Promise.all([
        apiClient.getAdminProducts(0, 1, searchTerm || undefined, selectedCategory, sortBy, sortDir, seriesId || undefined, categoryId || undefined),
        apiClient.getAdminProducts(0, 1, searchTerm || undefined, selectedCategory, sortBy, sortDir, seriesId || undefined, categoryId || undefined, STATUS_PUBLISHED),
        apiClient.getAdminProducts(0, 1, searchTerm || undefined, selectedCategory, sortBy, sortDir, seriesId || undefined, categoryId || undefined, STATUS_TESTING),
        apiClient.getAdminProducts(0, 1, searchTerm || undefined, selectedCategory, sortBy, sortDir, seriesId || undefined, categoryId || undefined, STATUS_RETIRED),
      ]);
      const total = (r: { success: boolean; data?: { totalElements?: number }; message?: string }) => {
        if (!r.success || !r.data) throw new Error(r.message || '获取产品统计失败');
        return r.data.totalElements ?? 0;
      };
      return { all: total(all), [STATUS_PUBLISHED]: total(published), [STATUS_TESTING]: total(testing), [STATUS_RETIRED]: total(retired) };
    },
    [showDeleted, searchTerm, selectedCategory, sortBy, sortDir, seriesId, categoryId],
    '获取产品统计失败',
  );

  const aligned = data?.mode === showDeleted ? data : null;
  const products = aligned?.products ?? [];
  const totalPages = aligned?.totalPages ?? 0;
  const totalElements = aligned?.totalElements ?? 0;

  const statusActive = !showDeleted && activeStatus !== '';
  const displayProducts = products;
  const pagerTotal = totalElements;
  const pagerPages = totalPages;
  const pageIndex = page;

  const offPageCount = Array.from(selectedIds).filter(id => !displayProducts.some(p => p.id === id)).length;
  const showTable = !narrow && view === 'table';
  const counts = statusCounts ?? null;
  // 样卡芯片是目录分桶，页题计数才是当前结果。状态按钮不能把「全部」缩成这一档的条数。
  // 计数还没回来、又没按状态筛时，列表总数和「全部」是同一次查询，可以先顶上。
  const catalogTotal = counts ? counts.all : (activeStatus === '' ? totalElements : null);

  useEffect(() => {
    apiClient.getMaterials()
      .then(res => { if (res.success && res.data) setMaterials(res.data as { code: string; name: string }[]); })
      .catch(() => {});
    apiClient.getSeriesAdmin?.()
      .then(res => {
        if (!res?.success || !res.data) return;
        setSeriesOptions(res.data.map(item => ({
          id: item.id,
          label: translationEntry(item.translations, 'zh')?.name || item.slug,
        })));
      })
      .catch(() => {});
    apiClient.getProductCategoriesAdmin?.()
      .then(res => {
        if (!res?.success || !res.data) return;
        setCategoryOptions(res.data.map(item => ({
          id: item.id,
          label: translationEntry(item.translations, 'zh')?.name || item.code,
        })));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const flag = searchParams.get('created') === '1' ? '产品创建成功'
      : searchParams.get('updated') === '1' ? '产品已保存' : '';
    if (flag) showMsg(flag);
  }, [searchParams, showMsg]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (pressRef.current) window.clearTimeout(pressRef.current.timer);
      if (searchTimer.current) window.clearTimeout(searchTimer.current);
    };
  }, []);

  const clearSelection = () => {
    setSelectedIds(new Set());
    setMultiMode(false);
  };

  const resetPaging = () => {
    clearSelection();
    setPage(0);
  };

  const refresh = () => { reload(); reloadStatusCounts(); };

  const applySearch = (value: string) => {
    if (searchTimer.current) window.clearTimeout(searchTimer.current);
    // 按原文长度拦。先 trim 会把两端空格垫出的超长关键字当成短词放行，原样送去又会 400。不截断。
    if (isProductSearchTooLong(value)) return;
    setSearchTerm(value);
    resetPaging();
  };

  const onSearchInput = (value: string) => {
    setSearchInput(value);
    if (searchTimer.current) window.clearTimeout(searchTimer.current);
    searchTimer.current = window.setTimeout(() => applySearch(value), 300);
  };

  const goToPage = (next: number) => {
    clearSelection();
    setPage(next);
  };

  const toggleSelect = (id: number) => {
    const willEmpty = selectedIds.has(id) && selectedIds.size === 1;
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setMultiMode(!willEmpty);
  };

  const selectVisible = () => {
    const ids = displayProducts.map(p => p.id).filter((id): id is number => id != null);
    setSelectedIds(new Set(ids));
    setMultiMode(ids.length > 0);
  };

  const startPress = (id: number, target: EventTarget | null) => {
    if (showDeleted || isControlTarget(target)) return;
    if (pressRef.current) window.clearTimeout(pressRef.current.timer);
    const timer = window.setTimeout(() => {
      pressRef.current = null;
      skipClickRef.current = true;
      setMultiMode(true);
      setSelectedIds(prev => {
        const next = new Set(prev);
        next.add(id);
        return next;
      });
    }, PRESS_MS);
    pressRef.current = { timer };
  };

  const endPress = () => {
    if (!pressRef.current) return;
    window.clearTimeout(pressRef.current.timer);
    pressRef.current = null;
  };

  const openProduct = (id: number) => {
    setEditor({ mode: 'edit', id });
  };

  const visibleIds = displayProducts.map(p => p.id).filter((id): id is number => id != null);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every(id => selectedIds.has(id));
  const someVisibleSelected = visibleIds.some(id => selectedIds.has(id));

  const toggleVisible = () => {
    const next = new Set(selectedIds);
    if (allVisibleSelected) visibleIds.forEach(id => next.delete(id));
    else visibleIds.forEach(id => next.add(id));
    setSelectedIds(next);
    setMultiMode(next.size > 0);
  };

  const handleBulkStatus = async (status: '正常' | '停产') => {
    setBatchStatus(status);
    setError('');
    try {
      const ids = Array.from(selectedIds);
      let failed = 0;
      for (const id of ids) {
        const current = displayProducts.find(item => item.id === id);
        let version = current?.version;
        if (version == null) {
          const loaded = await apiClient.getAdminProductById(id);
          version = loaded.data?.version;
        }
        if (version == null) {
          failed += 1;
          continue;
        }
        const res = await apiClient.updateProduct(id, { status, version });
        if (!res.success) failed += 1;
      }
      clearSelection();
      refresh();
      invalidateCatalogCache();
      showMsg(failed > 0 ? `${ids.length - failed} 个已设为${status}，${failed} 个失败` : `已将 ${ids.length} 个产品设为${status}`);
    } catch {
      setError('批量更新状态失败');
    } finally {
      setBatchStatus(null);
    }
  };

  const onRowClick = (event: React.MouseEvent, id: number) => {
    if (isControlTarget(event.target)) return;
    if (skipClickRef.current) {
      skipClickRef.current = false;
      return;
    }
    if (showDeleted) return;
    if (multiMode || event.metaKey || event.ctrlKey || event.shiftKey) {
      toggleSelect(id);
      return;
    }
    openProduct(id);
  };

  const onListKeyDown = (event: React.KeyboardEvent) => {
    if (isControlTarget(event.target)) return;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
      event.preventDefault();
      if (!showDeleted) selectVisible();
    }
  };

  const handleBatchDelete = async () => {
    setBatchDeleting(true);
    setShowBatchConfirm(false);
    try {
      const res = await apiClient.batchDeleteProducts(Array.from(selectedIds));
      // `deletedCount` 才是真正删掉的条数。缺省时退回选中数，避免把「没拿到结果」显示成 0。
      const deleted = res.data?.deletedCount ?? selectedIds.size;
      const missing = res.data?.missingIds?.length ?? 0;
      clearSelection();
      setPage(0);
      refresh();
      invalidateCatalogCache();
      showMsg(missing > 0 ? `${deleted} 个已删除，${missing} 个未找到` : `已将 ${deleted} 个产品移入回收站`);
    } catch { setError('批量删除失败'); } finally { setBatchDeleting(false); }
  };

  const closeDeleteConfirm = () => {
    setShowDeleteConfirm(null);
    setDeleteError('');
  };
  const closePurgeConfirm = () => {
    setShowPurgeConfirm(null);
    setPurgeError('');
  };

  const openDeleted = () => {
    setShowDeleted(true);
    setPage(0);
    clearSelection();
    closeDeleteConfirm();
    closePurgeConfirm();
  };
  const closeDeleted = () => {
    setShowDeleted(false);
    setPage(0);
    clearSelection();
    closePurgeConfirm();
  };

  // 状态筛选走服务端；退页用当前 pageIndex，否则删掉本页最后一行会停在空页。
  const retreatIfLastRow = () => {
    if (displayProducts.length !== 1 || pageIndex <= 0) return;
    setPage(pageIndex - 1);
  };

  const handleDelete = async (id: number) => {
    setDeleteError('');
    try {
      await apiClient.deleteProduct(id);
      closeDeleteConfirm();
      retreatIfLastRow();
      refresh();
      invalidateCatalogCache();
      showMsg('产品已移入回收站');
    } catch {
      // 框不关。页面横幅在整屏遮罩后面，焦点出不去，失败只能写在框里，才能再试一次。
      setDeleteError('删除产品失败');
    }
  };
  const handleRestore = async (id: number) => {
    try {
      await apiClient.restoreProduct(id);
      retreatIfLastRow();
      refresh();
      invalidateCatalogCache();
      showMsg('产品已恢复');
    } catch { setError('恢复产品失败'); }
  };
  const handlePurge = async (id: number) => {
    setPurgeError('');
    try {
      await apiClient.purgeProduct(id);
      closePurgeConfirm();
      retreatIfLastRow();
      refresh();
      invalidateCatalogCache();
      showMsg('产品已彻底清除');
    } catch {
      setPurgeError('彻底清除失败');
    }
  };
  const handleCopy = async (id: number) => {
    try {
      const res = await apiClient.copyProduct(id);
      if (!res.success || !res.data) { setError(res.message || '复制失败'); return; }
      showMsg('产品复制成功');
      invalidateCatalogCache();
      if (res.data.id != null) setEditor({ mode: 'edit', id: res.data.id });
    } catch { setError('复制失败'); }
  };

  /** 导出走 blob 下载：`window.open` 带不上 Bearer 头，ADMIN 端点会 401 且没有任何提示。 */
  const handleExport = async () => {
    try {
      // KV-26：把当前页面的系列 / 类目筛选一并带上；后端按 AND 组合，
      // 否则「筛选后导出」拿到的集合与页面看到的不一致。
      const { blob, filename } = await apiClient.downloadProductsCsv(
        searchTerm, selectedCategory, seriesId || undefined, categoryId || undefined,
      );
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

  const filterCount = filterStatus.size
    + (selectedCategory !== 'all' ? 1 : 0)
    + (seriesId ? 1 : 0)
    + (categoryId ? 1 : 0)
    + (metric !== 'all' ? 1 : 0);

  const clearFilters = () => {
    setMetric('all');
    setFilterStatus(new Set());
    setSelectedCategory('all');
    setSeriesId(0);
    setCategoryId(0);
    resetPaging();
  };

  const materialText = (product: ProductResponse) => (
    product.materials && product.materials.length > 0
      ? product.materials.map(item => item.name || item.code).join('、')
      : (product.materialName || product.material || '')
  );

  const describe = (product: ProductResponse) => {
    const urls = productImages(product);
    const zhName = translationEntry(product.translations, 'zh')?.name || '';
    const enName = translationEntry(product.translations, 'en')?.name || '';
    const series = translationEntry(product.seriesTranslations, 'zh')?.name || '-';
    const category = product.category
      ? (translationEntry(product.category.translations, 'zh')?.name || product.category.code || '-')
      : '-';
    const style = product.style
      ? (translationEntry(product.style.translations, 'zh')?.name || product.style.code || '')
      : '';
    const material = materialText(product);
    const extra = [series !== '-' ? series : '', style, material].filter(Boolean).join(' · ');
    return { urls, cover: urls[0], zhName, enName, series, category, extra, status: statusTone(product.status), updated: formatDay(product.updatedAt || product.createdAt) };
  };

  const renderActions = (product: ProductResponse) => {
    if (showDeleted) {
      return (
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => handleRestore(product.id!)} className="admin-btn-ghost cursor-pointer text-xs">恢复</button>
          <button type="button" onClick={() => { setPurgeError(''); setShowPurgeConfirm(product.id!); }} className="admin-btn-ghost cursor-pointer text-xs" style={{ color: 'var(--danger)' }}>彻底清除</button>
        </div>
      );
    }
    return (
      <div className="admin-row-actions">
        <button type="button" onClick={() => openProduct(product.id!)} className="admin-row-btn cursor-pointer" aria-label="编辑">编辑</button>
        <span className="admin-row-more">
          <button type="button" className="admin-icon-btn cursor-pointer" aria-label="更多" title="更多">⋯</button>
          <button type="button" title="复制" onClick={() => handleCopy(product.id!)} className="admin-icon-btn cursor-pointer" aria-label="复制"><Copy size={16} /></button>
          <button type="button" title="删除" onClick={() => { setDeleteError(''); setShowDeleteConfirm(product.id!); }} className="admin-icon-btn is-danger cursor-pointer" aria-label="删除"><Trash size={16} /></button>
        </span>
      </div>
    );
  };

  const rowProps = (id: number, selected: boolean) => ({
    onClick: (event: React.MouseEvent) => onRowClick(event, id),
    onPointerDown: (event: React.PointerEvent) => { if (event.button === 0) startPress(id, event.target); },
    onPointerUp: endPress,
    onPointerLeave: endPress,
    onPointerCancel: endPress,
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        onRowClick(event as unknown as React.MouseEvent, id);
      }
    },
    'data-selected': selected ? 'true' : 'false',
  });

  const chips: { key: string; label: string; clear: () => void }[] = [];
  if (metric !== 'all') chips.push({
    key: 'status',
    label: `状态：${metric}`,
    clear: () => { setMetric('all'); setFilterStatus(new Set()); setPage(0); },
  });
  if (selectedCategory !== 'all') {
    const name = materials.find(item => item.code === selectedCategory)?.name || selectedCategory;
    chips.push({ key: 'material', label: `材质：${name}`, clear: () => { setSelectedCategory('all'); resetPaging(); } });
  }
  if (seriesId) {
    const name = seriesOptions.find(item => item.id === seriesId)?.label || String(seriesId);
    chips.push({ key: 'series', label: `系列：${name}`, clear: () => { setSeriesId(0); resetPaging(); } });
  }
  if (categoryId) {
    const name = categoryOptions.find(item => item.id === categoryId)?.label || String(categoryId);
    chips.push({ key: 'category', label: `类目：${name}`, clear: () => { setCategoryId(0); resetPaging(); } });
  }

  const metricButtons: { key: string; label: string; value: string }[] = [
    { key: 'all', label: '全部', value: catalogTotal == null ? '—' : String(catalogTotal) },
    { key: STATUS_PUBLISHED, label: '正常', value: counts ? String(counts[STATUS_PUBLISHED]) : '—' },
    { key: STATUS_TESTING, label: '测试中', value: counts ? String(counts[STATUS_TESTING]) : '—' },
    { key: STATUS_RETIRED, label: '停产', value: counts ? String(counts[STATUS_RETIRED]) : '—' },
  ];

  if (loading || (data?.mode !== showDeleted && !error)) {
    return (
      <div>
        <div className="mb-3 h-8 w-40 animate-pulse rounded-full" style={{ background: 'var(--surface-raised)' }} />
        <div className="admin-paper p-4">
          {[1, 2, 3, 4, 5].map(i => <div key={i} className="mb-3 h-10 animate-pulse rounded-2xl" style={{ background: 'var(--surface)' }} />)}
        </div>
      </div>
    );
  }

  const from = pagerTotal ? pageIndex * pageSize + 1 : 0;
  const to = Math.min((pageIndex + 1) * pageSize, pagerTotal);
  const searchTooLong = isProductSearchTooLong(searchInput);

  return (
    <div>
      {successMsg && <div className="admin-toast" role="status">{successMsg}</div>}
      {error && <AdminBanner tone="err" onClose={() => setError('')}>{error}</AdminBanner>}

      <AdminPageHead
        eyebrow="内容"
        title={showDeleted ? '回收站' : '产品'}
        count={showDeleted ? undefined : totalElements}
        meta={showDeleted ? '已删除的产品可以恢复；彻底清除后无法恢复。' : '管理目录、状态与规格。单击打开，长按进入多选。'}
        actions={showDeleted ? (
          <button type="button" onClick={closeDeleted} className="admin-btn-ghost cursor-pointer text-sm">返回列表</button>
        ) : (
          <>
            <button type="button" onClick={openDeleted} className="admin-btn-ghost cursor-pointer text-sm">回收站</button>
            <button type="button" onClick={handleExport} className="admin-btn-ghost cursor-pointer text-sm"><Download size={16} />导出</button>
            <button type="button" onClick={() => setEditor({ mode: 'create' })} className="admin-btn-primary cursor-pointer text-sm">新增产品</button>
          </>
        )}
      />

      <div className={`admin-paper${selectedIds.size > 0 && !showDeleted ? ' is-bulk' : ''}`}>
        {!showDeleted && (
          <div className="admin-toolbar" role="toolbar" aria-label="产品工具条">
            <div className="admin-toolbar-filters">
            <form className="contents" onSubmit={event => { event.preventDefault(); applySearch(searchInput); }}>
              <div className="admin-search">
                <MagnifyingGlass size={16} />
                <input
                  ref={searchRef}
                  className="search"
                  type="search"
                  value={searchInput}
                  onChange={event => onSearchInput(event.target.value)}
                  maxLength={PRODUCT_SEARCH_MAX_LENGTH}
                  placeholder="按编码或名称筛选…"
                  aria-label="搜索产品"
                  aria-invalid={searchTooLong || undefined}
                  aria-describedby="admin-product-search-hint"
                />
                <span className="admin-kbd">⌘ K</span>
              </div>
            </form>
            <AdminStatusChips
              label="状态"
              options={metricButtons.map(item => ({
                key: item.key,
                label: item.label,
                count: item.value,
                pressed: metric === item.key,
                onClick: () => {
                  setMetric(item.key);
                  setFilterStatus(item.key === 'all' ? new Set() : new Set([item.key]));
                  setPage(0);
                  clearSelection();
                },
              }))}
            />
            </div>
          </div>
        )}

        {!showDeleted && (
          <p
            id="admin-product-search-hint"
            role={searchTooLong ? 'alert' : undefined}
            className="px-3 py-2 text-caption"
            style={searchTooLong ? adminDangerText : { color: 'var(--muted)' }}
          >
            {searchTooLong ? `搜索关键字不能超过 ${PRODUCT_SEARCH_MAX_LENGTH} 个字符。` : `最多 ${PRODUCT_SEARCH_MAX_LENGTH} 个字符`}
          </p>
        )}

        <div className="admin-toolbar" role="toolbar" aria-label="列表工具">
          {!showDeleted && (
            <button type="button" className="admin-btn-ghost cursor-pointer text-sm" aria-expanded={filterOpen} aria-controls="product-filters" onClick={() => setFilterOpen(open => !open)}>
              <Sliders size={16} />筛选 <span className="admin-badge">{filterCount}</span>
            </button>
          )}
          <span className="flex-1" />
          <div className="admin-seg" role="group" aria-label="视图">
            <button type="button" className="hide-sm cursor-pointer" aria-pressed={!narrow && view === 'table'} onClick={() => setView('table')}>表格</button>
            <button type="button" className="cursor-pointer" aria-pressed={narrow || view === 'cards'} onClick={() => setView('cards')}>卡片</button>
          </div>
          {!showDeleted && (
            <select
              className="admin-sort cursor-pointer text-sm"
              aria-label="排序"
              value={sortValue}
              onChange={event => { setSortValue(event.target.value); resetPaging(); }}
            >
              {PRODUCT_SORT_OPTIONS.map(option => (
                <option key={option.value} value={option.value}>{SORT_LABELS[option.value] ?? option.value}</option>
              ))}
            </select>
          )}
        </div>

        {filterOpen && !showDeleted && (
          <div className="admin-filter" id="product-filters">
            <div className="admin-filter-grid">
              <div>
                <h3>状态</h3>
                <div className="flex flex-col">
                  {STATUS_FILTERS.map(value => (
                    <label key={value}>
                      <input
                        className="admin-check"
                        type="checkbox"
                        checked={filterStatus.has(value)}
                        onChange={() => {
                          const next = filterStatus.has(value) ? new Set<string>() : new Set([value]);
                          setFilterStatus(next);
                          setMetric(next.size > 0 ? value : 'all');
                          setPage(0);
                        }}
                      />
                      {value}
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <h3>系列</h3>
                <div className="flex max-h-48 flex-col overflow-auto">
                  <label>
                    <input className="admin-check" type="radio" name="flt-series" checked={seriesId === 0} onChange={() => { setSeriesId(0); resetPaging(); }} />
                    全部系列
                  </label>
                  {seriesOptions.map(item => (
                    <label key={item.id}>
                      <input className="admin-check" type="radio" name="flt-series" checked={seriesId === item.id} onChange={() => { setSeriesId(item.id); resetPaging(); }} />
                      {item.label}
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <h3>类目</h3>
                <div className="flex max-h-48 flex-col overflow-auto">
                  <label>
                    <input className="admin-check" type="radio" name="flt-category" checked={categoryId === 0} onChange={() => { setCategoryId(0); resetPaging(); }} />
                    全部类目
                  </label>
                  {categoryOptions.map(item => (
                    <label key={item.id}>
                      <input className="admin-check" type="radio" name="flt-category" checked={categoryId === item.id} onChange={() => { setCategoryId(item.id); resetPaging(); }} />
                      {item.label}
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <label className="text-sm" style={{ color: 'var(--slate)' }}>
                材质
                <select
                  className="admin-sort ms-2 cursor-pointer text-sm"
                  aria-label="材质"
                  value={selectedCategory}
                  onChange={event => { setSelectedCategory(event.target.value); resetPaging(); }}
                >
                  <option value="all">全部材质</option>
                  {materials.map(item => <option key={item.code} value={item.code}>{item.name}</option>)}
                </select>
              </label>
              <div className="flex gap-2">
                <button type="button" className="admin-btn-ghost cursor-pointer text-sm" onClick={clearFilters}>重置</button>
                <button type="button" className="admin-btn-primary cursor-pointer text-sm" onClick={() => setFilterOpen(false)}>应用筛选</button>
              </div>
            </div>
          </div>
        )}

        {chips.length > 0 && (
          <div className="admin-chips" aria-label="已选筛选">
            {chips.map(chip => (
              <span key={chip.key} className="admin-chip">
                {chip.label}
                <button type="button" aria-label={`移除 ${chip.label}`} onClick={chip.clear}><XMark size={14} /></button>
              </span>
            ))}
          </div>
        )}

        {statusActive && !counts && (
          <p className="px-3 py-2 text-caption" style={{ color: 'var(--muted)' }}>状态计数暂时不可用，筛选仍按服务端状态生效。</p>
        )}

        <section aria-label="产品列表" onKeyDown={onListKeyDown}>
          {error && displayProducts.length === 0 ? null : displayProducts.length === 0 ? (
            <div className="admin-empty">
              <div className="admin-empty-ico" aria-hidden><Photo size={20} /></div>
              <h3>{showDeleted ? '回收站是空的' : '暂无符合条件的产品'}</h3>
              <p>{showDeleted ? '已删除的产品会出现在这里。' : '调整筛选条件或新建产品以开始'}</p>
            </div>
          ) : showTable ? (
            <div className="admin-product-table">
              <table>
                <thead>
                  <tr>
                    {!showDeleted && (
                      <th className="admin-chk">
                        <input
                          type="checkbox"
                          aria-label="全选本页"
                          checked={allVisibleSelected}
                          ref={(node) => { if (node) node.indeterminate = someVisibleSelected && !allVisibleSelected; }}
                          onChange={toggleVisible}
                        />
                      </th>
                    )}
                    <th><span className="sr-only">图片</span></th>
                    <th>编码</th>
                    <th>名称</th>
                    <th>类目</th>
                    <th>状态</th>
                    <th>更新</th>
                    <th className="text-end">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {displayProducts.map(product => {
                    const viewModel = describe(product);
                    const selected = selectedIds.has(product.id!);
                    const title = viewModel.zhName || product.companyCode || '';
                    return (
                      <tr
                        key={product.id}
                        className={selected ? 'admin-row-selected' : undefined}
                        aria-selected={selected}
                        tabIndex={0}
                        {...rowProps(product.id!, selected)}
                      >
                        {!showDeleted && (
                          <td className="admin-chk" onClick={event => event.stopPropagation()}>
                            <input
                              type="checkbox"
                              aria-label={`选择 ${title || product.companyCode || '产品'}`}
                              checked={selected}
                              onChange={() => toggleSelect(product.id!)}
                            />
                          </td>
                        )}
                        <td>
                          {viewModel.cover
                            ? <img src={viewModel.cover} alt={title} className="admin-thumb cursor-pointer" onPointerDown={event => event.stopPropagation()} onClick={event => { event.stopPropagation(); setImagePreview({ urls: viewModel.urls, index: 0, alt: title }); }} loading="lazy" />
                            : <span className="admin-thumb flex items-center justify-center"><Photo size={16} /></span>}
                        </td>
                        <td><span className="font-display font-semibold">{product.companyCode}</span></td>
                        <td>
                          <span className="block truncate font-semibold" style={{ color: selected ? 'var(--accent-deep)' : 'var(--ink)' }}>{title}</span>
                          {viewModel.enName ? <span className="mt-0.5 block truncate text-body-sm" style={{ color: 'var(--muted)' }}>{viewModel.enName}</span> : null}
                        </td>
                        <td>
                          <span className="block font-medium">{viewModel.category}</span>
                          {viewModel.extra ? <span className="mt-0.5 block text-body-sm" style={{ color: 'var(--muted)' }}>{viewModel.extra}</span> : null}
                        </td>
                        <td><span className={productPillClass(viewModel.status.tone)}>{viewModel.status.label}</span></td>
                        <td><span style={{ color: 'var(--muted)' }}>{viewModel.updated}</span></td>
                        <td>{renderActions(product)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="admin-cards">
              {displayProducts.map(product => {
                const viewModel = describe(product);
                const selected = selectedIds.has(product.id!);
                const title = viewModel.zhName || product.companyCode || '';
                return (
                  <article
                    key={product.id}
                    className={`admin-product-card relative${selected ? ' is-selected' : ''}`}
                    tabIndex={0}
                    {...rowProps(product.id!, selected)}
                  >
                    {!showDeleted && (
                      <label className="absolute start-2 top-2 z-10" onClick={event => event.stopPropagation()}>
                        <input
                          type="checkbox"
                          aria-label={`选择 ${title || product.companyCode || '产品'}`}
                          checked={selected}
                          onChange={() => toggleSelect(product.id!)}
                        />
                      </label>
                    )}
                    <div className="admin-card-media">
                      {viewModel.cover
                        ? <img src={viewModel.cover} alt={title} onPointerDown={event => event.stopPropagation()} onClick={event => { event.stopPropagation(); setImagePreview({ urls: viewModel.urls, index: 0, alt: title }); }} loading="lazy" />
                        : <span className="absolute inset-0 flex items-center justify-center"><Photo size={16} /></span>}
                    </div>
                    <div className="admin-card-body">
                      <span className="truncate font-semibold" style={{ color: selected ? 'var(--accent-deep)' : 'var(--ink)' }}>{title}</span>
                      <span className="font-display text-body-sm tabular-nums" style={{ color: 'var(--muted)' }}>{product.companyCode}</span>
                      <span className="truncate text-body-sm" style={{ color: 'var(--muted)' }}>{[viewModel.category, viewModel.extra, viewModel.updated].filter(part => part && part !== '-').join(' · ')}</span>
                    </div>
                    <div className="admin-card-side">
                      <span className={productPillClass(viewModel.status.tone)}>{viewModel.status.label}</span>
                      {renderActions(product)}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {pagerPages > 1 && (
            <div className="admin-pager">
              <span className="text-body-sm" style={{ color: 'var(--muted)' }}>第 {from}–{to} 条，共 {pagerTotal} 条</span>
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-body-sm" style={{ color: 'var(--muted)' }}>
                  每页
                  <select
                    className="ms-2"
                    aria-label="每页条数"
                    value={pageSize}
                    onChange={event => { setPageSize(Number(event.target.value)); resetPaging(); }}
                  >
                    {PAGE_SIZE_OPTIONS.map(size => <option key={size} value={size}>{size}</option>)}
                  </select>
                </label>
                <button type="button" onClick={() => goToPage(pageIndex - 1)} disabled={pageIndex <= 0} className="cursor-pointer">
                  <ChevronStart size={16} />上一页
                </button>
                <span className="font-display text-body-sm" style={{ color: 'var(--muted)' }}>{pageIndex + 1} / {pagerPages}</span>
                <button type="button" onClick={() => goToPage(pageIndex + 1)} disabled={pageIndex >= pagerPages - 1} className="cursor-pointer">
                  下一页<ChevronEnd size={16} />
                </button>
              </div>
            </div>
          )}
        </section>
        {selectedIds.size > 0 && !showDeleted && (
          <div className="admin-bulk is-show" role="region" aria-label="批量操作">
            <span className="admin-bulk-count">已选 {selectedIds.size} 项</span>
            <button type="button" className="admin-btn-ghost cursor-pointer text-sm" disabled={batchStatus !== null} onClick={() => handleBulkStatus('正常')}>
              {batchStatus === '正常' ? '上架中…' : '上架'}
            </button>
            <button type="button" className="admin-btn-ghost cursor-pointer text-sm" disabled={batchStatus !== null} onClick={() => handleBulkStatus('停产')}>
              {batchStatus === '停产' ? '下架中…' : '下架'}
            </button>
            <button type="button" className="admin-btn-danger cursor-pointer text-sm" aria-label="批量删除" disabled={batchDeleting} onClick={() => setShowBatchConfirm(true)}>
              {batchDeleting ? '删除中...' : '删除'}
            </button>
            <button type="button" className="admin-icon-btn cursor-pointer" aria-label="取消选择" onClick={clearSelection}>×</button>
          </div>
        )}
      </div>

      {showBatchConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(12,16,19,0.5)' }} onClick={() => setShowBatchConfirm(false)}>
          <div ref={batchDialogRef} tabIndex={-1} className="admin-paper mx-4 w-full max-w-sm p-5" onClick={event => event.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="batch-title">
            <h2 id="batch-title" className="mb-2 text-lg font-semibold">确认批量删除</h2>
            <p className="mb-4 text-sm" style={{ color: 'var(--muted)' }}>
              已选 {selectedIds.size} 个产品{offPageCount > 0 ? `，其中 ${offPageCount} 个不在当前页（跨页选择）` : '（均在当前页）'}。删除后进入回收站，可以恢复。
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowBatchConfirm(false)} className="admin-btn-ghost cursor-pointer text-sm">取消</button>
              <button type="button" onClick={handleBatchDelete} disabled={batchDeleting} className="admin-btn-danger cursor-pointer">{batchDeleting ? '删除中...' : '确认删除'}</button>
            </div>
          </div>
        </div>
      )}

      {showDeleteConfirm !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(12,16,19,0.5)' }} onClick={closeDeleteConfirm}>
          <div ref={deleteDialogRef} tabIndex={-1} className="admin-paper mx-4 w-full max-w-sm p-5" onClick={event => event.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="product-delete-title">
            <h2 id="product-delete-title" className="mb-2 text-lg font-semibold">确认删除</h2>
            <p className="mb-4 text-sm" style={{ color: 'var(--muted)' }}>确定要删除这个产品吗？删除后进入回收站，可以恢复。</p>
            {deleteError ? <p role="alert" className="mb-4 rounded-2xl p-3 text-sm" style={adminErrorStyle}>{deleteError}</p> : null}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={closeDeleteConfirm} className="admin-btn-ghost cursor-pointer text-sm">取消</button>
              <button type="button" onClick={() => handleDelete(showDeleteConfirm)} className="admin-btn-danger cursor-pointer">确认删除</button>
            </div>
          </div>
        </div>
      )}

      {showPurgeConfirm !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(12,16,19,0.5)' }} onClick={closePurgeConfirm}>
          <div ref={purgeDialogRef} tabIndex={-1} className="admin-paper mx-4 w-full max-w-sm p-5" onClick={event => event.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="product-purge-title">
            <h2 id="product-purge-title" className="mb-2 text-lg font-semibold">彻底清除</h2>
            <p className="mb-4 text-sm" style={{ color: 'var(--muted)' }}>彻底清除后无法恢复。产品、译文、规格和图片都会被永久删除。</p>
            {purgeError ? <p role="alert" className="mb-4 rounded-2xl p-3 text-sm" style={adminErrorStyle}>{purgeError}</p> : null}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={closePurgeConfirm} className="admin-btn-ghost cursor-pointer text-sm">取消</button>
              <button type="button" onClick={() => handlePurge(showPurgeConfirm)} className="admin-btn-danger cursor-pointer">确认清除</button>
            </div>
          </div>
        </div>
      )}

      {imagePreview && (
        <div
          ref={previewDialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label="图片预览"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80"
          onClick={() => setImagePreview(null)}>
          <button type="button" onClick={() => setImagePreview(null)} className="absolute top-6 end-6 cursor-pointer rounded-full bg-white/10 p-2" aria-label="关闭预览"><XMark size={24} className="text-white" /></button>
          {imagePreview.urls.length > 1 && <button type="button" onClick={() => setImagePreview(prev => prev ? { ...prev, index: prev.index === 0 ? prev.urls.length - 1 : prev.index - 1 } : null)} className="absolute start-6 top-1/2 -translate-y-1/2 cursor-pointer rounded-full bg-white/10 p-2" aria-label="上一张"><ChevronStart size={24} className="text-white" /></button>}
          <img src={imagePreview.urls[imagePreview.index]} alt={imagePreview.alt} className="max-h-[85vh] max-w-[90vw] rounded-2xl object-contain" onClick={event => event.stopPropagation()} />
          {imagePreview.urls.length > 1 && <button type="button" onClick={() => setImagePreview(prev => prev ? { ...prev, index: (prev.index + 1) % prev.urls.length } : null)} className="absolute end-6 top-1/2 -translate-y-1/2 cursor-pointer rounded-full bg-white/10 p-2" aria-label="下一张"><ChevronEnd size={24} className="text-white" /></button>}
          {imagePreview.urls.length > 1 && <div className="absolute bottom-6 rounded-full bg-black/50 px-3 py-1.5 text-sm text-white">{imagePreview.index + 1} / {imagePreview.urls.length}</div>}
        </div>
      )}

      <AdminDialog
        open={editor !== null}
        placement="end"
        title={editor?.mode === 'create' ? '新增产品' : '编辑产品'}
        onClose={() => {
          if (formRef.current) formRef.current.requestClose();
          else setEditor(null);
        }}
      >
        {editor?.mode === 'create' ? (
          <ProductCreatePanel
            formRef={formRef}
            onCancel={() => setEditor(null)}
            onDone={() => { setEditor(null); refresh(); showMsg('产品已保存'); }}
          />
        ) : editor?.mode === 'edit' ? (
          <ProductEditPanel
            formRef={formRef}
            productId={editor.id}
            onCancel={() => setEditor(null)}
            onDone={() => { setEditor(null); refresh(); showMsg('产品已保存'); }}
          />
        ) : null}
      </AdminDialog>
    </div>
  );
}
