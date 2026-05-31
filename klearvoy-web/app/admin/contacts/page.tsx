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

  const getStatusColor = (status: string) => {
    const colors: Record<string, string> = {
      'PENDING': 'bg-yellow-100 text-yellow-800',
      'PROCESSING': 'bg-blue-100 text-blue-800',
      'COMPLETED': 'bg-green-100 text-green-800',
    };
    return colors[status] || 'bg-gray-100 text-gray-800';
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-heading font-bold text-primary">联系表单管理</h1>
        <p className="text-secondary mt-1">管理客户提交的联系表单</p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 p-4 rounded-lg">
          {error}
        </div>
      )}

      <div className="bg-white rounded-xl p-6 shadow-sm">
        <div className="flex justify-between items-center mb-6">
          <div className="flex gap-2">
            <button
              onClick={() => setFilterStatus('all')}
              className={`px-4 py-2 rounded-lg transition-colors ${
                filterStatus === 'all'
                  ? 'bg-accent text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              全部 ({contacts.length})
            </button>
            <button
              onClick={() => setFilterStatus('PENDING')}
              className={`px-4 py-2 rounded-lg transition-colors ${
                filterStatus === 'PENDING'
                  ? 'bg-yellow-500 text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              待处理 ({contacts.filter(c => c.status === 'PENDING').length})
            </button>
            <button
              onClick={() => setFilterStatus('COMPLETED')}
              className={`px-4 py-2 rounded-lg transition-colors ${
                filterStatus === 'COMPLETED'
                  ? 'bg-green-500 text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              已完成 ({contacts.filter(c => c.status === 'COMPLETED').length})
            </button>
          </div>
        </div>

        {loading ? (
          <div className="text-center py-12">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
            <p className="text-secondary">加载中...</p>
          </div>
        ) : filteredContacts.length === 0 ? (
          <div className="text-center py-12">
            <svg className="w-16 h-16 text-gray-300 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
            </svg>
            <h3 className="text-lg font-medium text-gray-700 mb-2">暂无联系记录</h3>
            <p className="text-gray-500">客户提交的联系表单将显示在这里</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-200">
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">姓名</th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">邮箱</th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">公司</th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">主题</th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">状态</th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">提交时间</th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">操作</th>
                </tr>
              </thead>
              <tbody>
                {filteredContacts.map((contact) => (
                  <tr key={contact.id} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="py-4 px-4 font-medium text-gray-900">{contact.name}</td>
                    <td className="py-4 px-4 text-gray-600">{contact.email}</td>
                    <td className="py-4 px-4 text-gray-600">{contact.company || '-'}</td>
                    <td className="py-4 px-4 text-gray-600">{contact.subject || '-'}</td>
                    <td className="py-4 px-4">
                      <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${getStatusColor(contact.status)}`}>
                        {getStatusLabel(contact.status)}
                      </span>
                    </td>
                    <td className="py-4 px-4 text-gray-600 text-sm">
                      {new Date(contact.createdAt).toLocaleDateString('zh-CN')}
                    </td>
                    <td className="py-4 px-4">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleViewContact(contact)}
                          className="p-2 text-gray-600 hover:text-accent hover:bg-accent/10 rounded-lg transition-colors"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                          </svg>
                        </button>
                        <button
                          onClick={() => handleDelete(contact.id)}
                          className="p-2 text-gray-600 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        >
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

      {showModal && selectedContact && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-gray-200">
              <div className="flex justify-between items-center">
                <h3 className="text-xl font-bold text-gray-900">联系详情</h3>
                <button
                  onClick={() => setShowModal(false)}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>
            
            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-sm font-medium text-gray-500">姓名</label>
                  <p className="text-gray-900">{selectedContact.name}</p>
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-500">邮箱</label>
                  <p className="text-gray-900">{selectedContact.email}</p>
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-500">电话</label>
                  <p className="text-gray-900">{selectedContact.phone || '-'}</p>
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-500">公司</label>
                  <p className="text-gray-900">{selectedContact.company || '-'}</p>
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-500">主题</label>
                  <p className="text-gray-900">{selectedContact.subject || '-'}</p>
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-500">提交时间</label>
                  <p className="text-gray-900">
                    {new Date(selectedContact.createdAt).toLocaleString('zh-CN')}
                  </p>
                </div>
              </div>
              
              <div>
                <label className="text-sm font-medium text-gray-500">留言内容</label>
                <p className="text-gray-900 bg-gray-50 p-3 rounded-lg mt-1">
                  {selectedContact.message}
                </p>
              </div>

              <div>
                <label className="text-sm font-medium text-gray-500 block mb-2">管理员回复</label>
                <textarea
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  rows={3}
                  className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-accent"
                  placeholder="输入管理员回复..."
                />
              </div>

              <div>
                <label className="text-sm font-medium text-gray-500 block mb-2">状态</label>
                <select
                  value={selectedContact.status}
                  onChange={(e) => {
                    setSelectedContact({ ...selectedContact, status: e.target.value });
                  }}
                  className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-accent"
                >
                  <option value="PENDING">待处理</option>
                  <option value="PROCESSING">处理中</option>
                  <option value="COMPLETED">已完成</option>
                </select>
              </div>
            </div>

            <div className="p-6 border-t border-gray-200 flex justify-end gap-3">
              <button
                onClick={() => setShowModal(false)}
                className="px-6 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
              >
                取消
              </button>
              <button
                onClick={() => handleUpdateStatus(selectedContact.status)}
                className="px-6 py-2 bg-accent text-white hover:bg-accent-dark rounded-full transition-colors"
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
