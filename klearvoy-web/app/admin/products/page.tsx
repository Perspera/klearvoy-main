'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { apiClient, type ProductResponse } from '@/lib/api';
import { productImages, invalidateCatalogCache } from '@/lib/catalog';
import { translationEntry } from '@/lib/translations';
import { DEFAULT_PRODUCT_SORT, PRODUCT_SORT_OPTIONS, resolveProductSort } from '@/lib/products-query';
import { useAdminFetch } from '@/lib/useAdminFetch';
import { useFocusTrap } from '@/lib/useFocusTrap';
import { useFlashMessage } from '@/lib/useFlashMessage';
import { useAdminNarrow } from '@/lib/useAdminNarrow';
import { AdminPageHead } from '@/components/admin/AdminPageHead';
import { adminDangerText, adminErrorStyle, adminSuccessStyle } from '@/lib/admin-theme';
import { isProductSearchTooLong, PRODUCT_SEARCH_MAX_LENGTH } from '@/lib/product-search-limit';
import { Check, ChevronEnd, ChevronStart, Clock, Copy, Cube, Download, MagnifyingGlass, Pencil, Photo, Sliders, Trash, XMark } from '@/components/icons';

const PAGE_SIZE_OPTIONS = [10, 20, 40] as const;
/** 状态计数一次最多拉这么多，对齐接口单页上限。超过 500 仍不是全库，不把本页数量说成全库。 */
const STATUS_SAMPLE = 500;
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

function isControlTarget(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest('a,button,input,label,select,textarea');
}

function countByStatus(rows: ProductResponse[]) {
  const counts = {
    [STATUS_PUBLISHED]: 0,
    [STATUS_TESTING]: 0,
    [STATUS_RETIRED]: 0,
  };
  for (const row of rows) {
    const key = canonicalStatus(row.status);
    if (key === STATUS_PUBLISHED || key === STATUS_TESTING || key === STATUS_RETIRED) counts[key] += 1;
  }
  return counts;
}

