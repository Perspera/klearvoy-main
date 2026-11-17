'use client';

import { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { apiClient, ContactResponse } from '@/lib/api';
import { useAdminFetch } from '@/lib/useAdminFetch';
import { useFlashMessage } from '@/lib/useFlashMessage';
import { useAdminNarrow } from '@/lib/useAdminNarrow';
import AdminDialog from '@/components/admin/AdminDialog';
import ConfirmDialog from '@/components/admin/ConfirmDialog';
import { AdminPageHead } from '@/components/admin/AdminPageHead';
import { adminDangerText } from '@/lib/admin-theme';
import {
  AdminBanner,
  AdminEmpty,
  AdminPager,
  AdminPill,
  AdminStatusChips,
  AdminViewSeg,
  isAdminControlTarget,
  type AdminListView,
} from '@/components/admin/AdminListChrome';
import { ListLoading } from '@/components/admin/ListState';
import { Download, Envelope, MagnifyingGlass, Trash } from '@/components/icons';

const PAGE_SIZE = 20;

/** 当前页的联系记录形状（取数走 lib/useAdminFetch：effect 里不再直接 setState）。 */
interface ContactsPage {
  contacts: ContactResponse[];
  totalPages: number;
  totalElements: number;
}

/** KV-17：搜索最长列是 email/company 的 varchar(255)。 */
const SEARCH_MAX = 255;

/** 分页取数：此前固定 `getContacts(0, 100)`，第 101 条起在后台静默不可见。 */
async function loadContacts(page: number, filterStatus: string, search?: string): Promise<ContactsPage> {
  // 状态筛选交给服务端（`/api/contacts/status/{status}`），不再对当前页做前端过滤。
  // 「全部」保持两参调用，避免把 undefined 也当成一个筛选条件传下去。
  const r = filterStatus === 'all'
    ? await apiClient.getContacts(page, PAGE_SIZE, undefined, search)
    : await apiClient.getContacts(page, PAGE_SIZE, filterStatus, search);
  if (!r.success || !r.data) throw new Error(r.message || '获取列表失败');
  const d = r.data as { content?: ContactResponse[]; totalPages?: number; totalElements?: number };
  return {
    contacts: d.content && Array.isArray(d.content) ? d.content : [],
    totalPages: d.totalPages ?? 0,
    totalElements: d.totalElements ?? 0,
  };
}

/**
 * 详情弹窗里 `status` 的兜底值。
 *
 * 契约把 `ContactResponse.status` 标成了可空（`contacts.status` 在 `V1__baseline.sql` 里
 * 没有 NOT NULL），但**详情弹窗是一个编辑表单**：下拉框必须有选中项、保存必须给出一个合法值。
 * `null` 只可能来自非正常写入路径，这里按实体（`Contact.java` 的字段初值）的默认状态归一——
 * 不归一的话，`<select value={null}>` 会渲染出一个没有选中项的空白下拉，而保存会送 `null`
 * 过去、被后端 `@Pattern` 直接判 400（一个只在数据异常时才出现的、极难复现的保存失败）。
 */
const STATUS_FALLBACK = 'PENDING';

/** 与 ContactReplyRequest 的 @Size(max = 2000) 一致。列是 text，库里可以比这更长。 */
const REPLY_MAX = 2000;

type ContactTabKey = 'all' | 'PENDING' | 'PROCESSING' | 'COMPLETED';

const CONTACT_TABS: { k: ContactTabKey; l: string }[] = [
  { k: 'all', l: '全部' },
  { k: 'PENDING', l: '待处理' },
  { k: 'PROCESSING', l: '处理中' },
  { k: 'COMPLETED', l: '已完成' },
];

export default function AdminContacts() {
  const searchParams = useSearchParams();
  const narrow = useAdminNarrow();
  const [view, setView] = useState<AdminListView>('table');
  const { message: successMsg, show: showMsg } = useFlashMessage();
  const [selected, setSelected] = useState<ContactResponse | null>(null);
  const [showModal, setShowModal] = useState(false);
  // KV-45：未保存关闭改用站内确认弹窗，不再用 window.confirm。
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const [replyText, setReplyText] = useState('');
  const initialStatus = searchParams.get('status');
  const [filterStatus, setFilterStatus] = useState(
    initialStatus === 'PENDING' || initialStatus === 'PROCESSING' || initialStatus === 'COMPLETED' ? initialStatus : 'all',
  );
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(0);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<number | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkDelete, setBulkDelete] = useState(false);
  // 保存/删除失败写在当前弹窗里。页面横幅在整屏遮罩后面，焦点出不去。
  const [dialogError, setDialogError] = useState('');
  const closeDelete = () => {
    setDeleteTarget(null);
    setDialogError('');
  };
  // 打开详情时的内容快照：点遮罩/按 Esc 关闭前据此判断是否改过。
  const replySnapshotRef = useRef('');
  const statusSnapshotRef = useRef('');

  // 输入停 300ms 再发请求；关键词变化回到第 1 页。
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const { data, loading, error, setError, reload: fetchContacts } = useAdminFetch(
    () => loadContacts(page, filterStatus, debouncedSearch || undefined),
    [page, filterStatus, debouncedSearch],
    '获取列表失败',
  );
  // 各状态的**全局**条数：筛选已经走服务端，当前页里只剩一种状态，没法再用 `contacts.filter` 数。
  // 三个状态各取 size=1 的首页，一次并发拿回 totalElements；失败则该标签不显示数字（而不是显示 0）。
  const { data: statusCounts, reload: reloadCounts } = useAdminFetch(
    async () => {
      const [all, pending, processing, completed] = await Promise.all([
        apiClient.getContacts(0, 1),
        apiClient.getContacts(0, 1, 'PENDING'),
        apiClient.getContacts(0, 1, 'PROCESSING'),
        apiClient.getContacts(0, 1, 'COMPLETED'),
      ]);
      const total = (r: { success: boolean; data?: { totalElements?: number } }) =>
        r.success ? r.data?.totalElements : undefined;
      return {
        all: total(all),
        PENDING: total(pending),
        PROCESSING: total(processing),
        COMPLETED: total(completed),
      };
    },
    [],
    '获取联系统计失败',
  );
  const contacts = data?.contacts ?? [];
  const openParam = searchParams.get('open');
  const [handledOpen, setHandledOpen] = useState<string | null>(null);
  if (openParam && openParam !== handledOpen) {
    const found = contacts.find(item => String(item.id) === openParam);
    if (found) {
      setHandledOpen(openParam);
      setDialogError('');
      setSelected(found);
      setReplyText(found.adminReply || '');
      setShowModal(true);
    }
  }
  const totalPages = data?.totalPages ?? 0;
  const totalElements = data?.totalElements ?? 0;
  const statusCount = (key: ContactTabKey) => (key === 'all' ? statusCounts?.all : statusCounts?.[key]);


  const openDetail = (c: ContactResponse) => {
    setDialogError('');
    setSelected(c);
    setReplyText(c.adminReply || '');
    replySnapshotRef.current = c.adminReply || '';
    statusSnapshotRef.current = c.status ?? STATUS_FALLBACK;
    setShowModal(true);
  };
  useEffect(() => {
    if (!showModal || !selected || selected.status !== 'PENDING') return;
    const id = selected.id;
    let cancelled = false;
    void (async () => {
      try {
        const res = await apiClient.updateContact(id, { status: 'PROCESSING' });
        if (cancelled || !res.success || !res.data) return;
        const updated = res.data;
        setSelected(prev => (prev && prev.id === id ? updated : prev));
        // 自动置 PROCESSING 不是用户编辑：同步快照，否则"什么都没改"也会被当成脏值。
        replySnapshotRef.current = updated.adminReply || '';
        statusSnapshotRef.current = updated.status ?? STATUS_FALLBACK;
        fetchContacts();
        reloadCounts();
      } catch { console.error('Failed to auto-update contact status:', id); }
    })();
    return () => { cancelled = true; };
  }, [showModal, selected, fetchContacts, reloadCounts]);
  const closeDetail = () => {
    if (saving) return;
    // 只有用户真的动过回复或状态才二次确认；自动置 PROCESSING 不算。
    const dirty = replyText !== replySnapshotRef.current
      || (selected?.status ?? STATUS_FALLBACK) !== statusSnapshotRef.current;
    if (dirty) {
      setConfirmDiscardOpen(true);
      return;
    }
    closeDetailNow();
  };
  /** 确认放弃（或本来就没有改动）后真正关闭。 */
  const closeDetailNow = () => {
    setConfirmDiscardOpen(false);
    setShowModal(false);
    setDialogError('');
  };
  const replyTooLong = replyText.length > REPLY_MAX;
  const handleUpdate = async (status: string) => {
    if (!selected || saving) return;
    // maxLength 拦不住已入库的超长回复，也不能拦住绕过属性的写入。超限只留在字段上，不打接口。
    if (replyText.length > REPLY_MAX) return;
    setDialogError('');
    setSaving(true);
    try {
      const res = await apiClient.updateContact(selected.id, { status, adminReply: replyText });
      // 200 + success:false 不能关弹窗：否则用户以为保存成功，实际仍是旧状态。
      if (!res.success) { setDialogError(res.message || '更新失败'); return; }
      fetchContacts(); setShowModal(false); showMsg('更新成功');
      reloadCounts();
    } catch { setDialogError('更新失败'); } finally { setSaving(false); }
  };
  const handleDelete = async (id: number) => {
    // 删除确认已由 AdminDialog 承担（deleteTarget）；这里只负责真正删除。
    setDialogError('');
    try {
      const res = await apiClient.deleteContact(id);
      if (!res.success) { setDialogError(res.message || '删除失败'); return; }
      closeDelete();
      // 删掉当前页最后一条后仍停在本页，就会得到「空列表 + 页码 N」的假空页。
      if (contacts.length <= 1 && page > 0) setPage(page - 1);
      else fetchContacts();
      reloadCounts();
      showMsg('删除成功');
    } catch { setDialogError('删除失败'); }
  };

  const filtered = contacts;
  /** 导出走 blob 下载：`window.open` 带不上 Bearer 头，ADMIN 端点会 401 且没有任何提示。 */
  const handleExport = async () => {
    try {
      // KV-26：导出跟随当前标签页（待处理/处理中/已完成），不再恒为全量。
      const { blob, filename } = await apiClient.downloadContactsCsv(filterStatus);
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
  // `status` 在契约里可空（`contacts.status` 的 DDL 没有 NOT NULL），故这两个纯格式化函数
  // 收 `string | null`：空值走兜底文案与中性色，而不是把 `null` 直接渲染到页面上。
  const stLabel = (s: string | null) => ({ PENDING: '待处理', PROCESSING: '处理中', COMPLETED: '已完成' } as Record<string, string>)[s ?? ''] || (s ?? '—');
  const stTone = (s: string | null): 'on' | 'draft' | 'off' => s === 'PENDING' ? 'draft' : s === 'COMPLETED' ? 'off' : 'on';
  const showTable = !narrow && view === 'table';
  const ss = { color: 'var(--admin-text-secondary)' };
  const sm = { color: 'var(--muted)' };

  const visibleIds = contacts.map(c => c.id);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every(id => selectedIds.has(id));
  const toggleVisible = () => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (allVisibleSelected) visibleIds.forEach(id => next.delete(id));
      else visibleIds.forEach(id => next.add(id));
      return next;
    });
  };
  const toggleOne = (id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const markSelectedDone = async () => {
    const ids = Array.from(selectedIds);
    setSaving(true);
    try {
      await Promise.all(ids.map(id => apiClient.updateContact(id, { status: 'COMPLETED' })));
      setSelectedIds(new Set());
      fetchContacts();
      reloadCounts();
      showMsg('已标为已处理');
    } catch {
      setError('批量更新失败');
    } finally {
      setSaving(false);
    }
  };
  const deleteSelected = async () => {
    const ids = Array.from(selectedIds);
    setDialogError('');
    try {
      for (const id of ids) {
        const res = await apiClient.deleteContact(id);
        if (!res.success) throw new Error(res.message || '删除失败');
      }
      setBulkDelete(false);
      setSelectedIds(new Set());
      fetchContacts();
      reloadCounts();
      showMsg('删除成功');
    } catch {
      setDialogError('删除失败');
    }
  };

  const renderActions = (c: ContactResponse) => (
    <div className="admin-row-actions">
      <button type="button" onClick={() => openDetail(c)} className="admin-row-btn cursor-pointer">查看</button>
      <span className="admin-row-more">
        <button type="button" className="admin-icon-btn cursor-pointer" aria-label="更多">⋯</button>
        <button type="button" onClick={() => { setDialogError(''); setDeleteTarget(c.id); }} className="admin-icon-btn is-danger cursor-pointer" aria-label="删除"><Trash size={16} /></button>
      </span>
    </div>
  );

  return (
    <div>
      {successMsg && <AdminBanner tone="ok">{successMsg}</AdminBanner>}
      {error && <AdminBanner tone="err" onClose={() => setError('')}>{error}</AdminBanner>}

      <AdminPageHead
        eyebrow="运营"
        title="联系"
        count={totalElements}
        meta="单击一行打开详情。待处理的记录打开后会自动进入处理中。"
        actions={<button type="button" onClick={handleExport} className="admin-btn-ghost cursor-pointer text-sm"><Download size={16} />导出 CSV</button>}
      />

      <div className={`admin-paper${selectedIds.size > 0 ? ' is-bulk' : ''}`}>
        <div className="admin-toolbar" role="toolbar" aria-label="联系工具条">
          <div className="admin-search">
            <MagnifyingGlass size={16} />
            <input
              className="search"
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              maxLength={SEARCH_MAX}
              placeholder="搜索姓名、邮箱或公司..."
              aria-label="搜索联系记录"
            />
          </div>
          <AdminStatusChips
            label="状态筛选"
            options={CONTACT_TABS.map(t => ({
              key: t.k,
              label: t.l,
              count: statusCount(t.k) ?? '—',
              pressed: filterStatus === t.k,
              onClick: () => { setFilterStatus(t.k); setPage(0); },
            }))}
          />
          <AdminViewSeg view={view} narrow={narrow} onChange={setView} />
        </div>

        {loading ? <ListLoading rows={6} /> : filtered.length === 0 ? (
          <AdminEmpty icon={<Envelope size={20} />} title={debouncedSearch ? `没有匹配「${debouncedSearch}」的联系记录` : filterStatus === 'all' ? '暂无联系记录' : '该状态下暂无联系记录'} />
        ) : showTable ? (
          <div className="admin-list-table is-openable">
            <table>
              <thead>
                <tr>
                  <th className="admin-chk">
                    <input type="checkbox" aria-label="全选本页" checked={allVisibleSelected} onChange={toggleVisible} />
                  </th>
                  {['公司', '主题', '状态', '时间', '操作'].map(h => (
                    <th key={h} className={h === '操作' ? 'text-end' : undefined}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map(c => (
                  <tr
                    key={c.id}
                    tabIndex={0}
                    onClick={(event) => {
                      if (isAdminControlTarget(event.target)) return;
                      openDetail(c);
                    }}
                    onKeyDown={(event) => {
                      if (isAdminControlTarget(event.target)) return;
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        openDetail(c);
                      }
                    }}
                  >
                    <td className="admin-chk" onClick={event => event.stopPropagation()}>
                      <input type="checkbox" aria-label={`选择 ${c.company || c.name || '询盘'}`} checked={selectedIds.has(c.id)} onChange={() => toggleOne(c.id)} />
                    </td>
                    <td>
                      <span className="block truncate font-semibold">{c.company || c.name || '-'}</span>
                      <span className="block truncate text-xs" style={sm}>{c.company ? (c.name || c.email) : (c.email || '')}</span>
                    </td>
                    <td>{c.subject || '-'}</td>
                    <td><AdminPill tone={stTone(c.status)}>{stLabel(c.status)}</AdminPill></td>
                    <td style={sm}>{c.createdAt ? new Date(c.createdAt).toLocaleDateString('zh-CN') : '-'}</td>
                    <td>{renderActions(c)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="admin-cards">
            {filtered.map(c => (
              <article
                key={c.id}
                className="admin-list-card is-openable"
                tabIndex={0}
                onClick={(event) => {
                  if (isAdminControlTarget(event.target)) return;
                  openDetail(c);
                }}
                onKeyDown={(event) => {
                  if (isAdminControlTarget(event.target)) return;
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    openDetail(c);
                  }
                }}
              >
                <div className="min-w-0">
                  <span className="block truncate font-semibold">{c.name}</span>
                  <span className="mt-1 block truncate text-body-sm" style={sm}>{c.email}</span>
                  <span className="mt-1 block truncate text-body-sm" style={ss}>{c.company || '-'} · {c.subject || '-'}</span>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <AdminPill tone={stTone(c.status)}>{stLabel(c.status)}</AdminPill>
                  {renderActions(c)}
                </div>
              </article>
            ))}
          </div>
        )}

        <AdminPager page={page} totalPages={totalPages} totalElements={totalElements} pageSize={PAGE_SIZE} onPage={setPage} />
        {selectedIds.size > 0 && (
          <div className="admin-bulk is-show" role="region" aria-label="批量操作">
            <span className="admin-bulk-count">已选 {selectedIds.size} 项</span>
            <button type="button" className="admin-btn-ghost cursor-pointer text-sm" disabled={saving} onClick={markSelectedDone}>标为已处理</button>
            <button type="button" className="admin-btn-danger cursor-pointer text-sm" onClick={() => setBulkDelete(true)}>删除</button>
            <button type="button" className="admin-icon-btn cursor-pointer" aria-label="取消选择" onClick={() => setSelectedIds(new Set())}>×</button>
          </div>
        )}
      </div>

      {/* Modal */}
      {showModal && selected && !confirmDiscardOpen && (
        <AdminDialog
          open
          placement="end"
          title={selected.company || selected.name || '联系详情'}
          error={dialogError}
          onClose={closeDetail}
          busy={saving}
          footer={<>
            <span className="hint">回复会记在这条询盘上</span>
            <button type="button" onClick={() => handleUpdate('COMPLETED')} disabled={saving} className="admin-btn-ghost cursor-pointer text-sm disabled:opacity-50">标为已处理</button>
            <button type="button" onClick={() => handleUpdate(selected.status ?? STATUS_FALLBACK)} disabled={saving} className="admin-btn-primary cursor-pointer text-sm disabled:opacity-50">{saving ? '发送中...' : '发送回复'}</button>
          </>}>
            <div className="admin-inquiry">
              <div className="row"><span className="k">状态</span><span><AdminPill tone={stTone(selected.status)}>{stLabel(selected.status)}</AdminPill></span></div>
              <div className="row"><span className="k">联系人</span><span>{selected.name || '-'}</span></div>
              <div className="row"><span className="k">邮箱</span><span>{selected.email || '-'}</span></div>
              <div className="row"><span className="k">主题</span><span>{selected.subject || '-'}</span></div>
              <div className="row">
                <span className="k">改状态</span>
                <select id="contact-status" aria-label="状态" value={selected.status ?? STATUS_FALLBACK} onChange={e => setSelected({ ...selected, status: e.target.value })} className="admin-input cursor-pointer text-sm">
                  <option value="PENDING">待处理</option>
                  <option value="PROCESSING">处理中</option>
                  <option value="COMPLETED">已完成</option>
                </select>
              </div>
            </div>
            <p className="admin-inquiry-body mt-4">{selected.message}</p>
            <div className="mt-4">
              <label htmlFor="admin-reply" className="mb-1 block text-xs" style={sm}>管理员回复</label>
              <textarea id="admin-reply" value={replyText} onChange={e => setReplyText(e.target.value)} rows={4} maxLength={REPLY_MAX} placeholder="输入回复内容…" aria-invalid={replyTooLong || undefined} aria-describedby={replyTooLong ? 'admin-reply-error' : undefined} className="admin-input resize-none text-sm" />
              {replyTooLong && <p id="admin-reply-error" role="alert" className="mt-1 text-xs" style={adminDangerText}>回复内容不能超过 2000 字</p>}
            </div>
        </AdminDialog>
      )}

      <AdminDialog
        open={bulkDelete}
        title="删除询盘"
        error={dialogError}
        onClose={() => { setBulkDelete(false); setDialogError(''); }}
        footer={<>
          <button type="button" onClick={() => setBulkDelete(false)} className="admin-btn-ghost cursor-pointer text-sm">取消</button>
          <button type="button" onClick={deleteSelected} className="admin-btn-danger cursor-pointer">确认删除</button>
        </>}>
        <p className="text-sm" style={ss}>确定删除已选的 {selectedIds.size} 条询盘？删除后无法恢复。</p>
      </AdminDialog>

      <AdminDialog
        open={deleteTarget !== null}
        title="确认删除"
        error={dialogError}
        onClose={closeDelete}
        footer={<>
          <button type="button" onClick={closeDelete} className="admin-btn-ghost cursor-pointer text-sm">取消</button>
          <button type="button" onClick={() => deleteTarget !== null && handleDelete(deleteTarget)} className="admin-btn-danger cursor-pointer">确认删除</button>
        </>}>
        <p className="text-sm" style={ss}>确定要删除这条联系记录吗？删除后无法恢复。</p>
      </AdminDialog>

      <ConfirmDialog
        open={confirmDiscardOpen}
        title="放弃未保存的修改？"
        description="关闭后本次填写的回复与状态变更不会保存。"
        confirmLabel="放弃修改"
        danger
        onConfirm={closeDetailNow}
        onCancel={() => setConfirmDiscardOpen(false)}
      />
    </div>
  );
}
