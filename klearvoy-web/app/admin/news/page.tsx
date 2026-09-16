'use client';

import { useState, useEffect } from 'react';
import { apiClient } from '@/lib/api';
import { adminText, adminTextSecondary, adminTextMuted } from '@/lib/admin-theme';

interface NewsItem {
  id: number; title: string; titleEn: string; summary: string; summaryEn: string;
  content: string; contentEn: string; category: string; image: string;
  status: string; featured: boolean; sortOrder: number; publishedAt: string; createdAt: string;
  /** 乐观锁版本号（OP-49）：编辑时整对象回传，后端比对不一致即 409 */
  version?: number;
}

const CAT_LABELS: Record<string, string> = {
  product: '产品', exhibition: '展会', company: '公司', industry: '行业',
};

export default function AdminNews() {
  const [news, setNews] = useState<NewsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [editing, setEditing] = useState<Partial<NewsItem> | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [totalPages, setTotalPages] = useState(0);
  const [page, setPage] = useState(0);

  const fetchData = async () => {
    setLoading(true);
    try {
      const r = await apiClient.getNews(page, 20);
      if (r.success && r.data) { setNews((r.data.content as NewsItem[] | undefined) ?? []); setTotalPages(r.data.totalPages || 0); }
    } catch { setError('获取列表失败'); }
    finally { setLoading(false); }
  };
  // eslint-disable-next-line react-hooks/set-state-in-effect -- 后台「进入页面即取数」的既有交互（fetch 里会同步 setLoading(true)）；改成编译器友好写法需要把 loading 标志挪进各触发器，属后台批量重构、需登录后台回归，已记入 docx/优化点.md 的 OP-12
  useEffect(() => { fetchData(); }, [page]);

  const msg = (m: string) => { setSuccessMsg(m); setTimeout(() => setSuccessMsg(''), 2000); };

  const openNew = () => { setEditing({ title: '', titleEn: '', summary: '', summaryEn: '', content: '', contentEn: '', category: 'product', image: '', status: 'PUBLISHED', featured: false, sortOrder: 0 }); setShowForm(true); };
  const openEdit = (n: NewsItem) => { setEditing({ ...n }); setShowForm(true); };

  const handleSave = async () => {
    if (!editing?.title) { setError('请输入标题'); return; }
    setError('');
    try {
      if (editing.id) {
        await apiClient.updateNews(editing.id, editing);
        msg('更新成功');
      } else {
        await apiClient.createNews(editing);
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
    try { await apiClient.deleteNews(id); fetchData(); msg('删除成功'); } catch { setError('删除失败'); }
  };

  const s = { color: 'var(--admin-text)' }, sm = { color: 'var(--admin-text-muted)' };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div><h1 className="text-2xl font-bold" style={adminText}>新闻管理</h1><p className="text-sm mt-0.5" style={adminTextMuted}>管理新闻动态文章</p></div>
        <button onClick={openNew} className="px-4 py-2 text-sm font-medium rounded-2xl text-white active:scale-[0.98] cursor-pointer" style={{ background: '#18181b' }}>新建新闻</button>
      </div>

      {successMsg && <div className="p-3 rounded-2xl text-sm" style={{ background: 'var(--admin-green-bg)', color: 'var(--admin-green)' }}>{successMsg}</div>}
      {error && <div className="p-3 rounded-2xl text-sm flex items-center gap-2" style={{ background: 'rgba(239,68,68,0.08)', color: '#ef4444' }}>{error}<button onClick={() => setError('')} className="ms-auto text-xs underline cursor-pointer">关闭</button></div>}

      <div className="admin-card overflow-hidden">
        {loading ? <p className="text-sm py-12 text-center" style={sm}>加载中...</p> :
         news.length === 0 ? <p className="text-sm py-12 text-center" style={sm}>暂无新闻，点击“新建新闻”创建</p> :
        <div className="overflow-x-auto"><table className="w-full"><thead><tr style={{ borderBottom: '1px solid var(--admin-border)' }}>
          {['标题','分类','精选','状态','排序','发布时间','操作'].map(h => <th key={h} className="text-start py-2.5 px-3 text-xs font-semibold uppercase" style={adminTextMuted}>{h}</th>)}
        </tr></thead>
        <tbody>{news.map(n => (
          <tr key={n.id} className="transition-colors" style={{ borderBottom: '1px solid var(--admin-border)' }}
            onMouseEnter={e => { e.currentTarget.style.background = 'var(--admin-bg-hover)'; }} onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
            <td className="py-2.5 px-3 text-sm font-medium" style={s}>{n.title}</td>
            <td className="py-2.5 px-3"><span className="px-2 py-0.5 rounded-full text-xs" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>{CAT_LABELS[n.category] || n.category}</span></td>
            <td className="py-2.5 px-3">{n.featured ? <span className="px-2 py-0.5 rounded-full text-xs font-medium" style={{ background: 'rgba(245,158,11,0.08)', color: '#d97706' }}>精选</span> : <span className="text-xs" style={sm}>-</span>}</td>
            <td className="py-2.5 px-3"><span className="px-2 py-0.5 rounded-full text-xs font-medium" style={n.status === 'PUBLISHED' ? { background: 'rgba(16,185,129,0.08)', color: '#059669' } : { background: 'rgba(156,163,175,0.15)', color: '#6b7280' }}>{n.status === 'PUBLISHED' ? '已发布' : '草稿'}</span></td>
            <td className="py-2.5 px-3 text-xs" style={adminTextSecondary}>{n.sortOrder}</td>
            <td className="py-2.5 px-3 text-xs" style={sm}>{n.publishedAt ? new Date(n.publishedAt).toLocaleDateString('zh-CN') : '-'}</td>
            <td className="py-2.5 px-3"><div className="flex gap-1">
              <button onClick={() => openEdit(n)} className="px-2.5 py-1 text-xs rounded-2xl cursor-pointer" style={sm} onMouseEnter={e => { e.currentTarget.style.background = 'var(--admin-bg-hover)'; e.currentTarget.style.color = 'var(--admin-text)'; }} onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--admin-text-muted)'; }}>编辑</button>
              <button onClick={() => handleDelete(n.id)} className="px-2.5 py-1 text-xs rounded-2xl cursor-pointer" style={sm} onMouseEnter={e => { e.currentTarget.style.background = 'rgba(239,68,68,0.08)'; e.currentTarget.style.color = '#ef4444'; }} onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--admin-text-muted)'; }}>删除</button>
            </div></td>
          </tr>
        ))}</tbody></table></div>}
        {totalPages > 1 && <div className="flex justify-between px-4 py-3" style={{ borderTop: '1px solid var(--admin-border)' }}><span className="text-xs" style={sm}>第 {page + 1}/{totalPages} 页</span><div className="flex gap-1"><button onClick={() => setPage(Math.max(0, page - 1))} disabled={page === 0} className="px-3 py-1.5 text-xs rounded-2xl cursor-pointer disabled:opacity-30" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>上一页</button><button onClick={() => setPage(Math.min(totalPages - 1, page + 1))} disabled={page >= totalPages - 1} className="px-3 py-1.5 text-xs rounded-2xl cursor-pointer disabled:opacity-30" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>下一页</button></div></div>}
      </div>

      {/* Form Modal */}
      {showForm && editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.3)', backdropFilter: 'blur(2px)' }} onClick={() => setShowForm(false)}>
          <div className="admin-card p-6 max-w-2xl w-full max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-semibold mb-4" style={s}>{editing.id ? '编辑新闻' : '新建新闻'}</h3>
            <div className="grid grid-cols-2 gap-4">
              <div><label className="text-xs block mb-1" style={sm}>标题(中文) *</label><input value={editing.title || ''} onChange={e => setEditing({...editing, title: e.target.value})} className="w-full px-3 py-2.5 rounded-2xl text-sm outline-none" style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }} /></div>
              <div><label className="text-xs block mb-1" style={sm}>标题(英文)</label><input value={editing.titleEn || ''} onChange={e => setEditing({...editing, titleEn: e.target.value})} className="w-full px-3 py-2.5 rounded-2xl text-sm outline-none" style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }} /></div>
              <div className="col-span-2"><label className="text-xs block mb-1" style={sm}>摘要(中文)</label><textarea value={editing.summary || ''} onChange={e => setEditing({...editing, summary: e.target.value})} rows={2} className="w-full px-3 py-2.5 rounded-2xl text-sm outline-none resize-none" style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }} /></div>
              <div className="col-span-2"><label className="text-xs block mb-1" style={sm}>内容(中文)</label><textarea value={editing.content || ''} onChange={e => setEditing({...editing, content: e.target.value})} rows={4} className="w-full px-3 py-2.5 rounded-2xl text-sm outline-none resize-none" style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }} /></div>
              <div className="col-span-2"><label className="text-xs block mb-1" style={sm}>内容(英文)</label><textarea value={editing.contentEn || ''} onChange={e => setEditing({...editing, contentEn: e.target.value})} rows={4} className="w-full px-3 py-2.5 rounded-2xl text-sm outline-none resize-none" style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }} /></div>
              <div><label className="text-xs block mb-1" style={sm}>分类</label><select value={editing.category || 'product'} onChange={e => setEditing({...editing, category: e.target.value})} className="w-full px-3 py-2.5 rounded-2xl text-sm outline-none cursor-pointer" style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }}>{Object.entries(CAT_LABELS).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select></div>
              <div><label className="text-xs block mb-1" style={sm}>封面图URL</label><input value={editing.image || ''} onChange={e => setEditing({...editing, image: e.target.value})} className="w-full px-3 py-2.5 rounded-2xl text-sm outline-none" style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }} /></div>
              <div><label className="text-xs block mb-1" style={sm}>状态</label><select value={editing.status || 'PUBLISHED'} onChange={e => setEditing({...editing, status: e.target.value})} className="w-full px-3 py-2.5 rounded-2xl text-sm outline-none cursor-pointer" style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }}><option value="PUBLISHED">已发布</option><option value="DRAFT">草稿</option></select></div>
              <div className="flex gap-3 items-end">
                <label className="flex items-center gap-2 cursor-pointer pb-1"><input type="checkbox" checked={editing.featured || false} onChange={e => setEditing({...editing, featured: e.target.checked})} /><span className="text-sm" style={adminText}>精选</span></label>
              </div>
              <div><label className="text-xs block mb-1" style={sm}>排序</label><input type="number" value={editing.sortOrder ?? 0} onChange={e => setEditing({...editing, sortOrder: parseInt(e.target.value) || 0})} className="w-full px-3 py-2.5 rounded-2xl text-sm outline-none" style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }} /></div>
            </div>
            <div className="flex justify-end gap-3 mt-6"><button onClick={() => setShowForm(false)} className="px-4 py-2 text-sm rounded-2xl cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>取消</button><button onClick={handleSave} className="px-4 py-2 text-sm font-medium rounded-2xl text-white cursor-pointer" style={{ background: '#18181b' }}>保存</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
