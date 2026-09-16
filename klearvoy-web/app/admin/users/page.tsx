'use client';

import { useState, useEffect } from 'react';
import { apiClient, type UserResponse } from '@/lib/api';
import { adminText, adminTextSecondary, adminTextMuted } from '@/lib/admin-theme';

export default function AdminUsers() {
  const [users, setUsers] = useState<UserResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);

  const fetchUsers = async (p: number, keyword: string) => {
    setLoading(true);
    try {
      const res = await apiClient.getUsers(p, 20, keyword || undefined);
      if (res.success && res.data) {
        setUsers(res.data.content ?? []);
        setTotalPages(res.data.totalPages ?? 0);
        setTotalElements(res.data.totalElements ?? 0);
        setPage(p);
      }
    } catch {
      setError('获取用户列表失败');
    } finally {
      setLoading(false);
    }
  };

  // 搜索下沉到服务端：分页之后若仍在前端过滤"已加载的这一页"，搜不到就等于
  // "没有这个用户"——那是静默的错答案，而不是空结果。输入停 300ms 再发请求，
  // 且新关键词一律回到第 1 页（否则会停在一个过滤后可能为空的页码上）。
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  // 放在 fetchUsers 之后：effect 里引用"后面才声明的 const 函数"会触发
  // React Compiler 的 react-hooks/immutability（"accessed before it is declared"）。
  // eslint-disable-next-line react-hooks/set-state-in-effect -- 后台「进入页面即取数」的既有交互（fetch 里会同步 setLoading(true)）；改成编译器友好写法需要把 loading 标志挪进各触发器，属后台批量重构、需登录后台回归，已记入 docx/优化点.md 的 OP-12
  useEffect(() => { fetchUsers(page, debouncedSearch); }, [page, debouncedSearch]);

  const showSuccess = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(''), 2000);
  };

  const toggleStatus = async (user: UserResponse) => {
    try {
      const res = await apiClient.updateUserStatus(user.id, !user.enabled);
      if (res.success) {
        setUsers(prev => prev.map(u => u.id === user.id ? { ...u, enabled: !u.enabled } : u));
        showSuccess(`已${user.enabled ? '禁用' : '启用'}用户 ${user.name}`);
      }
    } catch {
      setError('操作失败');
    }
  };

  const changeRole = async (user: UserResponse, role: string) => {
    try {
      const res = await apiClient.updateUserRole(user.id, role);
      if (res.success) {
        setUsers(prev => prev.map(u => u.id === user.id ? { ...u, role } : u));
        showSuccess(`已将 ${user.name} 的角色更改为 ${role}`);
      }
    } catch {
      setError('操作失败');
    }
  };

  const resetPassword = async (user: UserResponse) => {
    const pw = window.prompt(`为 ${user.name}（${user.email}）设置新密码（至少 6 位）`);
    if (pw === null) return;
    const trimmed = pw.trim();
    if (trimmed.length < 6) {
      setError('新密码至少 6 位');
      return;
    }
    try {
      const res = await apiClient.resetUserPassword(user.id, trimmed);
      if (res.success) {
        showSuccess(`已重置 ${user.name} 的密码`);
      }
    } catch {
      setError('重置密码失败');
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-48 rounded-2xl animate-pulse" style={{ background: 'var(--admin-bg-card)' }} />
        <div className="admin-card p-6">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-12 rounded-2xl mb-3 animate-pulse" style={{ background: 'var(--admin-bg-hover)' }} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold" style={adminText}>用户管理</h1>
          <p className="text-sm mt-0.5" style={adminTextMuted}>
            管理注册用户，审核启用/禁用，变更角色{totalElements > 0 ? ` · 共 ${totalElements} 位` : ''}
          </p>
        </div>
        <div className="relative w-56">
          <svg className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4" style={adminTextMuted} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
          <input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="搜索姓名、邮箱、公司..." className="w-full ps-10 pe-4 py-2.5 rounded-2xl text-sm outline-none" style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }} />
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-2xl text-sm flex items-center gap-2"
          style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)', color: '#fca5a5' }}>
          {error}
          <button onClick={() => setError('')} className="ms-auto text-xs underline cursor-pointer">关闭</button>
        </div>
      )}

      {successMsg && (
        <div className="p-3 rounded-2xl text-sm"
          style={{ background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.2)', color: '#6ee7b7' }}>
          {successMsg}
        </div>
      )}

      <div className="admin-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr style={{ borderBottom: '1px solid var(--admin-border)', background: 'rgba(255,255,255,0.02)' }}>
                {['姓名', '邮箱', '公司', '国家', '角色', '状态', '注册时间', '操作'].map(h => (
                  <th key={h} className="text-start py-3 px-4 text-xs font-semibold uppercase tracking-wider" style={adminTextMuted}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {users.map(user => (
                <tr key={user.id}
                  className="transition-colors"
                  style={{ borderBottom: '1px solid var(--admin-border)' }}
                  onMouseEnter={e => { e.currentTarget.style.background = 'var(--admin-bg-hover)'; }}
                  onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
                >
                  <td className="py-3 px-4 text-sm font-medium" style={adminText}>{user.name}</td>
                  <td className="py-3 px-4 text-sm" style={adminTextSecondary}>{user.email}</td>
                  <td className="py-3 px-4 text-sm" style={adminTextSecondary}>{user.company || '-'}</td>
                  <td className="py-3 px-4 text-sm" style={adminTextSecondary}>{user.country || '-'}</td>
                  <td className="py-3 px-4">
                    <select
                      value={user.role || 'USER'}
                      onChange={e => changeRole(user, e.target.value)}
                      className="px-2 py-1 rounded-2xl text-xs font-medium focus:outline-none cursor-pointer"
                      style={{
                        background: user.role === 'ADMIN' ? 'rgba(168,85,247,0.15)' : 'rgba(6,214,240,0.1)',
                        color: user.role === 'ADMIN' ? 'var(--admin-purple)' : 'var(--admin-cyan)',
                        border: `1px solid ${user.role === 'ADMIN' ? 'rgba(168,85,247,0.3)' : 'rgba(6,214,240,0.2)'}`,
                      }}
                    >
                      <option value="USER" style={{ background: '#111118', color: '#f1f1f3' }}>USER</option>
                      <option value="ADMIN" style={{ background: '#111118', color: '#f1f1f3' }}>ADMIN</option>
                    </select>
                  </td>
                  <td className="py-3 px-4">
                    <button
                      onClick={() => toggleStatus(user)}
                      className="px-2.5 py-1 rounded-full text-xs font-medium transition-all duration-200 cursor-pointer"
                      style={user.enabled
                        ? { background: 'rgba(16,185,129,0.1)', color: '#10b981', border: '1px solid rgba(16,185,129,0.2)' }
                        : { background: 'rgba(239,68,68,0.1)', color: '#f87171', border: '1px solid rgba(239,68,68,0.2)' }
                      }
                    >
                      {user.enabled ? '已启用' : '待审核'}
                    </button>
                  </td>
                  <td className="py-3 px-4 text-xs" style={adminTextMuted}>
                    {user.createdAt ? new Date(user.createdAt).toLocaleDateString('zh-CN') : '-'}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => resetPassword(user)}
                        className="text-xs font-medium transition-colors cursor-pointer"
                        style={{ color: 'var(--admin-cyan)' }}
                      >
                        重置密码
                      </button>
                      <button
                        onClick={() => toggleStatus(user)}
                        className="text-xs font-medium transition-colors cursor-pointer"
                        style={{ color: user.enabled ? '#f87171' : '#10b981' }}
                      >
                        {user.enabled ? '禁用' : '启用'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {users.length === 0 && (
                <tr>
                  <td colSpan={8} className="text-center py-16" style={adminTextMuted}>
                    {debouncedSearch ? `没有匹配「${debouncedSearch}」的用户` : '暂无注册用户'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3" style={{ borderTop: '1px solid var(--admin-border)' }}>
            <span className="text-sm" style={adminTextMuted}>第 {page + 1}/{totalPages} 页</span>
            <div className="flex items-center gap-2">
              <button onClick={() => setPage(page - 1)} disabled={page === 0} className="px-3 py-1.5 text-sm rounded-2xl disabled:opacity-30 cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>上一页</button>
              <button onClick={() => setPage(page + 1)} disabled={page >= totalPages - 1} className="px-3 py-1.5 text-sm rounded-2xl disabled:opacity-30 cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>下一页</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
