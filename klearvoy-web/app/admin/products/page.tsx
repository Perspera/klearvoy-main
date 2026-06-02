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
    setLoading(true);
    setError('');
    try {
      const response = await apiClient.getProducts(page, PAGE_SIZE, search || undefined, category, sb, sd);
      if (response.success && response.data) {
        const pageData = response.data as unknown as PageResponse<ProductResponse>;
        setProducts(pageData.content ?? []);
        setTotalPages(pageData.totalPages ?? 0);
        setTotalElements(pageData.totalElements ?? 0);
        setCurrentPage(page);
      } else {
        setProducts([]);
        setTotalPages(0);
        setTotalElements(0);
      }
    } catch (err) {
      setError('获取产品列表失败');
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProducts(0, '', 'all', sortBy, sortDir);
    // 获取材质列表用于筛选
    apiClient.getMaterials().then((res) => {
      if (res.success && res.data) {
        setMaterials(res.data as { code: string; name: string }[]);
      }
    }).catch(() => {});
    // 检测来自创建/编辑页面的成功跳转
    if (searchParams.get('created') === '1') {
      showSuccess('产品创建成功');
    } else if (searchParams.get('updated') === '1') {
      showSuccess('产品更新成功');
    }
  }, [fetchProducts]);

  const handleSort = (field: string) => {
    if (sortBy === field) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
      fetchProducts(0, searchTerm, selectedCategory, field, sortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(field);
      setSortDir('asc');
      fetchProducts(0, searchTerm, selectedCategory, field, 'asc');
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    fetchProducts(0, searchInput, selectedCategory, sortBy, sortDir);
    setSearchTerm(searchInput);
  };

  const handleCategoryChange = (category: string) => {
    setSelectedCategory(category);
    fetchProducts(0, searchTerm, category, sortBy, sortDir);
  };

  const handleReset = () => {
    setSearchTerm('');
    setSearchInput('');
    setSelectedCategory('all');
    setSortBy('createdAt');
    setSortDir('desc');
    fetchProducts(0, '', 'all', 'createdAt', 'desc');
  };

  const handlePageChange = (page: number) => {
    fetchProducts(page, searchTerm, selectedCategory, sortBy, sortDir);
  };

  const showSuccess = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(''), 2000);
  };

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(new Set(products.map(p => p.id!)));
    } else {
      setSelectedIds(new Set());
    }
  };

  const handleSelectOne = (id: number, checked: boolean) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (checked) next.add(id); else next.delete(id);
      return next;
    });
  };

  const handleBatchDelete = async () => {
    setBatchDeleting(true);
    try {
      const ids = Array.from(selectedIds);
      const response = await apiClient.batchDeleteProducts(ids);
      if (response.success) {
        setSelectedIds(new Set());
        fetchProducts(0, searchTerm, selectedCategory, sortBy, sortDir);
        showSuccess(`成功删除 ${ids.length} 个产品`);
      }
    } catch (err) {
      setError('批量删除失败');
      console.error(err);
    } finally {
      setBatchDeleting(false);
    }
  };

  const handleExportCSV = () => {
    const url = apiClient.getExportUrl(searchTerm, selectedCategory);
    window.open(url, '_blank');
  };

  const handleDelete = async (id: number) => {
    try {
      const response = await apiClient.deleteProduct(id);
      if (response.success) {
        setShowDeleteConfirm(null);
        const newPage = products.length === 1 && currentPage > 0 ? currentPage - 1 : currentPage;
        fetchProducts(newPage, searchTerm, selectedCategory, sortBy, sortDir);
        showSuccess('产品删除成功');
      }
    } catch (err) {
      setError('删除产品失败');
      console.error(err);
      // 不关闭弹窗，让用户重试
    }
  };

  const getPageNumbers = () => {
    const pages: (number | string)[] = [];
    const maxVisible = 5;
    const start = Math.max(0, currentPage - Math.floor(maxVisible / 2));
    const end = Math.min(totalPages - 1, start + maxVisible - 1);

    if (start > 0) {
      pages.push(0);
      if (start > 1) pages.push('...');
    }
    for (let i = start; i <= end; i++) pages.push(i);
    if (end < totalPages - 1) {
      if (end < totalPages - 2) pages.push('...');
      pages.push(totalPages - 1);
    }
    return pages;
  };

  const textStyle = { color: 'var(--admin-text)' };
  const textSecondary = { color: 'var(--admin-text-secondary)' };
  const textMuted = { color: 'var(--admin-text-muted)' };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold" style={textStyle}>产品管理</h1>
          <p className="text-sm mt-0.5" style={textMuted}>
            {totalElements > 0 ? `共 ${totalElements} 条` : ''}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={handleExportCSV}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg transition-all duration-300 cursor-pointer"
            style={{ background: 'rgba(16,185,129,0.1)', color: 'var(--admin-emerald)', border: '1px solid rgba(16,185,129,0.2)' }}
            onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(16,185,129,0.2)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(16,185,129,0.1)'; }}
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
            导出CSV
          </button>
          <Link
            href="/admin/products/new"
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-full transition-all duration-300"
            style={{ background: 'linear-gradient(135deg, #06d6f0, #a855f7)', color: '#fff' }}
            onMouseEnter={(e) => { e.currentTarget.style.boxShadow = '0 0 20px rgba(6,214,240,0.3)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.boxShadow = 'none'; }}
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 5v14m-7-7h14" />
            </svg>
            添加产品
          </Link>
        </div>
      </div>

      {/* Batch Delete Bar */}
      {selectedIds.size > 0 && (
        <div className="p-3 rounded-xl flex items-center justify-between"
          style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)' }}>
          <span className="text-sm" style={{ color: '#fca5a5' }}>
            已选 <strong>{selectedIds.size}</strong> 项
          </span>
          <button
            onClick={handleBatchDelete}
            disabled={batchDeleting}
            className="px-4 py-2 text-sm font-medium rounded-lg transition-all duration-300 cursor-pointer"
            style={{ background: 'rgba(239,68,68,0.8)', color: '#fff' }}
            onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(239,68,68,1)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(239,68,68,0.8)'; }}
          >
            {batchDeleting ? '删除中...' : '批量删除'}
          </button>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl text-sm flex items-center gap-2"
          style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)', color: '#fca5a5' }}>
          <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          {error}
        </div>
      )}

      {successMsg && (
        <div className="p-4 rounded-xl text-sm flex items-center gap-2"
          style={{ background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.2)', color: '#6ee7b7' }}>
          <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
          {successMsg}
        </div>
      )}

      {/* Search + Filter */}
      <div className="admin-card p-5">
        <form onSubmit={handleSearch} className="flex flex-col md:flex-row gap-3">
          <div className="flex-1 relative">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={textMuted} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="text"
              placeholder="搜索产品名称、编码..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300"
              style={{
                background: 'var(--admin-bg-hover)',
                border: '1px solid var(--admin-border)',
                color: 'var(--admin-text)',
              }}
              onFocus={(e) => { e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
              onBlur={(e) => { e.currentTarget.style.borderColor = 'var(--admin-border)'; }}
            />
          </div>
          <select
            value={selectedCategory}
            onChange={(e) => handleCategoryChange(e.target.value)}
            className="px-4 py-2.5 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300"
            style={{
              background: 'var(--admin-bg-hover)',
              border: '1px solid var(--admin-border)',
              color: 'var(--admin-text)',
            }}
          >
            <option value="all" style={{ background: '#111118', color: '#f1f1f3' }}>全部分类</option>
            {materials.map((mat) => (
              <option key={mat.code} value={mat.code} style={{ background: '#111118', color: '#f1f1f3' }}>{mat.name}</option>
            ))}
          </select>
          <button
            type="submit"
            className="px-5 py-2.5 text-sm font-medium rounded-lg transition-all duration-300 cursor-pointer"
            style={{ background: 'rgba(6,214,240,0.15)', color: 'var(--admin-cyan)', border: '1px solid rgba(6,214,240,0.2)' }}
            onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(6,214,240,0.25)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(6,214,240,0.15)'; }}
          >
            搜索
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="px-5 py-2.5 text-sm font-medium rounded-lg transition-all duration-300 cursor-pointer"
            style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)', border: '1px solid var(--admin-border)' }}
            onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.05)'; e.currentTarget.style.color = '#f1f1f3'; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = 'var(--admin-bg-hover)'; e.currentTarget.style.color = 'var(--admin-text-secondary)'; }}
          >
            重置
          </button>
        </form>
      </div>

      {/* Table */}
      <div className="admin-card overflow-hidden">
        {loading ? (
          <div className="text-center py-16">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 mx-auto mb-3" style={{ borderColor: 'var(--admin-cyan)', borderBottomColor: 'transparent' }} />
            <p className="text-sm" style={textMuted}>加载中...</p>
          </div>
        ) : products.length === 0 ? (
          <div className="text-center py-16">
            <svg className="w-12 h-12 mx-auto mb-3" style={textMuted} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
            </svg>
            <p className="text-sm mb-3" style={textSecondary}>
              {searchTerm || selectedCategory !== 'all' ? '未找到匹配的产品' : '暂无产品'}
            </p>
            {(searchTerm || selectedCategory !== 'all') ? (
              <button
                onClick={() => {
                  setSearchTerm('');
                  setSearchInput('');
                  setSelectedCategory('all');
                  fetchProducts(0, '', 'all', sortBy, sortDir);
                }}
                className="text-sm transition-colors hover:underline"
                style={{ color: 'var(--admin-cyan)' }}
              >
                清除筛选
              </button>
            ) : (
              <Link href="/admin/products/new" className="text-sm transition-colors hover:underline"
                style={{ color: 'var(--admin-cyan)' }}>
                添加第一个产品
              </Link>
            )}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--admin-border)', background: 'rgba(255,255,255,0.02)' }}>
                    <th className="py-3 px-3 w-10">
                      <input
                        type="checkbox"
                        checked={selectedIds.size === products.length && products.length > 0}
                        onChange={(e) => handleSelectAll(e.target.checked)}
                        className="w-4 h-4 rounded accent-cyan-400 cursor-pointer"
                      />
                    </th>
                    <th className="text-left py-3 px-4 text-xs font-semibold uppercase tracking-wider" style={textMuted}>图片</th>
                    <th className="text-left py-3 px-4 text-xs font-semibold uppercase tracking-wider cursor-pointer select-none" style={textMuted}
                      onClick={() => handleSort('companyCode')}>
                      编码 {sortBy === 'companyCode' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                    </th>
                    <th className="text-left py-3 px-4 text-xs font-semibold uppercase tracking-wider cursor-pointer select-none" style={textMuted}
                      onClick={() => handleSort('nameCn')}>
                      名称 {sortBy === 'nameCn' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                    </th>
                    <th className="text-left py-3 px-4 text-xs font-semibold uppercase tracking-wider" style={textMuted}>系列</th>
                    <th className="text-left py-3 px-4 text-xs font-semibold uppercase tracking-wider" style={textMuted}>材质</th>
                    <th className="text-left py-3 px-4 text-xs font-semibold uppercase tracking-wider" style={textMuted}>状态</th>
                    <th className="text-left py-3 px-4 text-xs font-semibold uppercase tracking-wider cursor-pointer select-none" style={textMuted}
                      onClick={() => handleSort('createdAt')}>
                      创建时间 {sortBy === 'createdAt' ? (sortDir === 'asc' ? '↑' : '↓') : '↓'}
                    </th>
                    <th className="text-right py-3 px-4 text-xs font-semibold uppercase tracking-wider" style={textMuted}>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((product) => (
                    <tr key={product.id}
                      className="transition-colors"
                      style={{ borderBottom: '1px solid var(--admin-border)' }}
                      onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--admin-bg-hover)'; }}
                      onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                    >
                      <td className="py-3 px-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(product.id!)}
                          onChange={(e) => handleSelectOne(product.id!, e.target.checked)}
                          className="w-4 h-4 rounded accent-cyan-400 cursor-pointer"
                        />
                      </td>
                      <td className="py-3 px-4">
                        {(() => {
                          const allImages = product.images && product.images.length > 0
                            ? product.images
                            : (product.imagePath ? [product.imagePath] : []);
                          const thumbUrl = allImages[0];
                          return thumbUrl ? (
                            <div className="relative">
                              <img
                                src={thumbUrl}
                                alt={product.nameCn}
                                className="w-12 h-12 object-cover rounded-lg cursor-pointer hover:opacity-80 transition-opacity"
                                style={{ border: '1px solid var(--admin-border)' }}
                                loading="lazy"
                                onClick={() => setImagePreview({ urls: allImages, index: 0 })}
                              />
                              {allImages.length > 1 && (
                                <span className="absolute -bottom-1 -right-1 text-[10px] font-bold px-1 rounded"
                                  style={{ background: 'var(--admin-cyan)', color: '#000' }}>
                                  {allImages.length}
                                </span>
                              )}
                            </div>
                          ) : (
                        <div className="w-12 h-12 rounded-lg flex items-center justify-center"
                            style={{ background: 'var(--admin-bg-hover)' }}>
                            <svg className="w-5 h-5" style={textMuted} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                            </svg>
                          </div>
                          );
                        })()}
                      </td>
                      <td className="py-3 px-4">
                        <span className="text-sm font-mono" style={textStyle}>{product.companyCode}</span>
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-sm font-medium" style={textStyle}>{product.nameCn}</p>
                        <p className="text-xs" style={textMuted}>{product.nameEn}</p>
                      </td>
                      <td className="py-3 px-4 text-sm" style={textSecondary}>{product.seriesName || '-'}</td>
                      <td className="py-3 px-4 text-sm" style={textSecondary}>{product.materialName || product.material || '-'}</td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium"
                          style={product.status === '正常'
                            ? { background: 'rgba(16,185,129,0.1)', color: 'var(--admin-emerald)', border: '1px solid rgba(16,185,129,0.2)' }
                            : { background: 'rgba(255,255,255,0.04)', color: 'var(--admin-text-muted)', border: '1px solid rgba(255,255,255,0.06)' }
                          }>
                          {product.status === '正常' ? '正常' : '停用'}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1">
                          <Link
                            href={`/admin/products/${product.id}/edit`}
                            className="p-2 rounded-lg transition-colors"
                            style={{ color: 'var(--admin-text-muted)' }}
                            title="编辑"
                            onMouseEnter={(e) => {
                              e.currentTarget.style.background = 'rgba(6,214,240,0.1)';
                              e.currentTarget.style.color = 'var(--admin-cyan)';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.background = 'transparent';
                              e.currentTarget.style.color = 'var(--admin-text-muted)';
                            }}
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                            </svg>
                          </Link>
                          <button
                            onClick={() => setShowDeleteConfirm(product.id!)}
                            className="p-2 rounded-lg transition-colors cursor-pointer"
                            style={{ color: 'var(--admin-text-muted)' }}
                            title="删除"
                            onMouseEnter={(e) => {
                              e.currentTarget.style.background = 'rgba(239,68,68,0.1)';
                              e.currentTarget.style.color = '#ef4444';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.background = 'transparent';
                              e.currentTarget.style.color = 'var(--admin-text-muted)';
                            }}
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between px-6 py-3" style={{ borderTop: '1px solid var(--admin-border)', background: 'rgba(255,255,255,0.01)' }}>
                <span className="text-sm" style={textMuted}>第 {currentPage + 1}/{totalPages} 页</span>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => handlePageChange(currentPage - 1)}
                    disabled={currentPage === 0}
                    className="px-3 py-1.5 text-sm rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                    style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)', border: '1px solid var(--admin-border)' }}
                  >
                    上一页
                  </button>
                  {getPageNumbers().map((page, i) =>
                    typeof page === 'string' ? (
                      <span key={`ellipsis-${i}`} className="px-2 text-sm" style={textMuted}>...</span>
                    ) : (
                      <button
                        key={page}
                        onClick={() => handlePageChange(page)}
                        className="w-9 h-9 text-sm rounded-lg transition-colors cursor-pointer"
                        style={page === currentPage
                          ? { background: 'linear-gradient(135deg, #06d6f0, #a855f7)', color: '#fff' }
                          : { background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)', border: '1px solid var(--admin-border)' }
                        }
                      >
                        {page + 1}
                      </button>
                    )
                  )}
                  <button
                    onClick={() => handlePageChange(currentPage + 1)}
                    disabled={currentPage >= totalPages - 1}
                    className="px-3 py-1.5 text-sm rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                    style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)', border: '1px solid var(--admin-border)' }}
                  >
                    下一页
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Delete Confirm Modal */}
      {showDeleteConfirm !== null && (
        <div className="fixed inset-0 flex items-center justify-center z-50" style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)' }}>
          <div className="rounded-xl p-6 max-w-md w-full mx-4" style={{ background: 'var(--admin-bg-card)', border: '1px solid var(--admin-border)' }}>
            <h3 className="text-lg font-bold mb-2" style={textStyle}>确认删除</h3>
            <p className="text-sm mb-6" style={textSecondary}>确定要删除这个产品吗？此操作无法撤销。</p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setShowDeleteConfirm(null)}
                className="px-4 py-2 text-sm rounded-lg transition-colors cursor-pointer"
                style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}
              >
                取消
              </button>
              <button
                onClick={() => handleDelete(showDeleteConfirm)}
                className="px-4 py-2 text-sm rounded-lg transition-colors cursor-pointer"
                style={{ background: 'rgba(239,68,68,0.8)', color: '#fff' }}
              >
                确认删除
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Image Preview Modal */}
      {imagePreview && (
        <div
          className="fixed inset-0 flex items-center justify-center z-50 p-8"
          style={{ background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(8px)' }}
          onClick={() => setImagePreview(null)}
        >
          <button
            onClick={() => setImagePreview(null)}
            className="absolute top-6 right-6 p-2 rounded-full transition-colors cursor-pointer z-10"
            style={{ background: 'rgba(255,255,255,0.1)', color: '#fff' }}
            onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.2)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.1)'; }}
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
          {imagePreview.urls.length > 1 && (
            <>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setImagePreview(prev => prev ? {
                    ...prev,
                    index: prev.index > 0 ? prev.index - 1 : prev.urls.length - 1
                  } : null);
                }}
                className="absolute left-6 top-1/2 -translate-y-1/2 p-3 rounded-full transition-colors cursor-pointer z-10"
                style={{ background: 'rgba(255,255,255,0.1)', color: '#fff' }}
                onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.25)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.1)'; }}
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setImagePreview(prev => prev ? {
                    ...prev,
                    index: prev.index < prev.urls.length - 1 ? prev.index + 1 : 0
                  } : null);
                }}
                className="absolute right-6 top-1/2 -translate-y-1/2 p-3 rounded-full transition-colors cursor-pointer z-10"
                style={{ background: 'rgba(255,255,255,0.1)', color: '#fff' }}
                onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.25)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.1)'; }}
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </>
          )}
          <div className="text-center" onClick={(e) => e.stopPropagation()}>
            <img
              src={imagePreview.urls[imagePreview.index]}
              alt="预览"
              className="max-w-full max-h-[80vh] object-contain rounded-lg"
            />
            {imagePreview.urls.length > 1 && (
              <p className="text-sm mt-3" style={{ color: 'rgba(255,255,255,0.5)' }}>
                {imagePreview.index + 1} / {imagePreview.urls.length}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
