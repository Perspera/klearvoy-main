'use client';

import { useEffect, useRef, useState } from 'react';
import { apiClient, type FileResponse } from '@/lib/api';
import { useAdminFetch } from '@/lib/useAdminFetch';
import { useFlashMessage } from '@/lib/useFlashMessage';
import { useAdminNarrow } from '@/lib/useAdminNarrow';
import { adminTextSecondary } from '@/lib/admin-theme';
import { AdminPageHead } from '@/components/admin/AdminPageHead';
import AdminDialog from '@/components/admin/AdminDialog';
import {
  AdminBanner,
  AdminEmpty,
  AdminPager,
  AdminPill,
  AdminViewSeg,
  type AdminListView,
} from '@/components/admin/AdminListChrome';
import { InlineError, ListLoading } from '@/components/admin/ListState';
import { Folder, MagnifyingGlass, Photo, Trash } from '@/components/icons';

/**
 * 筛选项与后端 businessType 等值查询对齐（KV-01）。
 * 这里刻意不用 image/video/document——后端按业务类型存 products/avatar/videos/document，
 * 发 image 只会查到空列表。
 */
const BUSINESS_TYPE_GROUPS: Record<string, string> = {
  products: '产品图', avatar: '头像', videos: '视频', document: '文档',
};

function businessTypeLabel(type?: string | null): string {
  if (!type) return '-';
  return BUSINESS_TYPE_GROUPS[type] ?? type;
}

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

// 与 FileService 文档白名单、MAX_DOC_SIZE 对齐。accept 只是浏览器提示，挡不住改后缀或超大文件。
// 这里只在提交前早失败；空文件、魔数等仍由服务端最终判定。
const DOCUMENT_EXTENSIONS = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt'];
const MAX_DOCUMENT_BYTES = 50 * 1024 * 1024;
const DOCUMENT_ACCEPT = DOCUMENT_EXTENSIONS.map((ext) => `.${ext}`).join(',');

function documentSuffix(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  if (dot < 0) return '';
  return fileName.slice(dot + 1).toLowerCase();
}

function documentUploadBlockReason(file: File): string | null {
  const suffix = documentSuffix(file.name);
  if (!DOCUMENT_EXTENSIONS.includes(suffix)) {
    return `不支持的文件类型: ${suffix}，支持类型: ${DOCUMENT_EXTENSIONS.join(', ')}`;
  }
  if (file.size > MAX_DOCUMENT_BYTES) {
    return '文件大小超过限制，最大允许 50MB';
  }
  return null;
}