export default function AdminProducts() {
  const router = useRouter();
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
  const [clientPage, setClientPage] = useState(0);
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
  const [showBatchConfirm, setShowBatchConfirm] = useState(false);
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
      setShowPurgeConfirm(null);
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

  const loadFailure = showDeleted ? '获取回收站失败' : '获取产品列表失败';
  const { data, loading, error, setError, reload } = useAdminFetch(
    async () => {
      const response = showDeleted
        ? await apiClient.getDeletedProducts(page, pageSize)
        : await apiClient.getAdminProducts(
          page, pageSize, searchTerm || undefined, selectedCategory, sortBy, sortDir,
          seriesId || undefined, categoryId || undefined,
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
    [page, pageSize, searchTerm, selectedCategory, sortBy, sortDir, showDeleted, seriesId, categoryId],
    loadFailure,
  );

  // 状态没有单独的列表参数。计数另拉一页（最多 STATUS_SAMPLE），盖得住才当全库。
  const stats = useAdminFetch(
    async () => {
      if (showDeleted) return { rows: [] as ProductResponse[], total: 0, complete: true };
      const response = await apiClient.getAdminProducts(
        0, STATUS_SAMPLE, searchTerm || undefined, selectedCategory, sortBy, sortDir,
        seriesId || undefined, categoryId || undefined,
      );
      if (!response.success || !response.data) throw new Error(response.message || '获取产品统计失败');
      const rows = response.data.content ?? [];
      const total = response.data.totalElements ?? rows.length;
      return { rows, total, complete: rows.length >= total };
    },
    [showDeleted, searchTerm, selectedCategory, sortBy, sortDir, seriesId, categoryId],
    '获取产品统计失败',
  );

  const aligned = data?.mode === showDeleted ? data : null;
  const products = aligned?.products ?? [];
  const totalPages = aligned?.totalPages ?? 0;
  const totalElements = aligned?.totalElements ?? 0;

  const statusActive = !showDeleted && (metric !== 'all' || filterStatus.size > 0);
  const statsReady = !!stats.data?.complete && !showDeleted;

  const matchesStatus = (product: ProductResponse) => {
    const key = canonicalStatus(product.status);
    if (metric !== 'all' && key !== metric) return false;
    if (filterStatus.size > 0 && !filterStatus.has(key)) return false;
    return true;
  };

  const clientFiltered = useMemo(() => {
    if (!statusActive || !stats.data?.complete) return [];
    return stats.data.rows.filter(product => {
      const key = canonicalStatus(product.status);
      if (metric !== 'all' && key !== metric) return false;
      if (filterStatus.size > 0 && !filterStatus.has(key)) return false;
      return true;
    });
  }, [statusActive, stats.data, metric, filterStatus]);

  const usingClient = statusActive && statsReady;
  const displayProducts = usingClient
    ? clientFiltered.slice(clientPage * pageSize, (clientPage + 1) * pageSize)
    : statusActive
      ? products.filter(matchesStatus)
      : products;
  const pagerTotal = usingClient ? clientFiltered.length : totalElements;
  const pagerPages = usingClient ? Math.max(1, Math.ceil(clientFiltered.length / pageSize) || 1) : totalPages;
  const pageIndex = usingClient ? clientPage : page;

  const offPageCount = Array.from(selectedIds).filter(id => !displayProducts.some(p => p.id === id)).length;
  const showTable = !narrow && view === 'table';
  const counts = statsReady && stats.data ? countByStatus(stats.data.rows) : null;
  const countBase = stats.data?.complete ? stats.data.total : totalElements;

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
      : searchParams.get('updated') === '1' ? '产品更新成功' : '';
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
    setClientPage(0);
  };

  const refresh = () => { reload(); stats.reload(); };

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
    if (usingClient) setClientPage(next);
    else setPage(next);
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
    router.push(`/admin/products/${id}/edit`);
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
      setClientPage(0);
      refresh();
      invalidateCatalogCache();
      showMsg(missing > 0 ? `${deleted} 个已删除，${missing} 个未找到` : `已将 ${deleted} 个产品移入回收站`);
    } catch { setError('批量删除失败'); } finally { setBatchDeleting(false); }
  };

  const openDeleted = () => {
    setShowDeleted(true);
    setPage(0);
    setClientPage(0);
    clearSelection();
    setShowDeleteConfirm(null);
    setShowPurgeConfirm(null);
  };
  const closeDeleted = () => {
    setShowDeleted(false);
    setPage(0);
    setClientPage(0);
    clearSelection();
    setShowPurgeConfirm(null);
  };

  // 状态筛选走客户端分页。退页要用当前 pageIndex，否则删掉本页最后一行会停在空页。
  const retreatIfLastRow = () => {
    if (displayProducts.length !== 1 || pageIndex <= 0) return;
    if (usingClient) setClientPage(pageIndex - 1);
    else setPage(pageIndex - 1);
  };

  const handleDelete = async (id: number) => {
    try {
      await apiClient.deleteProduct(id);
      setDeleteError('');
      setShowDeleteConfirm(null);
      retreatIfLastRow();
      refresh();
      invalidateCatalogCache();
      showMsg('产品已移入回收站');
    } catch { setDeleteError('删除产品失败'); }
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
    try {
      await apiClient.purgeProduct(id);
      setPurgeError('');
      setShowPurgeConfirm(null);
      retreatIfLastRow();
      refresh();
      invalidateCatalogCache();
      showMsg('产品已彻底清除');
    } catch { setPurgeError('彻底清除失败'); }
  };
  const handleCopy = async (id: number) => {
    try {
      const res = await apiClient.copyProduct(id);
      if (!res.success || !res.data) { setError(res.message || '复制失败'); return; }
      showMsg('产品复制成功');
      invalidateCatalogCache();
      router.push(`/admin/products/${res.data.id}/edit`);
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
    const sub = [category !== '-' ? category : '', style, material].filter(Boolean).join(' · ');
    return { urls, cover: urls[0], zhName, enName, series, sub, status: statusTone(product.status) };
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
      <div className="flex items-center justify-end">
        <button type="button" title="复制" onClick={() => handleCopy(product.id!)} className="admin-icon-btn cursor-pointer" aria-label="复制"><Copy size={16} /></button>
        <Link href={`/admin/products/${product.id}/edit`} className="admin-icon-btn" aria-label="编辑"><Pencil size={16} /></Link>
        <button type="button" title="删除" onClick={() => { setDeleteError(''); setShowDeleteConfirm(product.id!); }} className="admin-icon-btn is-danger cursor-pointer" aria-label="删除"><Trash size={16} /></button>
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
  if (metric !== 'all') chips.push({ key: 'metric', label: `指标：${metric}`, clear: () => { setMetric('all'); setClientPage(0); } });
  filterStatus.forEach(value => chips.push({
    key: `status:${value}`,
    label: `状态：${value}`,
    clear: () => {
      setFilterStatus(prev => {
        const next = new Set(prev);
        next.delete(value);
        return next;
      });
      setClientPage(0);
    },
  }));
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

  const metricButtons: { key: string; label: string; icon: React.ReactNode; value: string; hint: string; muted?: boolean }[] = [
    { key: 'all', label: '全部产品', icon: <Cube size={18} />, value: String(totalElements), hint: '目录合计', muted: true },
    {
      key: STATUS_PUBLISHED,
      label: '正常',
      icon: <Check size={18} />,
      value: counts ? String(counts[STATUS_PUBLISHED]) : '—',
      hint: counts ? `占 ${countBase ? Math.round((counts[STATUS_PUBLISHED] / countBase) * 100) : 0}%` : '未完整统计',
      muted: !counts,
    },
    {
      key: STATUS_TESTING,
      label: '测试中',
      icon: <Clock size={18} />,
      value: counts ? String(counts[STATUS_TESTING]) : '—',
      hint: counts ? `占 ${countBase ? Math.round((counts[STATUS_TESTING] / countBase) * 100) : 0}%` : '未完整统计',
      muted: !counts,
    },
    {
      key: STATUS_RETIRED,
      label: '停产',
      icon: <XMark size={18} />,
      value: counts ? String(counts[STATUS_RETIRED]) : '—',
      hint: counts ? `占 ${countBase ? Math.round((counts[STATUS_RETIRED] / countBase) * 100) : 0}%` : '未完整统计',
      muted: !counts,
    },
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
      {successMsg && <div className="mb-3 rounded-2xl p-3 text-sm" style={adminSuccessStyle}>{successMsg}</div>}
      {error && (
        <div className="mb-3 flex items-center gap-2 rounded-2xl p-3 text-sm" style={adminErrorStyle}>
          {error}
          <button type="button" onClick={() => setError('')} className="ms-auto cursor-pointer text-xs underline">关闭</button>
        </div>
      )}

      <AdminPageHead
        eyebrow="产品"
        title={showDeleted ? '回收站' : '产品管理'}
        count={showDeleted ? undefined : totalElements}
        meta={showDeleted ? '已删除的产品可以恢复；彻底清除后无法恢复。' : '单击打开，长按进入多选'}
        actions={showDeleted ? (
          <button type="button" onClick={closeDeleted} className="admin-btn-ghost cursor-pointer text-sm">返回列表</button>
        ) : (
          <>
            <button type="button" onClick={openDeleted} className="admin-btn-ghost cursor-pointer text-sm">回收站</button>
            <button type="button" onClick={handleExport} className="admin-btn-ghost cursor-pointer text-sm"><Download size={16} />导出 CSV</button>
            <Link href="/admin/products/new" className="admin-btn-primary text-sm">+ 新建产品</Link>
          </>
        )}
      />

      <div className="admin-paper">
        {!showDeleted && (
          <div className="admin-metrics" aria-label="概览筛选">
            {metricButtons.map(item => (
              <button
                key={item.key}
                type="button"
                className="admin-metric cursor-pointer"
                aria-pressed={metric === item.key}
                onClick={() => { setMetric(item.key); setClientPage(0); clearSelection(); }}
              >
                <span className="admin-metric-ico" aria-hidden>{item.icon}</span>
                <span className="admin-metric-copy">
                  <span className="admin-metric-k">{item.label}</span>
                  <span className="admin-metric-v">{item.value}</span>
                  <span className={`admin-metric-d${item.muted ? ' is-muted' : ''}`}>{item.hint}</span>
                </span>
              </button>
            ))}
          </div>
        )}

        <div className="admin-toolbar" role="toolbar" aria-label="产品工具条">
          {!showDeleted && (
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
                  placeholder="搜索产品名称 / 编码…"
                  aria-label="搜索产品"
                  aria-invalid={searchTooLong || undefined}
                  aria-describedby="admin-product-search-hint"
                />
                <span className="admin-kbd">⌘ K</span>
              </div>
            </form>
          )}
          {!showDeleted && (
            <button type="button" className="admin-btn-ghost cursor-pointer text-sm" aria-expanded={filterOpen} aria-controls="product-filters" onClick={() => setFilterOpen(open => !open)}>
              <Sliders size={16} />筛选 <span className="admin-badge">{filterCount}</span>
            </button>
          )}
          <span className="flex-1" />
          <div className="admin-seg" role="group" aria-label="视图">
            <button type="button" className="hide-sm cursor-pointer" aria-pressed={!narrow && view === 'table'} onClick={() => setView('table')}>表格</button>
            <button type="button" className="cursor-pointer" aria-pressed={narrow || view === 'cards'} onClick={() => setView('cards')}>卡片</button>
            {!showDeleted && <Link href="/admin/products/new">表单</Link>}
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
                          setFilterStatus(prev => {
                            const next = new Set(prev);
                            if (next.has(value)) next.delete(value);
                            else next.add(value);
                            return next;
                          });
                          setClientPage(0);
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

        {statusActive && !statsReady && (
          <p className="px-3 py-2 text-caption" style={{ color: 'var(--muted)' }}>目录较大或仍在统计，状态筛选先作用于当前页。</p>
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
                    <th>产品</th>
                    <th>编码</th>
                    <th>系列 / 类目</th>
                    <th>状态</th>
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
                        <td>
                          <span className="flex min-w-0 items-center gap-3">
                            {viewModel.cover
                              ? <img src={viewModel.cover} alt={title} className="admin-thumb cursor-pointer" onPointerDown={event => event.stopPropagation()} onClick={event => { event.stopPropagation(); setImagePreview({ urls: viewModel.urls, index: 0, alt: title }); }} loading="lazy" />
                              : <span className="admin-thumb flex items-center justify-center"><Photo size={16} /></span>}
                            <span className="min-w-0">
                              <span className="block truncate font-semibold" style={{ color: selected ? 'var(--accent-deep)' : 'var(--ink)' }}>{title}</span>
                              {viewModel.enName ? <span className="mt-0.5 block truncate text-body-sm" style={{ color: 'var(--muted)' }}>{viewModel.enName}</span> : null}
                            </span>
                          </span>
                        </td>
                        <td><span className="font-display text-body-sm tabular-nums" style={{ color: 'var(--muted)' }}>{product.companyCode}</span></td>
                        <td>
                          <span className="block font-medium">{viewModel.series}</span>
                          {viewModel.sub ? <span className="mt-0.5 block text-body-sm" style={{ color: 'var(--muted)' }}>{viewModel.sub}</span> : null}
                        </td>
                        <td><span className={`admin-pill${viewModel.status.tone === 'on' ? '' : viewModel.status.tone === 'draft' ? ' is-draft' : ' is-off'}`}>{viewModel.status.label}</span></td>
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
                    className={`admin-product-card${selected ? ' is-selected' : ''}`}
                    tabIndex={0}
                    {...rowProps(product.id!, selected)}
                  >
                    <div className="admin-card-media">
                      {viewModel.cover
                        ? <img src={viewModel.cover} alt={title} onPointerDown={event => event.stopPropagation()} onClick={event => { event.stopPropagation(); setImagePreview({ urls: viewModel.urls, index: 0, alt: title }); }} loading="lazy" />
                        : <span className="absolute inset-0 flex items-center justify-center"><Photo size={16} /></span>}
                    </div>
                    <div className="admin-card-body">
                      <span className="truncate font-semibold" style={{ color: selected ? 'var(--accent-deep)' : 'var(--ink)' }}>{title}</span>
                      <span className="font-display text-body-sm tabular-nums" style={{ color: 'var(--muted)' }}>{product.companyCode}</span>
                      <span className="truncate text-body-sm" style={{ color: 'var(--muted)' }}>{viewModel.series}{viewModel.sub ? ` · ${viewModel.sub}` : ''}</span>
                    </div>
                    <div className="admin-card-side">
                      <span className={`admin-pill${viewModel.status.tone === 'on' ? '' : viewModel.status.tone === 'draft' ? ' is-draft' : ' is-off'}`}>{viewModel.status.label}</span>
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
      </div>

      {selectedIds.size > 0 && !showDeleted && (
        <div className="admin-bulk is-show" role="region" aria-label="批量操作">
          <span className="count-txt">已选 {selectedIds.size}</span>
          <span className="admin-bulk-sep" aria-hidden />
          <button type="button" className="admin-btn-danger cursor-pointer" aria-label="批量删除" disabled={batchDeleting} onClick={() => setShowBatchConfirm(true)}>
            <Trash size={14} />{batchDeleting ? '删除中...' : '删除'}
          </button>
          <span className="admin-bulk-sep" aria-hidden />
          <button type="button" className="admin-btn-ghost cursor-pointer" aria-label="取消选择" onClick={clearSelection}><XMark size={14} /></button>
        </div>
      )}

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
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(12,16,19,0.5)' }} onClick={() => { setShowDeleteConfirm(null); setDeleteError(''); }}>
          <div ref={deleteDialogRef} tabIndex={-1} className="admin-paper mx-4 w-full max-w-sm p-5" onClick={event => event.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="product-delete-title">
            <h2 id="product-delete-title" className="mb-2 text-lg font-semibold">确认删除</h2>
            <p className="mb-4 text-sm" style={{ color: 'var(--muted)' }}>确定要删除这个产品吗？删除后进入回收站，可以恢复。</p>
            {deleteError ? <p role="alert" className="mb-4 rounded-2xl p-3 text-sm" style={adminErrorStyle}>{deleteError}</p> : null}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => { setShowDeleteConfirm(null); setDeleteError(''); }} className="admin-btn-ghost cursor-pointer text-sm">取消</button>
              <button type="button" onClick={() => handleDelete(showDeleteConfirm)} className="admin-btn-danger cursor-pointer">确认删除</button>
            </div>
          </div>
        </div>
      )}

      {showPurgeConfirm !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(12,16,19,0.5)' }} onClick={() => { setShowPurgeConfirm(null); setPurgeError(''); }}>
          <div ref={purgeDialogRef} tabIndex={-1} className="admin-paper mx-4 w-full max-w-sm p-5" onClick={event => event.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="product-purge-title">
            <h2 id="product-purge-title" className="mb-2 text-lg font-semibold">彻底清除</h2>
            <p className="mb-4 text-sm" style={{ color: 'var(--muted)' }}>彻底清除后无法恢复。产品、译文、规格和图片都会被永久删除。</p>
            {purgeError ? <p role="alert" className="mb-4 rounded-2xl p-3 text-sm" style={adminErrorStyle}>{purgeError}</p> : null}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => { setShowPurgeConfirm(null); setPurgeError(''); }} className="admin-btn-ghost cursor-pointer text-sm">取消</button>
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
    </div>
  );
}
