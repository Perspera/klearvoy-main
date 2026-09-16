'use client';

import { useState, useEffect } from 'react';
import { apiClient } from '@/lib/api';
import { adminText, adminTextSecondary, adminTextMuted } from '@/lib/admin-theme';

interface CaseItem {
  id: number; title: string; titleEn: string; description: string; descriptionEn: string;
  sector: string; image: string; status: string; sortOrder: number; createdAt: string;
  /** 乐观锁版本号（OP-49）：编辑时整对象回传，后端比对不一致即 409 */
  version?: number;
}

const SECTOR_LABELS: Record<string, string> = {
  office: '办公', hotel: '酒店', hospital: '医疗', education: '教育', residential: '住宅', retail: '商业零售',
};

export default function AdminCases() {
  const [cases, setCases] = useState<CaseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [editing, setEditing] = useState<Partial<CaseItem> | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [totalPages, setTotalPages] = useState(0);
  const [page, setPage] = useState(0);

  const fetchData = async () => {
    setLoading(true);
    try {
      const r = await apiClient.getCases(page, 20);
      if (r.success && r.data) { setCases((r.data.content as CaseItem[] | undefined) ?? []); setTotalPages(r.data.totalPages || 0); }
    } catch { setError('获取列表失败'); }
    finally { setLoading(false); }
  };
  // eslint-disable-next-line react-hooks/set-state-in-effect -- 后台「进入页面即取数」的既有交互（fetch 里会同步 setLoading(true)）；改成编译器友好写法需要把 loading 标志挪进各触发器，属后台批量重构、需登录后台回归，已记入 docx/优化点.md 的 OP-12
  useEffect(() => { fetchData(); }, [page]);

  const msg = (m: string) => { setSuccessMsg(m); setTimeout(() => setSuccessMsg(''), 2000); };

  const openNew = () => { setEditing({ title: '', titleEn: '', description: '', descriptionEn: '', sector: 'office', image: '', status: 'PUBLISHED', sortOrder: 0 }); setShowForm(true); };
  const openEdit = (c: CaseItem) => { setEditing({ ...c }); setShowForm(true); };

  const handleSave = async () => {
    if (!editing?.title) { setError('请输入标题'); return; }
    setError('');
    try {
      if (editing.id) {
        await apiClient.updateCase(editing.id, editing);
        msg('更新成功');
      } else {
        await apiClient.createCase(editing);
        msg('创建成功');
      }
      setShowForm(false); fetchData();
    } catch (err) {
      // 409 = 期间已被他人改过，如实显示后端文案（别笼统报"保存失败"）
      setError(err instanceof Error ? err.message : '保存失败');
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('确定删除?')) return;
    try { await apiClient.deleteCase(id); fetchData(); msg('删除成功'); } catch { setError('删除失败'); }
  };

  const s = { color: 'var(--admin-text)' }, sm = { color: 'var(--admin-text-muted)' }, ss = { color: 'var(--admin-text-secondary)' };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div><h1 className="text-2xl font-bold" style={adminText}>案例管理</h1><p className="text-sm mt-0.5" style={adminTextMuted}>管理成功案例和项目展示</p></div>
        <button onClick={openNew} className="px-4 py-2 text-sm font-medium rounded-2xl text-white active:scale-[0.98] cursor-pointer" style={{ background: '#18181b' }}>新建案例</button>
      </div>

      {successMsg && <div className="p-3 rounded-2xl text-sm" style={{ background: 'var(--admin-green-bg)', color: 'var(--admin-green)' }}>{successMsg}</div>}
      {error && <div className="p-3 rounded-2xl text-sm flex items-center gap-2" style={{ background: 'rgba(239,68,68,0.08)', color: '#ef4444' }}>{error}<button onClick={() => setError('')} className="ms-auto text-xs underline cursor-pointer">关闭</button></div>}

      <div className="admin-card overflow-hidden">
        {loading ? <p className="text-sm py-12 text-center" style={sm}>加载中...</p> :
         cases.length === 0 ? <p className="text-sm py-12 text-center" style={sm}>暂无案例，点击“新建案例”创建</p> :
        <div className="overflow-x-auto"><table className="w-full"><thead><tr style={{ borderBottom: '1px solid var(--admin-border)' }}>
          {['图片','标题','行业','状态','排序','创建时间','操作'].map(h => <th key={h} className="text-start py-2.5 px-3 text-xs font-semibold uppercase" style={adminTextMuted}>{h}</th>)}
        </tr></thead>
        <tbody>{cases.map(c => (
          <tr key={c.id} className="transition-colors" style={{ borderBottom: '1px solid var(--admin-border)' }}
            onMouseEnter={e => { e.currentTarget.style.background = 'var(--admin-bg-hover)'; }} onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
            <td className="py-2.5 px-3">{c.image ? <img src={c.image} className="w-10 h-10 rounded-2xl object-cover" /> : <div className="w-10 h-10 rounded-2xl" style={{ background: 'var(--admin-bg-hover)' }} />}</td>
            <td className="py-2.5 px-3 text-sm font-medium" style={s}>{c.title}</td>
            <td className="py-2.5 px-3"><span className="px-2 py-0.5 rounded-full text-xs" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>{SECTOR_LABELS[c.sector] || c.sector}</span></td>
            <td className="py-2.5 px-3"><span className="px-2 py-0.5 rounded-full text-xs font-medium" style={c.status === 'PUBLISHED' ? { background: 'rgba(16,185,129,0.08)', color: '#059669' } : { background: 'rgba(156,163,175,0.15)', color: '#6b7280' }}>{c.status === 'PUBLISHED' ? '已发布' : '草稿'}</span></td>
            <td className="py-2.5 px-3 text-xs" style={ss}>{c.sortOrder}</td>
            <td className="py-2.5 px-3 text-xs" style={sm}>{new Date(c.createdAt).toLocaleDateString('zh-CN')}</td>
            <td className="py-2.5 px-3"><div className="flex gap-1">
              <button onClick={() => openEdit(c)} className="px-2.5 py-1 text-xs rounded-2xl cursor-pointer" style={sm} onMouseEnter={e => { e.currentTarget.style.background = 'var(--admin-bg-hover)'; e.currentTarget.style.color = 'var(--admin-text)'; }} onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--admin-text-muted)'; }}>编辑</button>
              <button onClick={() => handleDelete(c.id)} className="px-2.5 py-1 text-xs rounded-2xl cursor-pointer" style={sm} onMouseEnter={e => { e.currentTarget.style.background = 'rgba(239,68,68,0.08)'; e.currentTarget.style.color = '#ef4444'; }} onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--admin-text-muted)'; }}>删除</button>
            </div></td>
          </tr>
        ))}</tbody></table></div>}
        {totalPages > 1 && <div className="flex justify-between px-4 py-3" style={{ borderTop: '1px solid var(--admin-border)' }}><span className="text-xs" style={sm}>第 {page + 1}/{totalPages} 页</span><div className="flex gap-1"><button onClick={() => setPage(Math.max(0, page - 1))} disabled={page === 0} className="px-3 py-1.5 text-xs rounded-2xl cursor-pointer disabled:opacity-30" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>上一页</button><button onClick={() => setPage(Math.min(totalPages - 1, page + 1))} disabled={page >= totalPages - 1} className="px-3 py-1.5 text-xs rounded-2xl cursor-pointer disabled:opacity-30" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>下一页</button></div></div>}
      </div>

      {/* Form Modal */}
      {showForm && editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.3)', backdropFilter: 'blur(2px)' }} onClick={() => setShowForm(false)}>
          <div className="admin-card p-6 max-w-lg w-full max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-semibold mb-4" style={s}>{editing.id ? '编辑案例' : '新建案例'}</h3>
            <div className="space-y-4">
              <div><label className="text-xs block mb-1" style={sm}>标题(中文) *</label><input value={editing.title || ''} onChange={e => setEditing({...editing, title: e.target.value})} className="w-full px-3 py-2.5 rounded-2xl text-sm outline-none" style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }} /></div>
              <div><label className="text-xs block mb-1" style={sm}>标题(英文)</label><input value={editing.titleEn || ''} onChange={e => setEditing({...editing, titleEn: e.target.value})} className="w-full px-3 py-2.5 rounded-2xl text-sm outline-none" style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }} /></div>
              <div><label className="text-xs block mb-1" style={sm}>描述(中文)</label><textarea value={editing.description || ''} onChange={e => setEditing({...editing, description: e.target.value})} rows={3} className="w-full px-3 py-2.5 rounded-2xl text-sm outline-none resize-none" style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }} /></div>
              <div><label className="text-xs block mb-1" style={sm}>描述(英文)</label><textarea value={editing.descriptionEn || ''} onChange={e => setEditing({...editing, descriptionEn: e.target.value})} rows={3} className="w-full px-3 py-2.5 rounded-2xl text-sm outline-none resize-none" style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }} /></div>
              <div><label className="text-xs block mb-1" style={sm}>行业</label><select value={editing.sector || 'office'} onChange={e => setEditing({...editing, sector: e.target.value})} className="w-full px-3 py-2.5 rounded-2xl text-sm outline-none cursor-pointer" style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }}>{Object.entries(SECTOR_LABELS).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select></div>
              <div><label className="text-xs block mb-1" style={sm}>封面图URL</label><input value={editing.image || ''} onChange={e => setEditing({...editing, image: e.target.value})} className="w-full px-3 py-2.5 rounded-2xl text-sm outline-none" style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }} /></div>
              <div className="flex gap-4">
                <div className="flex-1"><label className="text-xs block mb-1" style={sm}>状态</label><select value={editing.status || 'PUBLISHED'} onChange={e => setEditing({...editing, status: e.target.value})} className="w-full px-3 py-2.5 rounded-2xl text-sm outline-none cursor-pointer" style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }}><option value="PUBLISHED">已发布</option><option value="DRAFT">草稿</option></select></div>
                <div className="flex-1"><label className="text-xs block mb-1" style={sm}>排序</label><input type="number" value={editing.sortOrder ?? 0} onChange={e => setEditing({...editing, sortOrder: parseInt(e.target.value) || 0})} className="w-full px-3 py-2.5 rounded-2xl text-sm outline-none" style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }} /></div>
              </div>
            </div>
            <div className="flex justify-end gap-3 mt-6"><button onClick={() => setShowForm(false)} className="px-4 py-2 text-sm rounded-2xl cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>取消</button><button onClick={handleSave} className="px-4 py-2 text-sm font-medium rounded-2xl text-white cursor-pointer" style={{ background: '#18181b' }}>保存</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
