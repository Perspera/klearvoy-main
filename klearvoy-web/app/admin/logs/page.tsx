'use client';

import { useState, useEffect, useCallback } from 'react';
import { apiClient } from '@/lib/api';
import { adminText, adminTextSecondary, adminTextMuted } from '@/lib/admin-theme';

interface LogEntry {
  id: number;
  operatorId: number | null;
  operatorName: string | null;
  action: string;
  targetType: string;
  targetId: number | null;
  targetName: string | null;
  detail: string | null;
  ip: string | null;
  createdAt: string;
}

import { InlineError, ListLoading } from '@/components/admin/ListState';

const ACTION_LABELS: Record<string, string> = {
  CREATE: '创建', UPDATE: '更新', DELETE: '删除',
  LOGIN: '登录', REGISTER: '注册', EXPORT: '导出',
};

const TARGET_LABELS: Record<string, string> = {
  PRODUCT: '产品', CONTACT: '联系表单', USER: '用户',
  SERIES: '产品系列', MATERIAL: '材质', INSTALL_METHOD: '安装方式',
  FILE: '文件', SETTING: '系统设置',
};

const ACTION_COLORS: Record<string, { bg: string; color: string }> = {
  CREATE: { bg: 'rgba(16,185,129,0.08)', color: '#059669' },
  UPDATE: { bg: 'rgba(37,99,235,0.08)', color: '#2563eb' },
  DELETE: { bg: 'rgba(239,68,68,0.08)', color: '#ef4444' },
  LOGIN: { bg: 'rgba(139,92,246,0.08)', color: '#7c3aed' },
  REGISTER: { bg: 'rgba(245,158,11,0.08)', color: '#d97706' },
  EXPORT: { bg: 'rgba(6,182,212,0.08)', color: '#0891b2' },
};

export default function AdminLogs() {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [actionFilter, setActionFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');

  const fetchLogs = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const r = await apiClient.getOperationLogs(page, 20, actionFilter || undefined, typeFilter || undefined);
      if (r.success && r.data) {
        setLogs((r.data.content as LogEntry[] | undefined) ?? []);
        setTotalPages(r.data.totalPages || 0);
      }
    } catch {
      setError('获取日志失败');
    } finally { setLoading(false); }
  }, [page, actionFilter, typeFilter]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- 后台「进入页面即取数」的既有交互（fetch 里会同步 setLoading(true)）；改成编译器友好写法需要把 loading 标志挪进各触发器，属后台批量重构、需登录后台回归，已记入 docx/优化点.md 的 OP-12
  useEffect(() => { fetchLogs(); }, [fetchLogs]);

  const s = { color: 'var(--admin-text)' }, sm = { color: 'var(--admin-text-muted)' };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold" style={adminText}>操作日志</h1>
        <p className="text-sm mt-0.5" style={adminTextMuted}>查看管理员操作记录和审计追踪</p>
      </div>

      {error && <InlineError message={error} onClose={() => setError('')} onRetry={() => { setError(''); fetchLogs(); }} />}

      {/* Filters */}
      <div className="admin-card p-4 flex gap-3 flex-wrap items-center">
        <select value={actionFilter} onChange={e => { setActionFilter(e.target.value); setPage(0); }}
          className="px-3 py-2 rounded-2xl text-sm outline-none cursor-pointer"
          style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }}>
          <option value="">全部动作</option>
          {Object.entries(ACTION_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select value={typeFilter} onChange={e => { setTypeFilter(e.target.value); setPage(0); }}
          className="px-3 py-2 rounded-2xl text-sm outline-none cursor-pointer"
          style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }}>
          <option value="">全部类型</option>
          {Object.entries(TARGET_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button onClick={() => { setActionFilter(''); setTypeFilter(''); setPage(0); }}
          className="px-3 py-2 text-xs rounded-2xl cursor-pointer" style={{ color: 'var(--admin-text-muted)' }}
          onMouseEnter={e => { e.currentTarget.style.background = 'var(--admin-bg-hover)'; }}
          onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
          清除筛选
        </button>
      </div>

      {/* Table */}
      <div className="admin-card overflow-hidden">
        {loading ? <ListLoading rows={6} /> :
         logs.length === 0 ? <p className="text-sm py-12 text-center" style={sm}>暂无操作日志</p> :
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr style={{ borderBottom: '1px solid var(--admin-border)' }}>
                {['时间','操作人','动作','目标类型','目标','详情','IP'].map(h =>
                  <th key={h} className="text-start py-2.5 px-3 text-xs font-semibold uppercase" style={adminTextMuted}>{h}</th>
                )}
              </tr>
            </thead>
            <tbody>
              {logs.map(log => {
                const ac = ACTION_COLORS[log.action] || { bg: 'var(--admin-bg-hover)', color: 'var(--admin-text-muted)' };
                return (
                <tr key={log.id} className="transition-colors" style={{ borderBottom: '1px solid var(--admin-border)' }}
                  onMouseEnter={e => { e.currentTarget.style.background = 'var(--admin-bg-hover)'; }}
                  onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
                  <td className="py-2.5 px-3 text-xs whitespace-nowrap" style={sm}>
                    {new Date(log.createdAt).toLocaleString('zh-CN')}
                  </td>
                  <td className="py-2.5 px-3 text-sm" style={s}>{log.operatorName || '系统'}</td>
                  <td className="py-2.5 px-3">
                    <span className="px-2 py-0.5 rounded-full text-xs font-medium" style={ac}>
                      {ACTION_LABELS[log.action] || log.action}
                    </span>
                  </td>
                  <td className="py-2.5 px-3">
                    <span className="px-2 py-0.5 rounded-full text-xs" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>
                      {TARGET_LABELS[log.targetType] || log.targetType}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-sm max-w-[200px] truncate" style={adminTextSecondary}>
                    {log.targetName || '-'}
                  </td>
                  <td className="py-2.5 px-3 text-xs max-w-[250px] truncate" style={sm}>{log.detail || '-'}</td>
                  <td className="py-2.5 px-3 text-xs font-mono" style={sm}>{log.ip || '-'}</td>
                </tr>
              );})}
            </tbody>
          </table>
        </div>}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex justify-between items-center px-4 py-3" style={{ borderTop: '1px solid var(--admin-border)' }}>
            <span className="text-xs" style={adminTextMuted}>第 {page + 1} / {totalPages} 页</span>
            <div className="flex gap-1">
              <button onClick={() => setPage(Math.max(0, page - 1))} disabled={page === 0}
                className="px-3 py-1.5 text-xs rounded-2xl cursor-pointer disabled:opacity-30"
                style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>
                上一页
              </button>
              <button onClick={() => setPage(Math.min(totalPages - 1, page + 1))} disabled={page >= totalPages - 1}
                className="px-3 py-1.5 text-xs rounded-2xl cursor-pointer disabled:opacity-30"
                style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>
                下一页
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
