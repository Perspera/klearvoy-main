'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { apiClient, type ProductResponse, type PageResponse } from '@/lib/api';

const PAGE_SIZE = 10;

export default function AdminProducts() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [searchTerm, setSearchTerm] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [products, setProducts] = useState<ProductResponse[]>([]);
  const [currentPage, setCurrentPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<number | null>(null);
  const [materials, setMaterials] = useState<{ code: string; name: string }[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [batchDeleting, setBatchDeleting] = useState(false);
  const [imagePreview, setImagePreview] = useState<{ urls: string[]; index: number } | null>(null);
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortDir, setSortDir] = useState('desc');

  const fetchProducts = useCallback(async (page: number, search: string, category: string, sb?: string, sd?: string) => {
    setLoading(true); setError('');
    try {
      const response = await apiClient.getAdminProducts(page, PAGE_SIZE, search || undefined, category, sb, sd);
      if (response.success && response.data) {
        const pageData = response.data as unknown as PageResponse<ProductResponse>;
        setProducts(pageData.content ?? []); setTotalPages(pageData.totalPages ?? 0); setTotalElements(pageData.totalElements ?? 0); setCurrentPage(page);
      } else { setProducts([]); setTotalPages(0); setTotalElements(0); }
    } catch { setError('获取产品列表失败'); }
    finally { setLoading(false); }
  }, []);

  const showMsg = (msg: string) => { setSuccessMsg(msg); setTimeout(() => setSuccessMsg(''), 2000); };

  // 放在 fetchProducts / showMsg 之后：effect 里引用"后面才声明的 const 函数"会触发
  // React Compiler 的 react-hooks/immutability（"accessed before it is declared"）。
  // 后台"进入页面即取数"是这个页面的既有交互，改造成编译器友好写法需要把 loading 标志挪进各触发器，
  // 属后台批量重构（需登录后台做回归），已记入 docx/优化点.md 的待办项。
  // eslint-disable-next-line react-hooks/set-state-in-effect -- 后台「进入页面即取数」的既有交互（fetch 里会同步 setLoading(true)）；改成编译器友好写法需要把 loading 标志挪进各触发器，属后台批量重构、需登录后台回归，已记入 docx/优化点.md 的 OP-12
  useEffect(() => { fetchProducts(0, '', 'all', sortBy, sortDir); apiClient.getMaterials().then(res => { if (res.success && res.data) setMaterials(res.data as { code: string; name: string }[]); }).catch(() => {}); if (searchParams.get('created') === '1') showMsg('产品创建成功'); else if (searchParams.get('updated') === '1') showMsg('产品更新成功'); }, [fetchProducts]);

  const handleSearch = (e: React.FormEvent) => { e.preventDefault(); fetchProducts(0, searchInput, selectedCategory, sortBy, sortDir); setSearchTerm(searchInput); };
  const handlePageChange = (page: number) => fetchProducts(page, searchTerm, selectedCategory, sortBy, sortDir);
  const handleSort = (field: string) => { const newDir = sortBy === field && sortDir === 'asc' ? 'desc' : 'asc'; setSortBy(field); setSortDir(newDir); fetchProducts(0, searchTerm, selectedCategory, field, newDir); };

  const handleSelectAll = (checked: boolean) => setSelectedIds(checked ? new Set(products.map(p => p.id!)) : new Set());
  const handleSelectOne = (id: number, checked: boolean) => setSelectedIds(prev => { const n = new Set(prev); checked ? n.add(id) : n.delete(id); return n; });

  const handleBatchDelete = async () => { setBatchDeleting(true); try { await apiClient.batchDeleteProducts(Array.from(selectedIds)); setSelectedIds(new Set()); fetchProducts(0, searchTerm, selectedCategory, sortBy, sortDir); showMsg(`成功删除 ${selectedIds.size} 个产品`); } catch { setError('批量删除失败'); } finally { setBatchDeleting(false); } };

  const handleDelete = async (id: number) => { try { await apiClient.deleteProduct(id); setShowDeleteConfirm(null); fetchProducts(products.length === 1 && currentPage > 0 ? currentPage - 1 : currentPage, searchTerm, selectedCategory, sortBy, sortDir); showMsg('产品删除成功'); } catch { setError('删除产品失败'); } };
  const handleCopy = async (id: number) => { try { const res = await apiClient.copyProduct(id); if (res.success && res.data) { showMsg('产品复制成功'); router.push(`/admin/products/${res.data.id}/edit`); } } catch { setError('复制失败'); } };

  const pages = () => { const p: (number | string)[] = []; const s = Math.max(0, currentPage - 2), e = Math.min(totalPages - 1, currentPage + 2); if (s > 0) { p.push(0); if (s > 1) p.push('...'); } for (let i = s; i <= e; i++) p.push(i); if (e < totalPages - 1) { if (e < totalPages - 2) p.push('...'); p.push(totalPages - 1); } return p; };

  const s = { color: 'var(--admin-text)' }, sm = { color: 'var(--admin-text-muted)' }, ss = { color: 'var(--admin-text-secondary)' };

  if (loading) return <div className="space-y-6"><div className="h-8 w-40 rounded-2xl animate-pulse" style={{ background: 'var(--admin-bg-card)' }} /><div className="admin-card p-6 space-y-3">{[1,2,3,4,5].map(i => <div key={i} className="h-10 rounded-2xl animate-pulse" style={{ background: 'var(--admin-bg-hover)' }} />)}</div></div>;

  return (
    <div className="space-y-6">
      {successMsg && <div className="p-3 rounded-2xl text-sm" style={{ background: 'var(--admin-green-bg)', color: 'var(--admin-green)' }}>{successMsg}</div>}
      {error && <div className="p-3 rounded-2xl text-sm flex items-center gap-2" style={{ background: 'rgba(239,68,68,0.08)', color: '#ef4444' }}>{error} <button onClick={() => setError('')} className="ms-auto text-xs underline cursor-pointer">关闭</button></div>}

      {/* Header */}
      <div className="flex justify-between items-center">
        <div><h1 className="text-2xl font-bold" style={s}>产品管理</h1><p className="text-sm mt-0.5" style={sm}>{totalElements > 0 ? `共 ${totalElements} 条` : ''}</p></div>
        <div className="flex items-center gap-3">
          <button onClick={() => window.open(apiClient.getExportUrl(searchTerm, selectedCategory), '_blank')} className="px-4 py-2.5 text-sm font-medium rounded-2xl transition-colors cursor-pointer" style={{ background: 'var(--admin-green-bg)', color: 'var(--admin-green)' }}>导出CSV</button>
          <Link href="/admin/products/new" className="px-5 py-2.5 text-sm font-medium rounded-2xl text-white transition-all active:scale-[0.98] cursor-pointer" style={{ background: '#18181b' }}>添加产品</Link>
        </div>
      </div>

      {/* Search + Filter */}
      <form onSubmit={handleSearch} className="admin-card p-4 flex flex-col md:flex-row gap-3">
        <div className="flex-1 relative">
          <svg className="absolute start-3.5 top-1/2 -translate-y-1/2 w-4 h-4" style={sm} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
          <input type="text" value={searchInput} onChange={e => setSearchInput(e.target.value)} placeholder="搜索产品名称、编码..." className="w-full ps-10 pe-4 py-2.5 rounded-2xl text-sm outline-none" style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }} />
        </div>
        <select value={selectedCategory} onChange={e => { setSelectedCategory(e.target.value); fetchProducts(0, searchTerm, e.target.value, sortBy, sortDir); }} className="px-4 py-2.5 rounded-2xl text-sm outline-none cursor-pointer" style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }}>
          <option value="all">全部分类</option>
          {materials.map(m => <option key={m.code} value={m.code}>{m.name}</option>)}
        </select>
        <button type="submit" className="px-5 py-2.5 text-sm font-medium rounded-2xl transition-colors cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>搜索</button>
        {(searchTerm || selectedCategory !== 'all') && <button type="button" onClick={() => { setSearchTerm(''); setSearchInput(''); setSelectedCategory('all'); fetchProducts(0, '', 'all', sortBy, sortDir); }} className="px-4 py-2.5 text-sm rounded-2xl transition-colors cursor-pointer" style={sm}>清除</button>}
      </form>

      {/* Batch bar */}
      {selectedIds.size > 0 && (
        <div className="flex items-center gap-3 admin-card p-3 rounded-2xl"><span className="text-sm" style={ss}>已选 {selectedIds.size} 项</span><button onClick={handleBatchDelete} disabled={batchDeleting} className="px-4 py-1.5 text-sm rounded-2xl cursor-pointer" style={{ background: 'rgba(239,68,68,0.1)', color: '#ef4444' }}>{batchDeleting ? '删除中...' : '批量删除'}</button><button onClick={() => setSelectedIds(new Set())} className="px-3 py-1.5 text-sm rounded-2xl cursor-pointer" style={sm}>取消选择</button></div>
      )}

      {/* Table */}
      <div className="admin-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead><tr style={{ borderBottom: '1px solid var(--admin-border)' }}><th className="text-start py-3 px-4 w-10"><input type="checkbox" checked={products.length > 0 && selectedIds.size === products.length} onChange={e => handleSelectAll(e.target.checked)} className="cursor-pointer" /></th>{['图片','编码','名称','系列','材质','状态',''].map(h => <th key={h} className="text-start py-3 px-4 text-xs font-semibold uppercase tracking-wider" style={sm}>{h}</th>)}</tr></thead>
            <tbody>
              {products.length === 0 ? <tr><td colSpan={7} className="text-center py-20" style={sm}>暂无产品数据</td></tr> :
                products.map(p => (
                  <tr key={p.id} className="transition-colors" style={{ borderBottom: '1px solid var(--admin-border)' }} onMouseEnter={e => { e.currentTarget.style.background = 'var(--admin-bg-hover)'; }} onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
                    <td className="py-3 px-4"><input type="checkbox" checked={selectedIds.has(p.id!)} onChange={e => handleSelectOne(p.id!, e.target.checked)} className="cursor-pointer" /></td>
                    <td className="py-3 px-4">
                      {p.imagePath ? <img src={p.imagePath} alt={p.nameCn} className="w-10 h-10 object-cover rounded-2xl cursor-pointer" onClick={e => { e.stopPropagation(); const urls = p.images?.length ? p.images : [p.imagePath]; setImagePreview({ urls: urls.filter(Boolean) as string[], index: 0 }); }} loading="lazy" /> : <div className="w-10 h-10 rounded-2xl flex items-center justify-center" style={{ background: 'var(--admin-bg-hover)' }}><svg className="w-4 h-4" style={sm} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg></div>}
                    </td>
                    <td className="py-3 px-4"><span className="text-sm font-mono" style={s}>{p.companyCode}</span></td>
                    <td className="py-3 px-4"><p className="text-sm font-medium truncate max-w-[160px]" style={s}>{p.nameCn}</p><p className="text-xs truncate max-w-[160px]" style={sm}>{p.nameEn}</p></td>
                    <td className="py-3 px-4 text-sm" style={ss}>{p.seriesName || '-'}</td>
                    <td className="py-3 px-4 text-sm" style={ss}>{p.materialName || p.material || '-'}</td>
                    <td className="py-3 px-4"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${p.status === 'ACTIVE' || p.status === '正常' ? '' : ''}`} style={p.status === 'ACTIVE' || p.status === '正常' ? { background: 'var(--admin-green-bg)', color: 'var(--admin-green)' } : { background: 'var(--admin-bg-hover)', color: 'var(--admin-text-muted)' }}>{p.status || '正常'}</span></td>
                    <td className="py-3 px-4"><div className="flex items-center gap-1"><button onClick={() => handleCopy(p.id!)} className="p-1.5 rounded-2xl transition-colors cursor-pointer" style={sm} onMouseEnter={e => { e.currentTarget.style.background = 'var(--admin-bg-hover)'; e.currentTarget.style.color = 'var(--admin-text)'; }} onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--admin-text-muted)'; }} title="复制"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg></button><Link href={`/admin/products/${p.id}/edit`} className="p-1.5 rounded-2xl transition-colors" style={sm} onMouseEnter={e => { e.currentTarget.style.background = 'var(--admin-bg-hover)'; e.currentTarget.style.color = 'var(--admin-text)'; }} onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--admin-text-muted)'; }}><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg></Link><button onClick={() => setShowDeleteConfirm(p.id!)} className="p-1.5 rounded-2xl transition-colors cursor-pointer" style={sm} onMouseEnter={e => { e.currentTarget.style.background = 'rgba(239,68,68,0.08)'; e.currentTarget.style.color = '#ef4444'; }} onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--admin-text-muted)'; }}><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg></button></div></td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3" style={{ borderTop: '1px solid var(--admin-border)' }}>
            <span className="text-sm" style={sm}>第 {currentPage + 1}/{totalPages} 页</span>
            <div className="flex items-center gap-1">
              <button onClick={() => handlePageChange(currentPage - 1)} disabled={currentPage === 0} className="px-3 py-1.5 text-sm rounded-2xl disabled:opacity-30 cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>上一页</button>
              {pages().map((p, i) => typeof p === 'string' ? <span key={`e${i}`} className="px-2 text-sm" style={sm}>...</span> : <button key={p} onClick={() => handlePageChange(p)} className="w-8 h-8 text-sm rounded-full cursor-pointer" style={p === currentPage ? { background: '#18181b', color: '#fff' } : { background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>{p + 1}</button>)}
              <button onClick={() => handlePageChange(currentPage + 1)} disabled={currentPage >= totalPages - 1} className="px-3 py-1.5 text-sm rounded-2xl disabled:opacity-30 cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>下一页</button>
            </div>
          </div>
        )}
      </div>

      {/* Delete modal */}
      {showDeleteConfirm !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(0,0,0,0.3)', backdropFilter: 'blur(2px)' }} onClick={() => setShowDeleteConfirm(null)}>
          <div className="admin-card p-6 max-w-sm w-full mx-4" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-semibold mb-2" style={s}>确认删除</h3>
            <p className="text-sm mb-6" style={ss}>确定要删除这个产品吗？此操作无法撤销。</p>
            <div className="flex justify-end gap-3"><button onClick={() => setShowDeleteConfirm(null)} className="px-4 py-2 text-sm rounded-2xl cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>取消</button><button onClick={() => handleDelete(showDeleteConfirm)} className="px-4 py-2 text-sm rounded-2xl cursor-pointer" style={{ background: '#ef4444', color: '#fff' }}>确认删除</button></div>
          </div>
        </div>
      )}

      {/* Image preview modal */}
      {imagePreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80" onClick={() => setImagePreview(null)}>
          <button onClick={() => setImagePreview(null)} className="absolute top-6 end-6 p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors cursor-pointer"><svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg></button>
          {imagePreview.urls.length > 1 && <button onClick={() => setImagePreview(prev => prev ? { ...prev, index: prev.index === 0 ? prev.urls.length - 1 : prev.index - 1 } : null)} className="absolute start-6 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors cursor-pointer"><svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg></button>}
          <img src={imagePreview.urls[imagePreview.index]} alt="" className="max-w-[90vw] max-h-[85vh] object-contain rounded-2xl" onClick={e => e.stopPropagation()} />
          {imagePreview.urls.length > 1 && <button onClick={() => setImagePreview(prev => prev ? { ...prev, index: (prev.index + 1) % prev.urls.length } : null)} className="absolute end-6 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors cursor-pointer"><svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg></button>}
          {imagePreview.urls.length > 1 && <div className="absolute bottom-6 text-white text-sm bg-black/50 px-3 py-1.5 rounded-full">{imagePreview.index + 1} / {imagePreview.urls.length}</div>}
        </div>
      )}
    </div>
  );
}
