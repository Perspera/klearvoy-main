'use client';

import { useState, useEffect, useCallback } from 'react';
import { apiClient } from '@/lib/api';

type DictItem = { id: number; code?: string; name: string; description?: string; version?: number };
type TabKey = 'series' | 'material' | 'install';
const tabs: { key: TabKey; label: string }[] = [{ key: 'series', label: '产品系列' }, { key: 'material', label: '材质' }, { key: 'install', label: '安装方式' }];

const api: Record<TabKey, { list: () => Promise<{ success: boolean; data?: unknown }>; create: (d: Record<string, string>) => Promise<unknown>; update: (id: number, d: Record<string, string | number>) => Promise<unknown>; del: (id: number) => Promise<unknown> }> = {
  series: { list: () => apiClient.getSeries(), create: (d: Record<string, string>) => apiClient.createSeries(d), update: (id: number, d: Record<string, string | number>) => apiClient.updateSeries(id, d), del: (id: number) => apiClient.deleteSeries(id) },
  material: { list: () => apiClient.getMaterials(), create: (d: Record<string, string>) => apiClient.createMaterial(d), update: (id: number, d: Record<string, string | number>) => apiClient.updateMaterial(id, d), del: (id: number) => apiClient.deleteMaterial(id) },
  install: { list: () => apiClient.getInstallationMethods(), create: (d: Record<string, string>) => apiClient.createInstallMethod(d), update: (id: number, d: Record<string, string | number>) => apiClient.updateInstallMethod(id, d), del: (id: number) => apiClient.deleteInstallMethod(id) },
};

