'use client';

import { useState, useEffect } from 'react';
import { apiClient, ContactResponse } from '@/lib/api';

export default function AdminContacts() {
  const [contacts, setContacts] = useState<ContactResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedContact, setSelectedContact] = useState<ContactResponse | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');

  useEffect(() => {
    fetchContacts();
  }, []);

  const fetchContacts = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await apiClient.getContacts(0, 100);
      if (response.success && response.data) {
        const pageData = response.data as any;
        if (pageData.content && Array.isArray(pageData.content)) {
          setContacts(pageData.content);
        } else if (Array.isArray(pageData)) {
          setContacts(pageData);
        } else {
          setContacts([]);
        }
      }
    } catch (err) {
      setError('获取联系表单列表失败');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleViewContact = (contact: ContactResponse) => {
    setSelectedContact(contact);
    setReplyText(contact.adminReply || '');
    setShowModal(true);
  };

  const handleUpdateStatus = async (status: string) => {
    if (!selectedContact) return;

    try {
      const response = await apiClient.updateContact(selectedContact.id, {
        status,
        adminReply: replyText,
      });
      if (response.success) {
        fetchContacts();
        setShowModal(false);
      }
    } catch (err) {
      setError('更新状态失败');
      console.error(err);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('确定要删除这条联系记录吗？')) return;

    try {
      const response = await apiClient.deleteContact(id);
      if (response.success) {
        fetchContacts();
      }
    } catch (err) {
      setError('删除失败');
      console.error(err);
    }
  };

  const filteredContacts = filterStatus === 'all'
    ? contacts
    : contacts.filter(c => c.status === filterStatus);

  const getStatusLabel = (status: string) => {
    const labels: Record<string, string> = {
      'PENDING': '待处理',
      'PROCESSING': '处理中',
      'COMPLETED': '已完成',
    };
    return labels[status] || status;
  };

  const getStatusStyle = (status: string) => {
    const styles: Record<string, Record<string, string>> = {
      'PENDING': { background: 'rgba(234,179,8,0.1)', color: '#eab308', border: '1px solid rgba(234,179,8,0.2)' },
      'PROCESSING': { background: 'rgba(6,214,240,0.1)', color: '#06d6f0', border: '1px solid rgba(6,214,240,0.2)' },
      'COMPLETED': { background: 'rgba(16,185,129,0.1)', color: '#10b981', border: '1px solid rgba(16,185,129,0.2)' },
    };
    return styles[status] || { background: 'rgba(255,255,255,0.04)', color: '#8b8b96', border: '1px solid rgba(255,255,255,0.06)' };
  };

  const textStyle = { color: 'var(--admin-text)' };
  const textSecondary = { color: 'var(--admin-text-secondary)' };
  const textMuted = { color: 'var(--admin-text-muted)' };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold" style={textStyle}>联系表单管理</h1>
        <p className="text-sm mt-0.5" style={textMuted}>管理客户提交的联系表单</p>
      </div>

      {error && (
        <div className="p-4 rounded-xl text-sm flex items-center gap-2"
          style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)', color: '#fca5a5' }}>
          {error}
        </div>
      )}

      <div className="admin-card p-6">
        {/* Filter tabs */}
        <div className="flex gap-2 mb-6">
          {[
            { key: 'all', label: '全部', color: '#06d6f0' },
            { key: 'PENDING', label: '待处理', color: '#eab308' },
            { key: 'COMPLETED', label: '已完成', color: '#10b981' },
          ].map((tab) => {
            const count = tab.key === 'all'
              ? contacts.length
              : contacts.filter(c => c.status === tab.key).length;
            const isActive = filterStatus === tab.key;
            return (
              <button
                key={tab.key}
                onClick={() => setFilterStatus(tab.key)}
                className="px-4 py-2 rounded-lg text-sm font-medium transition-all duration-300 cursor-pointer"
                style={isActive
                  ? { background: `rgba(${tab.color === '#06d6f0' ? '6,214,240' : tab.color === '#eab308' ? '234,179,8' : '16,185,129'},0.15)`, color: tab.color, border: `1px solid rgba(${tab.color === '#06d6f0' ? '6,214,240' : tab.color === '#eab308' ? '234,179,8' : '16,185,129'},0.3)` }
                  : { background: 'var(--admin-bg-hover)', color: 'var(--admin-text-muted)', border: '1px solid transparent' }
                }
              >
                {tab.label} ({count})
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="text-center py-12">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 mx-auto mb-4" style={{ borderColor: 'var(--admin-cyan)', borderBottomColor: 'transparent' }} />
            <p style={textSecondary}>加载中...</p>
          </div>
        ) : filteredContacts.length === 0 ? (
          <div className="text-center py-12">
            <svg className="w-16 h-16 mx-auto mb-4" style={textMuted} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
            </svg>
            <h3 className="text-lg font-medium mb-2" style={textSecondary}>暂无联系记录</h3>
            <p style={textMuted}>客户提交的联系表单将显示在这里</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr style={{ borderBottom: '1px solid var(--admin-border)', background: 'rgba(255,255,255,0.02)' }}>
                  {['姓名', '邮箱', '公司', '主题', '状态', '提交时间', '操作'].map((h) => (
                    <th key={h} className="text-left py-3 px-4 text-xs font-semibold uppercase tracking-wider" style={textMuted}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredContacts.map((contact) => {
                  const statusStyle = getStatusStyle(contact.status);
                  return (
                    <tr key={contact.id}
                      className="transition-colors"
                      style={{ borderBottom: '1px solid var(--admin-border)' }}
                      onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--admin-bg-hover)'; }}
                      onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                    >
                      <td className="py-4 px-4 text-sm font-medium" style={textStyle}>{contact.name}</td>
                      <td className="py-4 px-4 text-sm" style={textSecondary}>{contact.email}</td>
                      <td className="py-4 px-4 text-sm" style={textSecondary}>{contact.company || '-'}</td>
                      <td className="py-4 px-4 text-sm" style={textSecondary}>{contact.subject || '-'}</td>
                      <td className="py-4 px-4">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium" style={statusStyle}>
                          {getStatusLabel(contact.status)}
                        </span>
                      </td>
                      <td className="py-4 px-4 text-sm" style={textMuted}>
                        {new Date(contact.createdAt).toLocaleDateString('zh-CN')}
                      </td>
                      <td className="py-4 px-4">
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => handleViewContact(contact)}
                            className="p-2 rounded-lg transition-colors cursor-pointer"
                            style={{ color: 'var(--admin-text-muted)' }}
                            title="查看"
                            onMouseEnter={(e) => {
                              e.currentTarget.style.background = 'rgba(6,214,240,0.1)';
                              e.currentTarget.style.color = 'var(--admin-cyan)';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.background = 'transparent';
                              e.currentTarget.style.color = 'var(--admin-text-muted)';
                            }}
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                            </svg>
                          </button>
                          <button
                            onClick={() => handleDelete(contact.id)}
                            className="p-2 rounded-lg transition-colors cursor-pointer"
                            style={{ color: 'var(--admin-text-muted)' }}
                            title="删除"
                            onMouseEnter={(e) => {
                              e.currentTarget.style.background = 'rgba(239,68,68,0.1)';
                              e.currentTarget.style.color = '#ef4444';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.background = 'transparent';
                              e.currentTarget.style.color = 'var(--admin-text-muted)';
                            }}
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Detail Modal */}
      {showModal && selectedContact && (
        <div className="fixed inset-0 flex items-center justify-center z-50 p-4" style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)' }}>
          <div className="rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto" style={{ background: 'var(--admin-bg-card)', border: '1px solid var(--admin-border)' }}>
            <div className="p-6 flex justify-between items-center" style={{ borderBottom: '1px solid var(--admin-border)' }}>
              <h3 className="text-xl font-bold" style={textStyle}>联系详情</h3>
              <button
                onClick={() => setShowModal(false)}
                className="p-1 rounded-lg transition-colors cursor-pointer"
                style={{ color: 'var(--admin-text-muted)' }}
                onMouseEnter={(e) => { e.currentTarget.style.color = '#f1f1f3'; }}
                onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--admin-text-muted)'; }}
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                {[
                  { label: '姓名', value: selectedContact.name },
                  { label: '邮箱', value: selectedContact.email },
                  { label: '电话', value: selectedContact.phone || '-' },
                  { label: '公司', value: selectedContact.company || '-' },
                  { label: '主题', value: selectedContact.subject || '-' },
                  { label: '提交时间', value: new Date(selectedContact.createdAt).toLocaleString('zh-CN') },
                ].map(({ label, value }) => (
                  <div key={label}>
                    <label className="text-xs font-medium block mb-0.5" style={textMuted}>{label}</label>
                    <p className="text-sm" style={textStyle}>{value}</p>
                  </div>
                ))}
              </div>

              <div>
                <label className="text-xs font-medium block mb-1" style={textMuted}>留言内容</label>
                <p className="text-sm p-3 rounded-lg mt-1" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>
                  {selectedContact.message}
                </p>
              </div>

              <div>
                <label className="text-xs font-medium block mb-1" style={textMuted}>管理员回复</label>
                <textarea
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  rows={3}
                  className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300 resize-none"
                  style={{
                    background: 'var(--admin-bg-hover)',
                    border: '1px solid var(--admin-border)',
                    color: 'var(--admin-text)',
                  }}
                  placeholder="输入管理员回复..."
                  onFocus={(e) => { e.currentTarget.style.borderColor = 'rgba(6,214,240,0.4)'; }}
                  onBlur={(e) => { e.currentTarget.style.borderColor = 'var(--admin-border)'; }}
                />
              </div>

              <div>
                <label className="text-xs font-medium block mb-1" style={textMuted}>状态</label>
                <select
                  value={selectedContact.status}
                  onChange={(e) => setSelectedContact({ ...selectedContact, status: e.target.value })}
                  className="w-full px-4 py-3 rounded-lg text-sm focus:outline-none focus:ring-2 transition-all duration-300"
                  style={{
                    background: 'var(--admin-bg-hover)',
                    border: '1px solid var(--admin-border)',
                    color: 'var(--admin-text)',
                  }}
                >
                  <option value="PENDING" style={{ background: '#111118', color: '#f1f1f3' }}>待处理</option>
                  <option value="PROCESSING" style={{ background: '#111118', color: '#f1f1f3' }}>处理中</option>
                  <option value="COMPLETED" style={{ background: '#111118', color: '#f1f1f3' }}>已完成</option>
                </select>
              </div>
            </div>

            <div className="p-6 flex justify-end gap-3" style={{ borderTop: '1px solid var(--admin-border)' }}>
              <button
                onClick={() => setShowModal(false)}
                className="px-6 py-2 text-sm rounded-lg transition-colors cursor-pointer"
                style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}
              >
                取消
              </button>
              <button
                onClick={() => handleUpdateStatus(selectedContact.status)}
                className="px-6 py-2 text-sm font-medium rounded-full transition-all duration-300 cursor-pointer"
                style={{ background: 'linear-gradient(135deg, #06d6f0, #a855f7)', color: '#fff' }}
                onMouseEnter={(e) => { e.currentTarget.style.boxShadow = '0 0 20px rgba(6,214,240,0.3)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.boxShadow = 'none'; }}
              >
                保存
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
