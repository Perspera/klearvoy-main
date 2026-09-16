'use client';

import { useState, useEffect } from 'react';
import { apiClient, ContactResponse } from '@/lib/api';

export default function AdminContacts() {
  const [contacts, setContacts] = useState<ContactResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [selected, setSelected] = useState<ContactResponse | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');

  const fetchContacts = async () => {
    setLoading(true); setError('');
    try { const r = await apiClient.getContacts(0, 100); if (r.success && r.data) { const d = r.data as { content?: ContactResponse[] } | ContactResponse[]; setContacts(Array.isArray(d) ? d : d.content && Array.isArray(d.content) ? d.content : []); } } catch { setError('获取列表失败'); }
    finally { setLoading(false); }
  };
  // eslint-disable-next-line react-hooks/set-state-in-effect -- 后台「进入页面即取数」的既有交互（fetch 里会同步 setLoading(true)）；改成编译器友好写法需要把 loading 标志挪进各触发器，属后台批量重构、需登录后台回归，已记入 docx/优化点.md 的 OP-12
  useEffect(() => { fetchContacts(); }, []);

  const showMsg = (m: string) => { setSuccessMsg(m); setTimeout(() => setSuccessMsg(''), 2000); };

  const openDetail = async (c: ContactResponse) => { setSelected(c); setReplyText(c.adminReply || ''); setShowModal(true); if (c.status === 'PENDING') { try { await apiClient.updateContact(c.id, { status: 'PROCESSING' }); fetchContacts(); } catch { console.error('Failed to auto-update contact status:', c.id); } } };
  const handleUpdate = async (status: string) => {
    if (!selected) return;
    try { await apiClient.updateContact(selected.id, { status, adminReply: replyText }); fetchContacts(); setShowModal(false); showMsg('更新成功'); } catch { setError('更新失败'); }
  };
  const handleDelete = async (id: number) => { if (!confirm('确定删除？')) return; try { await apiClient.deleteContact(id); fetchContacts(); showMsg('删除成功'); } catch { setError('删除失败'); } };

  const filtered = filterStatus === 'all' ? contacts : contacts.filter(c => c.status === filterStatus);
  const stLabel = (s: string) => ({ PENDING: '待处理', PROCESSING: '处理中', COMPLETED: '已完成' }[s] || s);
  const stColor = (s: string) => ({ PENDING: { bg: 'rgba(234,179,8,0.08)', color: '#ca8a04' }, PROCESSING: { bg: 'rgba(37,99,235,0.08)', color: '#2563eb' }, COMPLETED: { bg: 'rgba(5,150,105,0.08)', color: '#059669' } }[s] || { bg: 'var(--admin-bg-hover)', color: 'var(--admin-text-muted)' });

  const s = { color: 'var(--admin-text)' }, sm = { color: 'var(--admin-text-muted)' }, ss = { color: 'var(--admin-text-secondary)' };

  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-bold" style={s}>联系表单管理</h1><p className="text-sm mt-0.5" style={sm}>管理客户提交的联系表单</p></div>
      {successMsg && <div className="p-3 rounded-2xl text-sm" style={{ background: 'var(--admin-green-bg)', color: 'var(--admin-green)' }}>{successMsg}</div>}
      {error && <div className="p-3 rounded-2xl text-sm flex items-center gap-2" style={{ background: 'rgba(239,68,68,0.08)', color: '#ef4444' }}>{error} <button onClick={() => setError('')} className="ms-auto text-xs underline cursor-pointer">关闭</button></div>}

      <div className="admin-card p-6">
        <div className="flex gap-2 mb-6 justify-between items-center flex-wrap">
        <div className="flex gap-2">
          {[{ k: 'all', l: '全部' }, { k: 'PENDING', l: '待处理' }, { k: 'COMPLETED', l: '已完成' }].map(t => <button key={t.k} onClick={() => setFilterStatus(t.k)} className="px-4 py-2 text-sm font-medium rounded-2xl transition-colors" style={filterStatus === t.k ? { background: '#18181b', color: '#fff' } : { background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>{t.l} ({t.k === 'all' ? contacts.length : contacts.filter(c => c.status === t.k).length})</button>)}
        </div>
        <button onClick={() => window.open(`${process.env.NEXT_PUBLIC_API_URL || ''}/api/contacts/export`, '_blank')} className="px-4 py-2 text-sm font-medium rounded-2xl transition-colors cursor-pointer" style={{ background: 'var(--admin-green-bg)', color: 'var(--admin-green)' }}>导出CSV</button>
        </div>

        {loading ? <p className="text-sm py-12 text-center" style={sm}>加载中...</p> : filtered.length === 0 ? <p className="text-sm py-12 text-center" style={sm}>暂无联系记录</p> :
          <div className="overflow-x-auto"><table className="w-full"><thead><tr style={{ borderBottom: '1px solid var(--admin-border)' }}>{['姓名','邮箱','公司','主题','状态','时间','操作'].map(h => <th key={h} className="text-start py-2.5 px-3 text-xs font-semibold uppercase" style={sm}>{h}</th>)}</tr></thead>
            <tbody>{filtered.map(c => { const sc = stColor(c.status); return (
              <tr key={c.id} className="transition-colors" style={{ borderBottom: '1px solid var(--admin-border)', background: c.status === 'PENDING' ? 'rgba(234,179,8,0.04)' : 'transparent' }} onMouseEnter={e => { e.currentTarget.style.background = c.status === 'PENDING' ? 'rgba(234,179,8,0.08)' : 'var(--admin-bg-hover)'; }} onMouseLeave={e => { e.currentTarget.style.background = c.status === 'PENDING' ? 'rgba(234,179,8,0.04)' : 'transparent'; }}>
                <td className="py-2.5 px-3 text-sm font-medium" style={s}>{c.name}</td><td className="py-2.5 px-3 text-sm" style={ss}>{c.email}</td><td className="py-2.5 px-3 text-sm" style={ss}>{c.company || '-'}</td><td className="py-2.5 px-3 text-sm" style={ss}>{c.subject || '-'}</td>
                <td className="py-2.5 px-3"><span className="px-2 py-0.5 rounded-full text-xs font-medium" style={sc}>{stLabel(c.status)}</span></td>
                <td className="py-2.5 px-3 text-xs" style={sm}>{new Date(c.createdAt).toLocaleDateString('zh-CN')}</td>
                <td className="py-2.5 px-3"><div className="flex items-center gap-1"><button onClick={() => openDetail(c)} className="px-2.5 py-1 text-xs rounded-2xl cursor-pointer" style={sm} onMouseEnter={e => { e.currentTarget.style.background = 'var(--admin-bg-hover)'; e.currentTarget.style.color = 'var(--admin-text)'; }} onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--admin-text-muted)'; }}>查看</button><button onClick={() => handleDelete(c.id)} className="px-2.5 py-1 text-xs rounded-2xl cursor-pointer" style={sm} onMouseEnter={e => { e.currentTarget.style.background = 'rgba(239,68,68,0.08)'; e.currentTarget.style.color = '#ef4444'; }} onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--admin-text-muted)'; }}>删除</button></div></td>
              </tr>
            );})}</tbody>
          </table></div>}
      </div>

      {/* Modal */}
      {showModal && selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.3)', backdropFilter: 'blur(2px)' }} onClick={() => setShowModal(false)}>
          <div className="admin-card p-6 max-w-2xl w-full max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-4"><h3 className="text-lg font-semibold" style={s}>联系详情</h3><button onClick={() => setShowModal(false)} className="p-1 rounded-2xl cursor-pointer" style={sm}><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg></button></div>
            <div className="grid grid-cols-2 gap-3 mb-4">{['name','email','phone','company','subject'].map(k => <div key={k}><label className="text-xs block mb-0.5" style={sm}>{({name:'姓名',email:'邮箱',phone:'电话',company:'公司',subject:'主题'} as Record<string, string>)[k]}</label><p className="text-sm" style={s}>{(selected as unknown as Record<string, string>)[k] || '-'}</p></div>)}<div><label className="text-xs block mb-0.5" style={sm}>提交时间</label><p className="text-sm" style={ss}>{new Date(selected.createdAt).toLocaleString('zh-CN')}</p></div></div>
            <div className="mb-4"><label className="text-xs block mb-1" style={sm}>留言内容</label><p className="text-sm p-3 rounded-2xl" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>{selected.message}</p></div>
            <div className="mb-4"><label className="text-xs block mb-1" style={sm}>管理员回复</label><textarea value={replyText} onChange={e => setReplyText(e.target.value)} rows={3} className="w-full px-3 py-2.5 rounded-2xl text-sm outline-none resize-none" style={{ background: 'var(--admin-bg-hover)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }} /></div>
            <div className="mb-4"><label className="text-xs block mb-1" style={sm}>状态</label><select value={selected.status} onChange={e => setSelected({ ...selected, status: e.target.value })} className="px-3 py-2.5 rounded-2xl text-sm outline-none" style={{ background: 'var(--admin-bg-hover)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }}><option value="PENDING">待处理</option><option value="PROCESSING">处理中</option><option value="COMPLETED">已完成</option></select></div>
            <div className="flex justify-end gap-3"><button onClick={() => setShowModal(false)} className="px-4 py-2 text-sm rounded-2xl cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>取消</button><button onClick={() => handleUpdate(selected.status)} className="px-4 py-2 text-sm font-medium rounded-2xl text-white active:scale-[0.98] cursor-pointer" style={{ background: '#18181b' }}>保存</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