export default function AdminDict() {
  const [activeTab, setActiveTab] = useState<TabKey>('series');
  const [items, setItems] = useState<DictItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [editing, setEditing] = useState<DictItem | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ code: '', name: '', description: '' });

  const fetch = useCallback(async () => {
    setLoading(true);
    try { const r = await api[activeTab].list(); if (r.success && Array.isArray(r.data)) setItems(r.data as DictItem[]); } catch { setError('获取数据失败'); }
    finally { setLoading(false); }
  }, [activeTab]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- 后台「进入页面即取数」的既有交互（fetch 里会同步 setLoading(true)）；改成编译器友好写法需要把 loading 标志挪进各触发器，属后台批量重构、需登录后台回归，已记入 docx/优化点.md 的 OP-12
  useEffect(() => { fetch(); }, [fetch]);

  const showMsg = (m: string) => { setSuccessMsg(m); setTimeout(() => setSuccessMsg(''), 2000); };
  const resetForm = () => { setForm({ code: '', name: '', description: '' }); setAdding(false); setEditing(null); };

  const handleCreate = async () => {
    if (!form.name.trim()) return;
    try { await api[activeTab].create(form); resetForm(); fetch(); showMsg('创建成功'); } catch { setError('创建失败'); }
  };
  const handleUpdate = async () => {
    if (!editing || !form.name.trim()) return;
    // 乐观锁（OP-49）：更新必须回传读取时的版本号，否则"两人同时编辑"的后者会静默覆盖前者
    if (editing.version === undefined) { setError('未取得该条目的版本号，请刷新页面后重试'); return; }
    try { const d: Record<string, string | number> = { version: editing.version }; if (form.code) d.code = form.code; d.name = form.name; if (form.description) d.description = form.description; await api[activeTab].update(editing.id, d); resetForm(); fetch(); showMsg('更新成功'); } catch (err) { setError(err instanceof Error ? err.message : '更新失败'); }
  };
  const handleDelete = async (id: number) => { if (!confirm('确定删除？')) return; try { await api[activeTab].del(id); fetch(); showMsg('删除成功'); } catch { setError('删除失败'); } };
  const startEdit = (item: DictItem) => { setEditing(item); setForm({ code: item.code || '', name: item.name, description: item.description || '' }); setAdding(false); };
  const startAdd = () => { resetForm(); setAdding(true); };

  const s = { color: 'var(--admin-text)' }, sm = { color: 'var(--admin-text-muted)' }, ss = { color: 'var(--admin-text-secondary)' };
  const inp = "w-full px-3 py-2.5 rounded-2xl text-sm outline-none border transition-colors";
  const inpStyle = { background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' };

  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-bold" style={s}>字典管理</h1><p className="text-sm mt-0.5" style={sm}>管理系统中的字典数据</p></div>
      {successMsg && <div className="p-3 rounded-2xl text-sm" style={{ background: 'var(--admin-green-bg)', color: 'var(--admin-green)' }}>{successMsg}</div>}
      {error && <div className="p-3 rounded-2xl text-sm flex items-center gap-2" style={{ background: 'rgba(239,68,68,0.08)', color: '#ef4444' }}>{error} <button onClick={() => setError('')} className="ms-auto text-xs underline cursor-pointer">关闭</button></div>}

      <div className="admin-card p-6">
        <div className="flex gap-2 mb-6">{tabs.map(t => <button key={t.key} onClick={() => { setActiveTab(t.key); resetForm(); }} className={`px-4 py-2 text-sm font-medium rounded-2xl transition-colors ${activeTab === t.key ? '' : ''}`} style={activeTab === t.key ? { background: '#18181b', color: '#fff' } : { background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>{t.label}</button>)}</div>

        {/* Add button */}
        {!adding && !editing && <button onClick={startAdd} className="px-4 py-2 text-sm font-medium rounded-2xl text-white mb-4 active:scale-[0.98] cursor-pointer" style={{ background: '#18181b' }}>+ 新增</button>}

        {/* Form */}
        {(adding || editing) && (
          <div className="flex flex-wrap gap-3 mb-6 p-4 rounded-2xl" style={{ background: 'var(--admin-bg-hover)' }}>
            {activeTab !== 'series' && <input type="text" placeholder="编码" value={form.code} onChange={e => setForm({ ...form, code: e.target.value })} className={inp} style={inpStyle} />}
            <input type="text" placeholder="名称" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className={inp} style={inpStyle} />
            {activeTab === 'series' && <input type="text" placeholder="描述(可选)" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} className={inp} style={inpStyle} />}
            <button onClick={editing ? handleUpdate : handleCreate} className="px-4 py-2 text-sm font-medium rounded-2xl text-white cursor-pointer" style={{ background: '#18181b' }}>{editing ? '保存' : '创建'}</button>
            <button onClick={resetForm} className="px-4 py-2 text-sm rounded-2xl cursor-pointer" style={sm}>取消</button>
          </div>
        )}

        {/* Table */}
        {loading ? <p className="text-sm py-8 text-center" style={sm}>加载中...</p> : items.length === 0 ? <p className="text-sm py-8 text-center" style={sm}>暂无数据</p> :
          <table className="w-full"><thead><tr style={{ borderBottom: '1px solid var(--admin-border)' }}>{activeTab !== 'series' && <th className="text-start py-2.5 px-3 text-xs font-semibold uppercase" style={sm}>编码</th>}<th className="text-start py-2.5 px-3 text-xs font-semibold uppercase" style={sm}>名称</th>{activeTab === 'series' && <th className="text-start py-2.5 px-3 text-xs font-semibold uppercase" style={sm}>描述</th>}<th className="text-end py-2.5 px-3 text-xs font-semibold uppercase" style={sm}>操作</th></tr></thead>
            <tbody>{items.map(item => (
              <tr key={item.id} className="transition-colors" style={{ borderBottom: '1px solid var(--admin-border)' }} onMouseEnter={e => { e.currentTarget.style.background = 'var(--admin-bg-hover)'; }} onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
                {activeTab !== 'series' && <td className="py-2.5 px-3 text-sm font-mono" style={s}>{item.code}</td>}
                <td className="py-2.5 px-3 text-sm" style={s}>{item.name}</td>
                {activeTab === 'series' && <td className="py-2.5 px-3 text-sm" style={ss}>{item.description || '-'}</td>}
                <td className="py-2.5 px-3 text-end"><div className="flex justify-end gap-1"><button onClick={() => startEdit(item)} className="px-2.5 py-1 text-xs rounded-2xl cursor-pointer" style={sm} onMouseEnter={e => { e.currentTarget.style.background = 'var(--admin-bg-hover)'; e.currentTarget.style.color = 'var(--admin-text)'; }} onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--admin-text-muted)'; }}>编辑</button><button onClick={() => handleDelete(item.id)} className="px-2.5 py-1 text-xs rounded-2xl cursor-pointer" style={sm} onMouseEnter={e => { e.currentTarget.style.background = 'rgba(239,68,68,0.08)'; e.currentTarget.style.color = '#ef4444'; }} onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--admin-text-muted)'; }}>删除</button></div></td>
              </tr>
            ))}</tbody>
          </table>}
      </div>
    </div>
  );
}
