'use client';

import { useState, useEffect, useCallback } from 'react';
import { apiClient } from '@/lib/api';

type DictItem = { id: number; code?: string; name: string; description?: string };
type TabKey = 'series' | 'material' | 'install';

const tabs: { key: TabKey; label: string }[] = [
  { key: 'series', label: '产品系列' },
  { key: 'material', label: '材质' },
  { key: 'install', label: '安装方式' },
];

export default function AdminDict() {
  const [activeTab, setActiveTab] = useState<TabKey>('series');
  const [items, setItems] = useState<DictItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editItem, setEditItem] = useState<DictItem | null>(null);
  const [formData, setFormData] = useState({ name: '', code: '', description: '' });
  const [submitting, setSubmitting] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);

  const fetchItems = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      let res;
      if (activeTab === 'series') {
        res = await apiClient.getSeries();
      } else if (activeTab === 'material') {
        res = await apiClient.getMaterials();
      } else {
        res = await apiClient.getInstallationMethods();
      }
      if (res.success && res.data) {
        setItems(res.data as unknown as DictItem[]);
      }
    } catch {
      setError('获取数据失败');
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  useEffect(() => { fetchItems(); }, [fetchItems]);

  const showSuccess = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(''), 2000);
  };

  const openAdd = () => {
    setEditItem(null);
    setFormData({ name: '', code: '', description: '' });
    setShowModal(true);
  };

  const openEdit = (item: DictItem) => {
    setEditItem(item);
    setFormData({ name: item.name, code: item.code || '', description: item.description || '' });
    setShowModal(true);
  };

  const handleSave = async () => {
    if (!formData.name.trim()) return;
    if (activeTab !== 'series' && !formData.code.trim()) return;
    setSubmitting(true);
    try {
      let res;
      if (activeTab === 'series') {
        res = editItem
          ? await apiClient.updateSeries(editItem.id, formData)
          : await apiClient.createSeries(formData);
      } else if (activeTab === 'material') {
        res = editItem
          ? await apiClient.updateMaterial(editItem.id, formData)
          : await apiClient.createMaterial(formData);
      } else {
        res = editItem
          ? await apiClient.updateInstallMethod(editItem.id, formData)
          : await apiClient.createInstallMethod(formData);
      }
      if (res.success) {
        setShowModal(false);
        fetchItems();
        showSuccess(editItem ? '更新成功' : '创建成功');
      } else {
        setError(res.message || '操作失败');
      }
    } catch {
      setError('操作失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      let res;
      if (activeTab === 'series') res = await apiClient.deleteSeries(id);
      else if (activeTab === 'material') res = await apiClient.deleteMaterial(id);
      else res = await apiClient.deleteInstallMethod(id);
      if (res.success) {
        setDeleteId(null);
        fetchItems();
        showSuccess('删除成功');
      }
    } catch {
      setError('删除失败');
    }
  };

  const textStyle = { color: 'var(--admin-text)' };
  const textSecondary = { color: 'var(--admin-text-secondary)' };
  const textMuted = { color: 'var(--admin-text-muted)' };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold" style={textStyle}>字典管理</h1>
        <p className="text-sm mt-0.5" style={textMuted}>管理系统基础数据：产品系列、材质、安装方式</p>
      </div>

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

      {/* Tabs */}
      <div className="flex gap-2">
        {tabs.map(t => (
          <button key={t.key} onClick={() => setActiveTab(t.key)}
            className="px-4 py-2 rounded-lg text-sm font-medium transition-all duration-300 cursor-pointer"
            style={activeTab === t.key
              ? { background: 'rgba(6,214,240,0.15)', color: 'var(--admin-cyan)', border: '1px solid rgba(6,214,240,0.3)' }
              : { background: 'var(--admin-bg-hover)', color: 'var(--admin-text-muted)', border: '1px solid transparent' }
            }
          >{t.label}</button>
        ))}
      </div>

      {/* Table */}
      <div className="admin-card overflow-hidden">
        <div className="flex justify-between items-center p-5 pb-0">
          <span className="text-sm" style={textMuted}>共 {items.length} 条</span>
          <button onClick={openAdd}
            className="px-4 py-2 text-sm font-medium rounded-lg transition-all duration-300 cursor-pointer"
            style={{ background: 'linear-gradient(135deg, #06d6f0, #a855f7)', color: '#fff' }}
            onMouseEnter={(e) => { e.currentTarget.style.boxShadow = '0 0 12px rgba(6,214,240,0.3)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.boxShadow = 'none'; }}
          >新增</button>
        </div>
        {loading ? (
          <div className="text-center py-16">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 mx-auto mb-3" style={{ borderColor: 'var(--admin-cyan)', borderBottomColor: 'transparent' }} />
            <p className="text-sm" style={textMuted}>加载中...</p>
          </div>
        ) : (
          <div className="overflow-x-auto p-5 pt-3">
            <table className="w-full">
              <thead>
                <tr style={{ borderBottom: '1px solid var(--admin-border)' }}>
                  {activeTab !== 'series' && <th className="text-left py-3 px-4 text-xs font-semibold uppercase tracking-wider" style={textMuted}>编码</th>}
                  <th className="text-left py-3 px-4 text-xs font-semibold uppercase tracking-wider" style={textMuted}>名称</th>
                  {activeTab === 'series' && <th className="text-left py-3 px-4 text-xs font-semibold uppercase tracking-wider" style={textMuted}>描述</th>}
                  <th className="text-right py-3 px-4 text-xs font-semibold uppercase tracking-wider" style={textMuted}>操作</th>
                </tr>
              </thead>
              <tbody>
                {items.map(item => (
                  <tr key={item.id} className="transition-colors" style={{ borderBottom: '1px solid var(--admin-border)' }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--admin-bg-hover)'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
                    {activeTab !== 'series' && <td className="py-3 px-4 text-sm font-mono" style={textStyle}>{item.code}</td>}
                    <td className="py-3 px-4 text-sm font-medium" style={textStyle}>{item.name}</td>
                    {activeTab === 'series' && <td className="py-3 px-4 text-sm" style={textSecondary}>{item.description || '-'}</td>}
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => openEdit(item)}
                          className="p-2 rounded-lg transition-colors cursor-pointer" style={{ color: 'var(--admin-text-muted)' }} title="编辑"
                          onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(6,214,240,0.1)'; e.currentTarget.style.color = 'var(--admin-cyan)'; }}
                          onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--admin-text-muted)'; }}>
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                          </svg>
                        </button>
                        <button onClick={() => setDeleteId(item.id)}
                          className="p-2 rounded-lg transition-colors cursor-pointer" style={{ color: 'var(--admin-text-muted)' }} title="删除"
                          onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(239,68,68,0.1)'; e.currentTarget.style.color = '#ef4444'; }}
                          onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--admin-text-muted)'; }}>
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
        )}
      </div>

      {/* Add/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 flex items-center justify-center z-50" style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)' }}>
          <div className="rounded-xl p-6 max-w-md w-full mx-4" style={{ background: 'var(--admin-bg-card)', border: '1px solid var(--admin-border)' }}>
            <h3 className="text-lg font-bold mb-4" style={textStyle}>{editItem ? '编辑' : '新增'} {tabs.find(t => t.key === activeTab)?.label}</h3>
            <div className="space-y-4">
              {activeTab !== 'series' && (
                <div>
                  <label className="text-sm font-medium mb-1 block" style={textSecondary}>编码</label>
                  <input type="text" value={formData.code} onChange={(e) => setFormData(p => ({ ...p, code: e.target.value }))}
                    className="w-full px-4 py-2.5 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all"
                    style={{ background: 'var(--admin-bg-hover)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }}
                    onFocus={(e) => { e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
                    onBlur={(e) => { e.currentTarget.style.borderColor = 'var(--admin-border)'; }}
                    placeholder="如: ZA" />
                </div>
              )}
              <div>
                <label className="text-sm font-medium mb-1 block" style={textSecondary}>名称 <span style={{ color: '#f87171' }}>*</span></label>
                <input type="text" value={formData.name} onChange={(e) => setFormData(p => ({ ...p, name: e.target.value }))}
                  className="w-full px-4 py-2.5 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all"
                  style={{ background: 'var(--admin-bg-hover)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }}
                  onFocus={(e) => { e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
                  onBlur={(e) => { e.currentTarget.style.borderColor = 'var(--admin-border)'; }}
                  placeholder="如: 锌合金" />
              </div>
              {activeTab === 'series' && (
                <div>
                  <label className="text-sm font-medium mb-1 block" style={textSecondary}>描述</label>
                  <textarea value={formData.description} onChange={(e) => setFormData(p => ({ ...p, description: e.target.value }))} rows={2}
                    className="w-full px-4 py-2.5 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all resize-none"
                    style={{ background: 'var(--admin-bg-hover)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }}
                    onFocus={(e) => { e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
                    onBlur={(e) => { e.currentTarget.style.borderColor = 'var(--admin-border)'; }} />
                </div>
              )}
            </div>
            <div className="flex justify-end gap-3 mt-6">
              <button onClick={() => setShowModal(false)}
                className="px-4 py-2 text-sm rounded-lg transition-colors cursor-pointer"
                style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>取消</button>
              <button onClick={handleSave} disabled={submitting}
                className="px-4 py-2 text-sm font-medium rounded-lg transition-all cursor-pointer"
                style={{ background: 'linear-gradient(135deg, #06d6f0, #a855f7)', color: '#fff', opacity: submitting ? 0.6 : 1 }}>
                {submitting ? '保存中...' : '保存'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm */}
      {deleteId !== null && (
        <div className="fixed inset-0 flex items-center justify-center z-50" style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)' }}>
          <div className="rounded-xl p-6 max-w-sm w-full mx-4" style={{ background: 'var(--admin-bg-card)', border: '1px solid var(--admin-border)' }}>
            <h3 className="text-lg font-bold mb-2" style={textStyle}>确认删除</h3>
            <p className="text-sm mb-6" style={textSecondary}>确定要删除此项吗？</p>
            <div className="flex justify-end gap-3">
              <button onClick={() => setDeleteId(null)}
                className="px-4 py-2 text-sm rounded-lg transition-colors cursor-pointer"
                style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>取消</button>
              <button onClick={() => handleDelete(deleteId)}
                className="px-4 py-2 text-sm rounded-lg transition-colors cursor-pointer"
                style={{ background: 'rgba(239,68,68,0.8)', color: '#fff' }}>确认删除</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