export default function AdminFiles() {
  const narrow = useAdminNarrow();
  // 默认 2s；上传/取链接这类需要用户读的长文案按 4s 传（见 setSuccessMsg 的替换点）。
  const { message: successMsg, show: showMsg } = useFlashMessage();
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [view, setView] = useState<AdminListView>('cards');
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [markSensitive, setMarkSensitive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<FileResponse | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const uploadRef = useRef<HTMLInputElement>(null);

  // 输入停 300ms 再发请求，新关键词回到第 1 页。每个按键都放进 useAdminFetch
  // 的依赖会立刻 setLoading，列表被骨架换掉。setState 在定时器回调里，无需 disable。
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  // 取数走 lib/useAdminFetch（OP-12）：页码 / 防抖后的搜索词 / 类型一变即重新取数，
  // effect 里不再直接 setState，也不需要白条 disable。
  const { data, loading, error, setError, reload: fetchFiles } = useAdminFetch(
    async () => {
      const r = await apiClient.getAllFiles(page, 20, debouncedSearch || undefined, typeFilter || undefined);
      if (!r.success || !r.data) throw new Error(r.message || '获取文件列表失败');
      return {
        files: r.data.content || [],
        totalPages: r.data.totalPages || 0,
        totalElements: r.data.totalElements ?? (r.data.content?.length ?? 0),
      };
    },
    [page, debouncedSearch, typeFilter],
    '获取文件列表失败',
  );
  const files = data?.files ?? [];
  const totalPages = data?.totalPages ?? 0;
  const totalElements = data?.totalElements ?? 0;

  const openDelete = (f: FileResponse) => {
    setDeleteError('');
    setPendingDelete(f);
  };
  const closeDelete = () => {
    setPendingDelete(null);
    setDeleteError('');
  };

  const handleDelete = async () => {
    if (!pendingDelete) return;
    try {
      await apiClient.deleteFile(pendingDelete.id);
      showMsg('文件已删除');
      closeDelete();
      // 删掉当前页最后一条后仍停在本页，就会得到「空列表 + 页码 N」的假空页。
      // 当前页只剩这 1 条且不是第一页时退回上一页（page 变化会触发 refetch）；否则原地刷新。
      if (files.length <= 1 && page > 0) setPage(page - 1);
      else fetchFiles();
    } catch {
      // KV-11：失败留在确认框内，页面横幅在遮罩后面看不见。
      setDeleteError('删除失败');
    }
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
    // KV-42：必须先同步开窗再 await —— 预签名慢时用户手势已过期，浏览器会拦截新标签页。
    // 用 about:blank 占位，拿到 URL 后再导航；opener 置空，保持 noopener 的安全属性。
    const pendingWindow = window.open('about:blank', '_blank');
    if (pendingWindow) pendingWindow.opener = null;
    try {
      const r = await apiClient.getFileDownloadUrl(f.id);
      if (r.success && r.data?.url) {
        if (pendingWindow && !pendingWindow.closed) {
          pendingWindow.location.href = r.data.url;
        } else {
          setError('浏览器拦截了新标签页，请允许本站弹窗后重试');
          return;
        }
        if (r.data.presigned) {
          const mins = Math.round((r.data.expiresInSeconds ?? 0) / 60);
          showMsg(`已生成限时下载链接（${mins} 分钟内有效）`, 4000);
        }
      } else {
        if (pendingWindow && !pendingWindow.closed) pendingWindow.close();
        setError('获取下载链接失败');
      }
    } catch {
      if (pendingWindow && !pendingWindow.closed) pendingWindow.close();
      setError('获取下载链接失败');
    }
  };

  /**
   * 上传文档。勾选"含密钥/凭据"后走后端 sensitive 分支——文件写入私有 bucket，
   * 响应里没有 URL，只能事后用"获取链接"现取。
   */
  const handleUpload = async () => {
    if (!pendingFile) return;
    const blocked = documentUploadBlockReason(pendingFile);
    if (blocked) {
      setError(blocked);
      return;
    }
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

  const showTable = !narrow && view === 'table';
  const sm = { color: 'var(--muted)' };

  const fileActions = (f: FileResponse) => (
    <div className="admin-row-actions">
      <button type="button" onClick={() => handleDownload(f)} className="admin-row-btn cursor-pointer" title={f.sensitive ? '获取限时下载链接' : '下载'}>
        {f.sensitive ? '获取链接' : '下载'}
      </button>
      <span className="admin-row-more">
        <button type="button" onClick={() => openDelete(f)} className="admin-icon-btn is-danger cursor-pointer" aria-label="删除"><Trash size={16} /></button>
      </span>
    </div>
  );

  const preview = (f: FileResponse) => {
    if (getTypeGroup(f.fileType) === 'image' && f.fileUrl) {
      return <img src={f.fileUrl} alt={f.originalName} className="admin-thumb" loading="lazy" />;
    }
    return <span className="admin-thumb flex items-center justify-center"><Photo size={16} /></span>;
  };

  return (
    <div>
      {successMsg && <AdminBanner tone="ok">{successMsg}</AdminBanner>}
      {error && <InlineError message={error} onClose={() => setError('')} onRetry={() => { setError(''); fetchFiles(); }} />}

      <AdminPageHead
        eyebrow="内容"
        title="文件"
        count={data ? totalElements : undefined}
        meta="图片、视频和文档。敏感文档只生成限时链接。"
      />

      <div className="admin-paper">
        <div className="admin-toolbar" role="toolbar" aria-label="文件工具条">
          <div className="admin-search">
            <MagnifyingGlass size={16} />
            <input
              className="search"
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              maxLength={500}
              placeholder="搜索文件名..."
              aria-label="搜索文件"
            />
          </div>
          <select
            className="admin-sort cursor-pointer text-sm"
            aria-label="业务类型"
            value={typeFilter}
            onChange={e => { setTypeFilter(e.target.value); setPage(0); }}
          >
            <option value="">全部类型</option>
            {Object.entries(BUSINESS_TYPE_GROUPS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <span className="flex-1" />
          <AdminViewSeg view={view} narrow={narrow} onChange={setView} />
        </div>

        <div className="admin-toolbar" aria-label="上传文档">
          <label htmlFor="file-upload" className="text-xs font-medium" style={adminTextSecondary}>上传文档</label>
          <input id="file-upload" ref={uploadRef} type="file" accept={DOCUMENT_ACCEPT}
            onChange={e => setPendingFile(e.target.files?.[0] ?? null)}
            className="cursor-pointer text-xs" style={sm} />
          <label className="flex cursor-pointer items-center gap-1.5 text-xs" style={adminTextSecondary}>
            <input className="admin-check" type="checkbox" checked={markSensitive} onChange={e => setMarkSensitive(e.target.checked)} />
            含密钥/凭据（存私有区，仅可生成限时链接）
          </label>
          <button type="button" onClick={handleUpload} disabled={!pendingFile || uploading} className="admin-btn-primary cursor-pointer text-sm disabled:opacity-40">
            {uploading ? '上传中…' : '上传'}
          </button>
        </div>

        {loading ? <ListLoading rows={6} /> : files.length === 0 ? (
          <AdminEmpty icon={<Folder size={20} />} title={debouncedSearch || typeFilter ? '没有匹配的文件' : '暂无文件'} />
        ) : showTable ? (
          <div className="admin-list-table">
            <table>
              <thead>
                <tr>
                  {['预览', '文件名', '类型', '大小', '业务类型', '上传者', '时间', '操作'].map(h => (
                    <th key={h} className={h === '操作' ? 'text-end' : undefined}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {files.map(f => (
                  <tr key={f.id}>
                    <td>{preview(f)}</td>
                    <td>
                      <span className="font-semibold" title={f.originalName}>{f.originalName}</span>
                      {f.sensitive ? <span className="ms-2"><AdminPill tone="danger">敏感</AdminPill></span> : null}
                    </td>
                    <td>{f.suffix?.toUpperCase() || '-'}</td>
                    <td>{formatSize(f.fileSize)}</td>
                    <td>{businessTypeLabel(f.businessType)}</td>
                    <td>{f.uploaderName || '-'}</td>
                    <td style={sm}>{new Date(f.createdAt).toLocaleDateString('zh-CN')}</td>
                    <td>{fileActions(f)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="admin-cards">
            {files.map(f => (
              <article key={f.id} className="admin-list-card">
                <div className="flex min-w-0 items-center gap-3">
                  {preview(f)}
                  <div className="min-w-0">
                    <span className="block truncate font-semibold" title={f.originalName}>{f.originalName}</span>
                    <span className="mt-1 block truncate text-body-sm" style={sm}>{formatSize(f.fileSize)} · {businessTypeLabel(f.businessType)} · {f.uploaderName || '-'}</span>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-2">
                  {f.sensitive ? <AdminPill tone="danger">敏感</AdminPill> : <AdminPill tone="off">{f.suffix?.toUpperCase() || '文件'}</AdminPill>}
                  {fileActions(f)}
                </div>
              </article>
            ))}
          </div>
        )}

        <AdminPager page={page} totalPages={totalPages} totalElements={totalElements} pageSize={20} onPage={setPage} />
      </div>

      <AdminDialog
        open={pendingDelete !== null}
        title="删除文件"
        onClose={closeDelete}
        error={deleteError}
        footer={
          <>
            <button type="button" onClick={closeDelete} className="admin-btn-ghost cursor-pointer text-sm">取消</button>
            <button type="button" onClick={handleDelete} className="admin-btn-danger cursor-pointer text-sm">确认删除</button>
          </>
        }>
        <p className="text-sm" style={{ color: 'var(--muted)' }}>
          确定删除 <span className="font-medium" style={{ color: 'var(--ink)' }}>{pendingDelete?.originalName}</span>？删除后无法从文件库恢复；若仍被产品图引用，后端会拒绝并说明引用数量。
        </p>
      </AdminDialog>
    </div>
  );
}
