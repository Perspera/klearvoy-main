'use client';

import { useState, useRef } from 'react';
import { apiClient, ContactResponse } from '@/lib/api';
import { useAdminFetch } from '@/lib/useAdminFetch';
import { useFlashMessage } from '@/lib/useFlashMessage';
import AdminDialog from '@/components/admin/AdminDialog';
import { AdminNarrow, AdminRecordCard, AdminWide, adminCardActionClass } from '@/components/admin/AdminRecordList';

const PAGE_SIZE = 20;

/** 当前页的联系记录形状（取数走 lib/useAdminFetch：effect 里不再直接 setState）。 */
interface ContactsPage {
  contacts: ContactResponse[];
  totalPages: number;
  totalElements: number;
}

/** 分页取数：此前固定 `getContacts(0, 100)`，第 101 条起在后台静默不可见。 */
async function loadContacts(page: number, filterStatus: string): Promise<ContactsPage> {
  // 状态筛选交给服务端（`/api/contacts/status/{status}`），不再对当前页做前端过滤。
  // 「全部」保持两参调用，避免把 undefined 也当成一个筛选条件传下去。
  const r = filterStatus === 'all'
    ? await apiClient.getContacts(page, PAGE_SIZE)
    : await apiClient.getContacts(page, PAGE_SIZE, filterStatus);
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

type ContactTabKey = 'all' | 'PENDING' | 'PROCESSING' | 'COMPLETED';

const CONTACT_TABS: { k: ContactTabKey; l: string }[] = [
  { k: 'all', l: '全部' },
  { k: 'PENDING', l: '待处理' },
  { k: 'PROCESSING', l: '处理中' },
  { k: 'COMPLETED', l: '已完成' },
];

export default function AdminContacts() {
  const { message: successMsg, show: showMsg } = useFlashMessage();
  const [selected, setSelected] = useState<ContactResponse | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [page, setPage] = useState(0);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<number | null>(null);
  // 打开详情时的内容快照：点遮罩/按 Esc 关闭前据此判断是否改过。
  const replySnapshotRef = useRef('');
  const statusSnapshotRef = useRef('');

  const { data, loading, error, setError, reload: fetchContacts } = useAdminFetch(
    () => loadContacts(page, filterStatus),
    [page, filterStatus],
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
  const totalPages = data?.totalPages ?? 0;
  const totalElements = data?.totalElements ?? 0;
  const statusCount = (key: ContactTabKey) => (key === 'all' ? statusCounts?.all : statusCounts?.[key]);


  const openDetail = async (c: ContactResponse) => {
    setSelected(c);
    setReplyText(c.adminReply || '');
    replySnapshotRef.current = c.adminReply || '';
    statusSnapshotRef.current = c.status ?? STATUS_FALLBACK;
    setShowModal(true);
    if (c.status !== 'PENDING') return;
    try {
      const res = await apiClient.updateContact(c.id, { status: 'PROCESSING' });
      // 以服务端返回的最新对象为准。否则弹窗仍持有 PENDING 快照：用户不改状态下拉
      // 直接点保存，会把刚自动置为 PROCESSING 的记录又退回 PENDING。
      const updated = res.success ? res.data : undefined;
      if (updated) {
        setSelected(prev => (prev && prev.id === c.id ? updated : prev));
        // 自动置 PROCESSING 不是用户编辑：同步快照，否则"什么都没改"也会被当成脏值。
        replySnapshotRef.current = updated.adminReply || '';
        statusSnapshotRef.current = updated.status ?? STATUS_FALLBACK;
      }
      fetchContacts();
      reloadCounts();
    } catch { console.error('Failed to auto-update contact status:', c.id); }
  };
  const closeDetail = () => {
    if (saving) return;
    // 只有用户真的动过回复或状态才二次确认；自动置 PROCESSING 不算。
    const dirty = replyText !== replySnapshotRef.current
      || (selected?.status ?? STATUS_FALLBACK) !== statusSnapshotRef.current;
    if (dirty && !confirm('有未保存的修改，确定关闭吗？')) return;
    setShowModal(false);
  };
  const handleUpdate = async (status: string) => {
    if (!selected || saving) return;
    setSaving(true);
    try {
      const res = await apiClient.updateContact(selected.id, { status, adminReply: replyText });
      // 200 + success:false 不能关弹窗：否则用户以为保存成功，实际仍是旧状态。
      if (!res.success) { setError(res.message || '更新失败'); return; }
      fetchContacts(); setShowModal(false); showMsg('更新成功');
      reloadCounts();
    } catch { setError('更新失败'); } finally { setSaving(false); }
  };
  const handleDelete = async (id: number) => {
    // 删除确认已由 AdminDialog 承担（deleteTarget）；这里只负责真正删除。
    try {
      const res = await apiClient.deleteContact(id);
      if (!res.success) { setError(res.message || '删除失败'); return; }
      setDeleteTarget(null);
      // 删掉当前页最后一条后仍停在本页，就会得到「空列表 + 页码 N」的假空页。
      if (contacts.length <= 1 && page > 0) setPage(page - 1);
      else fetchContacts();
      reloadCounts();
      showMsg('删除成功');
    } catch { setError('删除失败'); }
  };

  const filtered = contacts;
  /** 导出走 blob 下载：`window.open` 带不上 Bearer 头，ADMIN 端点会 401 且没有任何提示。 */
  const handleExport = async () => {
    try {
      const { blob, filename } = await apiClient.downloadContactsCsv();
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
  const stColor = (s: string | null) => ({ PENDING: { bg: 'var(--warning-soft)', color: 'var(--warning)' }, PROCESSING: { bg: 'var(--accent-soft)', color: 'var(--accent-deep)' }, COMPLETED: { bg: 'var(--success-soft)', color: 'var(--success)' } } as Record<string, { bg: string; color: string }>)[s ?? ''] || { bg: 'var(--admin-bg-hover)', color: 'var(--admin-text-muted)' };

  const s = { color: 'var(--admin-text)' }, sm = { color: 'var(--admin-text-muted)' }, ss = { color: 'var(--admin-text-secondary)' };

  return (
    <div className="space-y-6">
      <div><h1 className="text-h3 font-bold" style={s}>联系表单管理</h1><p className="text-body-sm mt-1" style={ss}>管理客户提交的联系表单</p></div>
      {successMsg && <div className="p-3 rounded-2xl text-sm" style={{ background: 'var(--admin-green-bg)', color: 'var(--admin-green)' }}>{successMsg}</div>}
      {error && <div className="p-3 rounded-2xl text-sm flex items-center gap-2" style={{ background: 'rgba(239,68,68,0.08)', color: 'var(--danger)' }}>{error} <button onClick={() => setError('')} className="ms-auto text-xs underline cursor-pointer">关闭</button></div>}

      <div className="admin-card p-6">
        <div className="flex gap-2 mb-6 justify-between items-center flex-wrap">
        <div className="flex flex-wrap gap-2">
          {CONTACT_TABS.map(t => <button key={t.k} onClick={() => { setFilterStatus(t.k); setPage(0); }} className="px-4 py-2 text-sm font-medium rounded-2xl transition-colors" style={filterStatus === t.k ? { background: 'var(--ink)', color: '#fff' } : { background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>{t.l}{statusCount(t.k) === undefined ? '' : ` (${statusCount(t.k)})`}</button>)}
        </div>
        <button onClick={handleExport} className="px-4 py-2 text-sm font-medium rounded-2xl transition-colors cursor-pointer" style={{ background: 'var(--admin-green-bg)', color: 'var(--admin-green)' }}>导出CSV</button>
        </div>

        {loading ? <p className="text-sm py-12 text-center" style={sm}>加载中...</p> : filtered.length === 0 ? <p className="text-sm py-12 text-center" style={sm}>{filterStatus === 'all' ? '暂无联系记录' : '该状态下暂无联系记录'}</p> :
          <>
          <AdminWide>
          <div className="overflow-x-auto"><table className="w-full"><thead><tr style={{ borderBottom: '1px solid var(--admin-border)' }}>{['姓名','邮箱','公司','主题','状态','时间','操作'].map(h => <th key={h} className="text-start py-2.5 px-3 text-xs font-semibold uppercase" style={ss}>{h}</th>)}</tr></thead>
            <tbody>{filtered.map(c => { const sc = stColor(c.status); return (
              <tr key={c.id} className={`transition-colors ${c.status === 'PENDING' ? 'bg-[rgba(234,179,8,0.04)] hover:bg-[rgba(234,179,8,0.08)]' : 'hover:bg-[var(--admin-bg-hover)]'}`} style={{ borderBottom: '1px solid var(--admin-border)' }}>
                <td className="py-2.5 px-3 text-sm font-medium" style={s}>{c.name}</td><td className="py-2.5 px-3 text-sm" style={ss}>{c.email}</td><td className="py-2.5 px-3 text-sm" style={ss}>{c.company || '-'}</td><td className="py-2.5 px-3 text-sm" style={ss}>{c.subject || '-'}</td>
                <td className="py-2.5 px-3"><span className="px-2 py-0.5 rounded-full text-xs font-medium" style={sc}>{stLabel(c.status)}</span></td>
                <td className="py-2.5 px-3 text-xs" style={sm}>{c.createdAt ? new Date(c.createdAt).toLocaleDateString('zh-CN') : '-'}</td>
                <td className="py-2.5 px-3"><div className="flex items-center gap-1"><button onClick={() => openDetail(c)} className="px-2.5 py-1 text-xs rounded-2xl cursor-pointer hover:bg-[var(--admin-bg-hover)] hover:text-[var(--admin-text)] text-[var(--admin-text-muted)]">查看</button><button onClick={() => setDeleteTarget(c.id)} className="px-2.5 py-1 text-xs rounded-2xl cursor-pointer hover:bg-[rgba(239,68,68,0.08)] hover:text-[var(--danger)] text-[var(--admin-text-muted)]">删除</button></div></td>
              </tr>
            );})}</tbody>
          </table></div>
          </AdminWide>
          <AdminNarrow>
            {filtered.map(c => {
              const sc = stColor(c.status);
              return (
                <AdminRecordCard
                  key={c.id}
                  title={c.name}
                  subtitle={c.email}
                  badge={<span className="whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium" style={sc}>{stLabel(c.status)}</span>}
                  fields={[
                    { label: '公司', value: c.company || '-' },
                    { label: '主题', value: c.subject || '-' },
                    { label: '时间', value: c.createdAt ? new Date(c.createdAt).toLocaleDateString('zh-CN') : '-' },
                  ]}
                  actions={<>
                    <button type="button" onClick={() => openDetail(c)} className={adminCardActionClass} style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text)' }}>查看</button>
                    <button type="button" onClick={() => setDeleteTarget(c.id)} className={adminCardActionClass} style={{ background: 'rgba(239,68,68,0.1)', color: 'var(--danger)' }}>删除</button>
                  </>}
                />
              );
            })}
          </AdminNarrow>
          </>}
        {totalPages > 1 && (
          <div className="flex items-center justify-between mt-4 pt-3" style={{ borderTop: '1px solid var(--admin-border)' }}>
            <span className="text-sm" style={sm}>第 {page + 1}/{totalPages} 页 · 共 {totalElements} 条</span>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0} className="px-3 py-1.5 text-sm rounded-2xl disabled:opacity-30 cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>上一页</button>
              <button type="button" onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))} disabled={page >= totalPages - 1} className="px-3 py-1.5 text-sm rounded-2xl disabled:opacity-30 cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>下一页</button>
            </div>
          </div>
        )}
      </div>

      {/* Modal */}
      {showModal && selected && (
        <AdminDialog
          open
          title="联系详情"
          onClose={closeDetail}
          busy={saving}
          panelClassName="max-w-2xl"
          footer={<>
            <button type="button" onClick={closeDetail} disabled={saving} className="px-4 py-2 text-sm rounded-2xl cursor-pointer disabled:opacity-50" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>取消</button>
            <button type="button" onClick={() => handleUpdate(selected.status ?? STATUS_FALLBACK)} disabled={saving} className="px-4 py-2 text-sm font-medium rounded-2xl text-white active:scale-[0.98] cursor-pointer disabled:opacity-50" style={{ background: 'var(--ink)' }}>{saving ? '保存中...' : '保存'}</button>
          </>}>
            <div className="grid grid-cols-2 gap-3 mb-4">{(['name','email','phone','company','subject'] as const).map(k => <div key={k}><label className="text-xs block mb-0.5" style={sm}>{({name:'姓名',email:'邮箱',phone:'电话',company:'公司',subject:'主题'} as Record<string, string>)[k]}</label><p className="text-sm" style={s}>{selected[k] || '-'}</p></div>)}<div><label className="text-xs block mb-0.5" style={sm}>提交时间</label><p className="text-sm" style={ss}>{selected.createdAt ? new Date(selected.createdAt).toLocaleString('zh-CN') : '-'}</p></div></div>
            <div className="mb-4"><label className="text-xs block mb-1" style={sm}>留言内容</label><p className="text-sm p-3 rounded-2xl" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>{selected.message}</p></div>
            <div className="mb-4"><label className="text-xs block mb-1" style={sm}>管理员回复</label><textarea value={replyText} onChange={e => setReplyText(e.target.value)} rows={3} className="w-full px-3 py-2.5 rounded-2xl text-sm resize-none" style={{ background: 'var(--admin-bg-hover)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }} /></div>
            <div className="mb-4"><label className="text-xs block mb-1" style={sm}>状态</label><select value={selected.status ?? STATUS_FALLBACK} onChange={e => setSelected({ ...selected, status: e.target.value })} className="px-3 py-2.5 rounded-2xl text-sm" style={{ background: 'var(--admin-bg-hover)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }}><option value="PENDING">待处理</option><option value="PROCESSING">处理中</option><option value="COMPLETED">已完成</option></select></div>
        </AdminDialog>
      )}

      <AdminDialog
        open={deleteTarget !== null}
        title="确认删除"
        onClose={() => setDeleteTarget(null)}
        footer={<>
          <button type="button" onClick={() => setDeleteTarget(null)} className="px-4 py-2 text-sm rounded-2xl cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>取消</button>
          <button type="button" onClick={() => deleteTarget !== null && handleDelete(deleteTarget)} className="px-4 py-2 text-sm rounded-2xl cursor-pointer" style={{ background: 'var(--danger)', color: '#fff' }}>确认删除</button>
        </>}>
        <p className="text-sm" style={ss}>确定要删除这条联系记录吗？删除后无法恢复。</p>
      </AdminDialog>
    </div>
  );
}
