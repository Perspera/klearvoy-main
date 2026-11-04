'use client';

import { useState, useRef, type ReactNode } from 'react';
import { apiClient, type FileResponse } from '@/lib/api';
import { useAdminFetch } from '@/lib/useAdminFetch';
import { useFlashMessage } from '@/lib/useFlashMessage';
import { adminText, adminTextSecondary, adminTextMuted } from '@/lib/admin-theme';

import { InlineError, ListLoading } from '@/components/admin/ListState';
import { AdminNarrow, AdminRecordCard, AdminWide, adminCardActionClass } from '@/components/admin/AdminRecordList';
import { Download, GridView, ListView, MagnifyingGlass, Trash } from '@/components/icons';

const FILE_TYPE_GROUPS: Record<string, string> = {
  image: '图片', video: '视频', document: '文档',
};

function getTypeGroup(mime: string): string {
  if (!mime) return 'other';
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  return 'document';
}

function formatSize(bytes: number): string {
  if (!bytes) return '-';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

const TYPE_ICONS: Record<string, string> = {
  image: '🖼️', video: '🎬', document: '📄',
};

export default function AdminFiles() {
  // 默认 2s；上传/取链接这类需要用户读的长文案按 4s 传（见 setSuccessMsg 的替换点）。
  const { message: successMsg, show: showMsg } = useFlashMessage();
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [markSensitive, setMarkSensitive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const uploadRef = useRef<HTMLInputElement>(null);

  // 取数走 lib/useAdminFetch（OP-12）：页码 / 搜索词 / 类型一变即重新取数，
  // effect 里不再直接 setState，也不需要白条 disable。
  const { data, loading, error, setError, reload: fetchFiles } = useAdminFetch(
    async () => {
      const r = await apiClient.getAllFiles(page, 20, search || undefined, typeFilter || undefined);
      if (!r.success || !r.data) throw new Error(r.message || '获取文件列表失败');
      return { files: r.data.content || [], totalPages: r.data.totalPages || 0 };
    },
    [page, search, typeFilter],
    '获取文件列表失败',
  );
  const files = data?.files ?? [];
  const totalPages = data?.totalPages ?? 0;

  const handleDelete = async (f: FileResponse) => {
    if (!confirm(`确定删除 ${f.originalName}？`)) return;
    try {
      await apiClient.deleteFile(f.id);
      showMsg('文件已删除');
      fetchFiles();
    } catch { setError('删除失败'); }
  };

  /**
   * 下载/打开文件。
   *
   * 公开文件直接用已有的 fileUrl；**敏感文档没有公开地址**（存私有区），必须现取一个
   * 限时预签名链接。所以这里不能像以前那样只判断 fileUrl 是否存在就渲染 `<a>`——
   * 那样敏感文件会连下载入口都没有。
   */
  const handleDownload = async (f: FileResponse) => {
    if (f.fileUrl) {
      window.open(f.fileUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    try {
      const r = await apiClient.getFileDownloadUrl(f.id);
      if (r.success && r.data?.url) {
        window.open(r.data.url, '_blank', 'noopener,noreferrer');
        if (r.data.presigned) {
          const mins = Math.round((r.data.expiresInSeconds ?? 0) / 60);
          showMsg(`已生成限时下载链接（${mins} 分钟内有效）`, 4000);
        }
      } else {
        setError('获取下载链接失败');
      }
    } catch { setError('获取下载链接失败'); }
  };

  /** 敏感文件没有任何可直接访问的地址，取链接是异步的——同一个按钮承载两种语义。 */
  const renderDownloadAction = (f: FileResponse, cls: string, content: ReactNode) => (
    <button onClick={() => handleDownload(f)} title={f.sensitive ? '获取限时下载链接' : '下载'}
      className={`${cls} hover:bg-[var(--admin-bg-hover)] hover:text-[var(--admin-text)]`}>
      {content}
    </button>
  );

  const downloadIcon = (
    <Download size={16} />
  );

  /**
   * 上传文档。勾选"含密钥/凭据"后走后端 sensitive 分支——文件写入私有 bucket，
   * 响应里没有 URL，只能事后用"获取链接"现取。
   */
  const handleUpload = async () => {
    if (!pendingFile) return;
    setUploading(true); setError('');
    try {
      await apiClient.uploadFile(pendingFile, 'document', undefined, undefined, markSensitive);
      showMsg(markSensitive ? '敏感文档已上传（存私有区，仅可生成限时链接）' : '文档已上传', 4000);
      setPendingFile(null);
      setMarkSensitive(false);
      if (uploadRef.current) uploadRef.current.value = '';
      fetchFiles();
    } catch (e) {
      // 后端会把"只有文档类可标记敏感""未配置私有存储"等业务原因放在 message 里，
      // 直接透出比"上传失败"更有用
      setError(e instanceof Error ? e.message : '上传失败');
    } finally { setUploading(false); }
  };

  const s = { color: 'var(--admin-text)' }, sm = { color: 'var(--admin-text-muted)' }, ss = { color: 'var(--admin-text-secondary)' };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-h3 font-bold" style={adminText}>文件库</h1>
        <p className="text-body-sm mt-1" style={adminTextSecondary}>浏览和管理所有上传的文件</p>
      </div>

      {successMsg && <div className="p-3 rounded-2xl text-sm" style={{ background: 'var(--admin-green-bg)', color: 'var(--admin-green)' }}>{successMsg}</div>}
      {error && <InlineError message={error} onClose={() => setError('')} onRetry={() => { setError(''); fetchFiles(); }} />}

      {/* Filters */}
      <div className="admin-card p-4 flex gap-3 flex-wrap items-center">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <MagnifyingGlass size={16} className="absolute start-3 top-1/2 -translate-y-1/2" style={adminTextMuted} />
          <input type="text" value={search} onChange={e => { setSearch(e.target.value); setPage(0); }} placeholder="搜索文件名..." className="w-full ps-10 pe-4 py-2.5 rounded-2xl text-sm" style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }} />
        </div>
        <select value={typeFilter} onChange={e => { setTypeFilter(e.target.value); setPage(0); }}
          className="px-3 py-2.5 rounded-2xl text-sm cursor-pointer"
          style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }}>
          <option value="">全部类型</option>
          {Object.entries(FILE_TYPE_GROUPS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <div className="flex rounded-2xl overflow-hidden" style={{ border: '1px solid var(--admin-border)' }}>
          <button onClick={() => setViewMode('grid')} className="px-3 py-2 cursor-pointer" style={{ background: viewMode === 'grid' ? 'var(--admin-bg-hover)' : 'transparent', color: 'var(--admin-text-secondary)' }}>
            <GridView size={16} />
          </button>
          <button onClick={() => setViewMode('list')} className="px-3 py-2 cursor-pointer" style={{ background: viewMode === 'list' ? 'var(--admin-bg-hover)' : 'transparent', color: 'var(--admin-text-secondary)' }}>
            <ListView size={16} />
          </button>
        </div>
      </div>

      {/* 上传文档（含敏感）。此前文件库只读，"含密钥的文档"这条口径在界面上无从落地。 */}
      <div className="admin-card p-4 flex gap-3 flex-wrap items-center">
        <label className="text-xs font-medium" style={adminTextSecondary}>上传文档</label>
        <input ref={uploadRef} type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt"
          onChange={e => setPendingFile(e.target.files?.[0] ?? null)}
          className="text-xs cursor-pointer" style={sm} />
        <label className="flex items-center gap-1.5 text-xs cursor-pointer" style={adminTextSecondary}>
          <input type="checkbox" checked={markSensitive} onChange={e => setMarkSensitive(e.target.checked)} className="cursor-pointer" />
          含密钥/凭据（存私有区，仅可生成限时链接）
        </label>
        <button onClick={handleUpload} disabled={!pendingFile || uploading}
          className="px-3 py-1.5 text-xs rounded-2xl cursor-pointer disabled:opacity-40"
          style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text)' }}>
          {uploading ? '上传中…' : '上传'}
        </button>
      </div>

      {/* Content */}
      <div className="admin-card overflow-hidden">
        {loading ? <ListLoading rows={6} /> :
         files.length === 0 ? <p className="text-sm py-12 text-center" style={sm}>{search || typeFilter ? '没有匹配的文件' : '暂无文件'}</p> :
        viewMode === 'grid' ? (
          /* Grid view */
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 p-4">
            {files.map(f => {
              const tg = getTypeGroup(f.fileType);
              const isImage = tg === 'image';
              return (
                <div key={f.id} className="group rounded-2xl overflow-hidden transition-all duration-200 border border-[var(--admin-border)] hover:border-[var(--admin-text-muted)]">
                  <div className="relative aspect-square flex items-center justify-center" style={{ background: 'var(--admin-bg-hover)' }}>
                    {isImage && f.fileUrl ? (
                      <img src={f.fileUrl} alt={f.originalName} className="w-full h-full object-cover" loading="lazy" />
                    ) : (
                      <span className="text-3xl">{TYPE_ICONS[tg] || '📁'}</span>
                    )}
                    <div className="absolute inset-0 hidden items-center justify-center gap-2 bg-black/0 opacity-0 transition-colors group-hover:bg-black/20 group-hover:opacity-100 md:flex">
                      {renderDownloadAction(f, 'w-8 h-8 bg-white rounded-full flex items-center justify-center text-[var(--admin-text-muted)] transition-colors cursor-pointer', downloadIcon)}
                      <button onClick={() => handleDelete(f)} className="w-8 h-8 bg-white rounded-full flex items-center justify-center text-red-500 hover:bg-red-50 transition-colors cursor-pointer" title="删除"><Trash size={16} /></button>
                    </div>
                  </div>
                  <div className="p-2.5">
                    <p className="text-xs font-medium truncate mb-1" style={s} title={f.originalName}>{f.originalName}</p>
                    <p className="text-[10px]" style={sm}>{formatSize(f.fileSize)}</p>
                    <div className="mt-2 flex gap-2 md:hidden">
                      {renderDownloadAction(f, adminCardActionClass, f.sensitive ? '获取链接' : '下载')}
                      <button type="button" onClick={() => handleDelete(f)} className={adminCardActionClass} style={{ background: 'rgba(239,68,68,0.1)', color: 'var(--danger)' }}>删除</button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* List view：窄屏改卡片，操作不靠悬停。 */
          <><AdminWide><div className="overflow-x-auto"><table className="w-full"><thead><tr style={{ borderBottom: '1px solid var(--admin-border)' }}>
            {['预览','文件名','类型','大小','业务类型','上传者','时间','操作'].map(h => <th key={h} className="text-start py-2.5 px-3 text-xs font-semibold uppercase" style={adminTextSecondary}>{h}</th>)}
          </tr></thead>
          <tbody>{files.map(f => {
            const tg = getTypeGroup(f.fileType);
            const isImage = tg === 'image';
            return (
            <tr key={f.id} className="transition-colors" style={{ borderBottom: '1px solid var(--admin-border)' }}>
              <td className="py-2 px-3">
                {isImage && f.fileUrl ? <img src={f.fileUrl} alt={f.originalName} className="w-10 h-10 rounded-2xl object-cover" loading="lazy" /> : <div className="w-10 h-10 rounded-2xl flex items-center justify-center text-lg" style={{ background: 'var(--admin-bg-hover)' }}>{TYPE_ICONS[tg] || '📁'}</div>}
              </td>
              <td className="py-2 px-3 text-sm font-medium max-w-[200px] truncate" style={s} title={f.originalName}>
                {f.originalName}
                {f.sensitive && <span className="ms-2 px-1.5 py-0.5 rounded-full text-[10px] align-middle" style={{ background: 'var(--admin-amber-bg)', color: 'var(--admin-amber)' }} title="含密钥/凭据：存私有区，仅可通过限时链接下载">敏感</span>}
              </td>
              <td className="py-2 px-3 text-xs"><span className="px-2 py-0.5 rounded-full text-xs" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>{f.suffix?.toUpperCase() || '-'}</span></td>
              <td className="py-2 px-3 text-xs" style={ss}>{formatSize(f.fileSize)}</td>
              <td className="py-2 px-3 text-xs" style={ss}>{f.businessType || '-'}</td>
              <td className="py-2 px-3 text-xs" style={ss}>{f.uploaderName || '-'}</td>
              <td className="py-2 px-3 text-xs whitespace-nowrap" style={sm}>{new Date(f.createdAt).toLocaleDateString('zh-CN')}</td>
              <td className="py-2 px-3"><div className="flex gap-1">
                {renderDownloadAction(f, 'px-2 py-1 text-xs rounded-2xl cursor-pointer text-[var(--admin-text-muted)]', f.sensitive ? '获取链接' : '下载')}
                <button onClick={() => handleDelete(f)} className="px-2 py-1 text-xs rounded-2xl cursor-pointer hover:bg-[rgba(239,68,68,0.08)] hover:text-[var(--danger)] text-[var(--admin-text-muted)]">删除</button>
              </div></td>
            </tr>
          );})}</tbody></table></div></AdminWide>
          <AdminNarrow>
            {files.map(f => {
              const tg = getTypeGroup(f.fileType);
              const isImage = tg === 'image';
              return (
                <AdminRecordCard
                  key={f.id}
                  media={isImage && f.fileUrl
                    ? <img src={f.fileUrl} alt={f.originalName} className="h-12 w-12 shrink-0 rounded-2xl object-cover" loading="lazy" />
                    : <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-lg" style={{ background: 'var(--admin-bg-hover)' }}>{TYPE_ICONS[tg] || '📁'}</div>}
                  title={f.originalName}
                  subtitle={f.sensitive ? '敏感 · 仅限时链接' : undefined}
                  badge={<span className="whitespace-nowrap rounded-full px-2 py-0.5 text-xs" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>{f.suffix?.toUpperCase() || '-'}</span>}
                  fields={[
                    { label: '大小', value: formatSize(f.fileSize) },
                    { label: '业务类型', value: f.businessType || '-' },
                    { label: '上传者', value: f.uploaderName || '-' },
                    { label: '时间', value: new Date(f.createdAt).toLocaleDateString('zh-CN') },
                  ]}
                  actions={<>
                    {renderDownloadAction(f, adminCardActionClass, f.sensitive ? '获取链接' : '下载')}
                    <button type="button" onClick={() => handleDelete(f)} className={adminCardActionClass} style={{ background: 'rgba(239,68,68,0.1)', color: 'var(--danger)' }}>删除</button>
                  </>}
                />
              );
            })}
          </AdminNarrow></>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex justify-between items-center px-4 py-3" style={{ borderTop: '1px solid var(--admin-border)' }}>
            <span className="text-xs" style={adminTextMuted}>第 {page + 1} / {totalPages} 页</span>
            <div className="flex gap-1">
              <button onClick={() => setPage(Math.max(0, page - 1))} disabled={page === 0}
                className="px-3 py-1.5 text-xs rounded-2xl cursor-pointer disabled:opacity-30" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>上一页</button>
              <button onClick={() => setPage(Math.min(totalPages - 1, page + 1))} disabled={page >= totalPages - 1}
                className="px-3 py-1.5 text-xs rounded-2xl cursor-pointer disabled:opacity-30" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>下一页</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
