'use client';

import { useState } from 'react';
import { apiClient, ContactResponse } from '@/lib/api';
import { useAdminFetch } from '@/lib/useAdminFetch';
import { XMark } from '@/components/icons';

const PAGE_SIZE = 20;

/** 当前页的联系记录形状（取数走 lib/useAdminFetch：effect 里不再直接 setState）。 */
interface ContactsPage {
  contacts: ContactResponse[];
  totalPages: number;
  totalElements: number;
}

/** 分页取数：此前固定 `getContacts(0, 100)`，第 101 条起在后台静默不可见。 */
async function loadContacts(page: number): Promise<ContactsPage> {
  const r = await apiClient.getContacts(page, PAGE_SIZE);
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

export default function AdminContacts() {
  const [successMsg, setSuccessMsg] = useState('');
  const [selected, setSelected] = useState<ContactResponse | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [page, setPage] = useState(0);

  const { data, loading, error, setError, reload: fetchContacts } = useAdminFetch(
    () => loadContacts(page),
    [page],
    '获取列表失败',
  );
  const contacts = data?.contacts ?? [];
  const totalPages = data?.totalPages ?? 0;
  const totalElements = data?.totalElements ?? 0;

  const showMsg = (m: string) => { setSuccessMsg(m); setTimeout(() => setSuccessMsg(''), 2000); };

  const openDetail = async (c: ContactResponse) => {
    setSelected(c);
    setReplyText(c.adminReply || '');
    setShowModal(true);
    if (c.status !== 'PENDING') return;
    try {
      const res = await apiClient.updateContact(c.id, { status: 'PROCESSING' });
      // 以服务端返回的最新对象为准。否则弹窗仍持有 PENDING 快照：用户不改状态下拉
      // 直接点保存，会把刚自动置为 PROCESSING 的记录又退回 PENDING。
      const updated = res.success ? res.data : undefined;
      if (updated) {
        setSelected(prev => (prev && prev.id === c.id ? updated : prev));
      }
      fetchContacts();
    } catch { console.error('Failed to auto-update contact status:', c.id); }
  };
  const handleUpdate = async (status: string) => {
    if (!selected) return;
    try { await apiClient.updateContact(selected.id, { status, adminReply: replyText }); fetchContacts(); setShowModal(false); showMsg('更新成功'); } catch { setError('更新失败'); }
  };
  const handleDelete = async (id: number) => { if (!confirm('确定删除？')) return; try { await apiClient.deleteContact(id); fetchContacts(); showMsg('删除成功'); } catch { setError('删除失败'); } };

  const filtered = filterStatus === 'all' ? contacts : contacts.filter(c => c.status === filterStatus);
  // `status` 在契约里可空（`contacts.status` 的 DDL 没有 NOT NULL），故这两个纯格式化函数
  // 收 `string | null`：空值走兜底文案与中性色，而不是把 `null` 直接渲染到页面上。
  const stLabel = (s: string | null) => ({ PENDING: '待处理', PROCESSING: '处理中', COMPLETED: '已完成' } as Record<string, string>)[s ?? ''] || (s ?? '—');
  const stColor = (s: string | null) => ({ PENDING: { bg: 'rgba(234,179,8,0.08)', color: '#ca8a04' }, PROCESSING: { bg: 'rgba(37,99,235,0.08)', color: '#2563eb' }, COMPLETED: { bg: 'rgba(5,150,105,0.08)', color: '#059669' } } as Record<string, { bg: string; color: string }>)[s ?? ''] || { bg: 'var(--admin-bg-hover)', color: 'var(--admin-text-muted)' };

  const s = { color: 'var(--admin-text)' }, sm = { color: 'var(--admin-text-muted)' }, ss = { color: 'var(--admin-text-secondary)' };

  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-bold" style={s}>联系表单管理</h1><p className="text-sm mt-0.5" style={sm}>管理客户提交的联系表单</p></div>
      {successMsg && <div className="p-3 rounded-2xl text-sm" style={{ background: 'var(--admin-green-bg)', color: 'var(--admin-green)' }}>{successMsg}</div>}
      {error && <div className="p-3 rounded-2xl text-sm flex items-center gap-2" style={{ background: 'rgba(239,68,68,0.08)', color: '#ef4444' }}>{error} <button onClick={() => setError('')} className="ms-auto text-xs underline cursor-pointer">关闭</button></div>}

      <div className="admin-card p-6">
        <div className="flex gap-2 mb-6 justify-between items-center flex-wrap">
        <div className="flex gap-2">
          {[{ k: 'all', l: '全部' }, { k: 'PENDING', l: '待处理' }, { k: 'PROCESSING', l: '处理中' }, { k: 'COMPLETED', l: '已完成' }].map(t => <button key={t.k} onClick={() => setFilterStatus(t.k)} className="px-4 py-2 text-sm font-medium rounded-2xl transition-colors" style={filterStatus === t.k ? { background: '#18181b', color: '#fff' } : { background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>{t.l} ({t.k === 'all' ? totalElements : contacts.filter(c => c.status === t.k).length})</button>)}
        </div>
        <button onClick={() => window.open(`${process.env.NEXT_PUBLIC_API_URL || ''}/api/contacts/export`, '_blank')} className="px-4 py-2 text-sm font-medium rounded-2xl transition-colors cursor-pointer" style={{ background: 'var(--admin-green-bg)', color: 'var(--admin-green)' }}>导出CSV</button>
        </div>

        {loading ? <p className="text-sm py-12 text-center" style={sm}>加载中...</p> : filtered.length === 0 ? <p className="text-sm py-12 text-center" style={sm}>暂无联系记录</p> :
          <div className="overflow-x-auto"><table className="w-full"><thead><tr style={{ borderBottom: '1px solid var(--admin-border)' }}>{['姓名','邮箱','公司','主题','状态','时间','操作'].map(h => <th key={h} className="text-start py-2.5 px-3 text-xs font-semibold uppercase" style={sm}>{h}</th>)}</tr></thead>
            <tbody>{filtered.map(c => { const sc = stColor(c.status); return (
              <tr key={c.id} className={`transition-colors ${c.status === 'PENDING' ? 'bg-[rgba(234,179,8,0.04)] hover:bg-[rgba(234,179,8,0.08)]' : 'hover:bg-[var(--admin-bg-hover)]'}`} style={{ borderBottom: '1px solid var(--admin-border)' }}>
                <td className="py-2.5 px-3 text-sm font-medium" style={s}>{c.name}</td><td className="py-2.5 px-3 text-sm" style={ss}>{c.email}</td><td className="py-2.5 px-3 text-sm" style={ss}>{c.company || '-'}</td><td className="py-2.5 px-3 text-sm" style={ss}>{c.subject || '-'}</td>
                <td className="py-2.5 px-3"><span className="px-2 py-0.5 rounded-full text-xs font-medium" style={sc}>{stLabel(c.status)}</span></td>
                <td className="py-2.5 px-3 text-xs" style={sm}>{c.createdAt ? new Date(c.createdAt).toLocaleDateString('zh-CN') : '-'}</td>
                <td className="py-2.5 px-3"><div className="flex items-center gap-1"><button onClick={() => openDetail(c)} className="px-2.5 py-1 text-xs rounded-2xl cursor-pointer hover:bg-[var(--admin-bg-hover)] hover:text-[var(--admin-text)] text-[var(--admin-text-muted)]">查看</button><button onClick={() => handleDelete(c.id)} className="px-2.5 py-1 text-xs rounded-2xl cursor-pointer hover:bg-[rgba(239,68,68,0.08)] hover:text-[#ef4444] text-[var(--admin-text-muted)]">删除</button></div></td>
              </tr>
            );})}</tbody>
          </table></div>}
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.3)', backdropFilter: 'blur(2px)' }} onClick={() => setShowModal(false)}>
          <div className="admin-card p-6 max-w-2xl w-full max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-4"><h3 className="text-lg font-semibold" style={s}>联系详情</h3><button onClick={() => setShowModal(false)} className="p-1 rounded-2xl cursor-pointer" style={sm}><XMark size={20} /></button></div>
            <div className="grid grid-cols-2 gap-3 mb-4">{(['name','email','phone','company','subject'] as const).map(k => <div key={k}><label className="text-xs block mb-0.5" style={sm}>{({name:'姓名',email:'邮箱',phone:'电话',company:'公司',subject:'主题'} as Record<string, string>)[k]}</label><p className="text-sm" style={s}>{selected[k] || '-'}</p></div>)}<div><label className="text-xs block mb-0.5" style={sm}>提交时间</label><p className="text-sm" style={ss}>{selected.createdAt ? new Date(selected.createdAt).toLocaleString('zh-CN') : '-'}</p></div></div>
            <div className="mb-4"><label className="text-xs block mb-1" style={sm}>留言内容</label><p className="text-sm p-3 rounded-2xl" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>{selected.message}</p></div>
            <div className="mb-4"><label className="text-xs block mb-1" style={sm}>管理员回复</label><textarea value={replyText} onChange={e => setReplyText(e.target.value)} rows={3} className="w-full px-3 py-2.5 rounded-2xl text-sm resize-none" style={{ background: 'var(--admin-bg-hover)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }} /></div>
            <div className="mb-4"><label className="text-xs block mb-1" style={sm}>状态</label><select value={selected.status ?? STATUS_FALLBACK} onChange={e => setSelected({ ...selected, status: e.target.value })} className="px-3 py-2.5 rounded-2xl text-sm" style={{ background: 'var(--admin-bg-hover)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }}><option value="PENDING">待处理</option><option value="PROCESSING">处理中</option><option value="COMPLETED">已完成</option></select></div>
            <div className="flex justify-end gap-3"><button onClick={() => setShowModal(false)} className="px-4 py-2 text-sm rounded-2xl cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>取消</button><button onClick={() => handleUpdate(selected.status ?? STATUS_FALLBACK)} className="px-4 py-2 text-sm font-medium rounded-2xl text-white active:scale-[0.98] cursor-pointer" style={{ background: '#18181b' }}>保存</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
