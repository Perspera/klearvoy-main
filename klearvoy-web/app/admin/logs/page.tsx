'use client';

import { useState } from 'react';
import { apiClient } from '@/lib/api';
import { useAdminFetch } from '@/lib/useAdminFetch';
import { adminText, adminTextSecondary, adminTextMuted } from '@/lib/admin-theme';
import { InlineError, ListLoading } from '@/components/admin/ListState';
import { AdminNarrow, AdminRecordCard, AdminWide } from '@/components/admin/AdminRecordList';

// 日志条目的形状来自 `lib/contract.ts#OperationLogEntry`——**不在页面里手写**。
// 此前这里是 12 行本地 `interface LogEntry`，因为 `getOperationLogs()` 返回
// `PageResponse<unknown>`，页面只能用 `as LogEntry[]` 把断点补回来：后端
// `OperationLogResponse` 改字段名时 `tsc` 全绿，日志页静默显示空白列。
// 现在 `useAdminFetch` 的泛型从 `getOperationLogs` 一路推下来，不需要再点名类型。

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
  CREATE: { bg: 'var(--success-soft)', color: 'var(--success)' },
  UPDATE: { bg: 'var(--accent-soft)', color: 'var(--accent-deep)' },
  DELETE: { bg: 'var(--danger-soft)', color: 'var(--danger)' },
  LOGIN: { bg: 'var(--admin-purple-bg)', color: 'var(--admin-purple)' },
  REGISTER: { bg: 'var(--warning-soft)', color: 'var(--warning)' },
  EXPORT: { bg: 'var(--surface-tint)', color: 'var(--accent-deep)' },
};

export default function AdminLogs() {
  const [page, setPage] = useState(0);
  const [actionFilter, setActionFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');

  // 取数走 lib/useAdminFetch（OP-12）：页码 / 筛选一变即重新取数，effect 里不再直接 setState。
  const { data, loading, error, setError, reload } = useAdminFetch(
    async () => {
      const r = await apiClient.getOperationLogs(page, 20, actionFilter || undefined, typeFilter || undefined);
      if (!r.success || !r.data) throw new Error(r.message || '获取日志失败');
      return {
        items: r.data.content ?? [],
        totalPages: r.data.totalPages || 0,
      };
    },
    [page, actionFilter, typeFilter],
    '获取日志失败',
  );
  const logs = data?.items ?? [];
  const totalPages = data?.totalPages ?? 0;

  const s = { color: 'var(--admin-text)' }, sm = { color: 'var(--admin-text-muted)' };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-h3 font-bold" style={adminText}>操作日志</h1>
        <p className="text-body-sm mt-1" style={adminTextSecondary}>查看管理员操作记录和审计追踪</p>
      </div>

      {error && <InlineError message={error} onClose={() => setError('')} onRetry={reload} />}

      {/* Filters */}
      <div className="admin-card p-4 flex gap-3 flex-wrap items-center">
        <select value={actionFilter} onChange={e => { setActionFilter(e.target.value); setPage(0); }}
          className="px-3 py-2 rounded-2xl text-sm cursor-pointer"
          style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }}>
          <option value="">全部动作</option>
          {Object.entries(ACTION_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select value={typeFilter} onChange={e => { setTypeFilter(e.target.value); setPage(0); }}
          className="px-3 py-2 rounded-2xl text-sm cursor-pointer"
          style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }}>
          <option value="">全部类型</option>
          {Object.entries(TARGET_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button onClick={() => { setActionFilter(''); setTypeFilter(''); setPage(0); }}
          className="px-3 py-2 text-xs rounded-2xl cursor-pointer hover:bg-[var(--admin-bg-hover)]" style={{ color: 'var(--admin-text-muted)' }}>
          清除筛选
        </button>
      </div>

      {/* Table */}
      <div className="admin-card overflow-hidden">
        {loading ? <ListLoading rows={6} /> :
         logs.length === 0 ? <p className="text-sm py-12 text-center" style={sm}>暂无操作日志</p> :
        <><AdminWide><div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr style={{ borderBottom: '1px solid var(--admin-border)' }}>
                {['时间','操作人','动作','目标类型','目标','详情','IP'].map(h =>
                  <th key={h} className="text-start py-2.5 px-3 text-xs font-semibold uppercase" style={adminTextSecondary}>{h}</th>
                )}
              </tr>
            </thead>
            <tbody>
              {logs.map(log => {
                const ac = ACTION_COLORS[log.action] || { bg: 'var(--admin-bg-hover)', color: 'var(--admin-text-muted)' };
                return (
                <tr key={log.id} className="transition-colors" style={{ borderBottom: '1px solid var(--admin-border)' }}>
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
        </div></AdminWide>
        <AdminNarrow>
          {logs.map(log => {
            const ac = ACTION_COLORS[log.action] || { bg: 'var(--admin-bg-hover)', color: 'var(--admin-text-muted)' };
            return (
              <AdminRecordCard
                key={log.id}
                title={log.operatorName || '系统'}
                subtitle={new Date(log.createdAt).toLocaleString('zh-CN')}
                badge={<span className="whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium" style={{ background: ac.bg, color: ac.color }}>{ACTION_LABELS[log.action] || log.action}</span>}
                fields={[
                  { label: '目标类型', value: TARGET_LABELS[log.targetType] || log.targetType },
                  { label: '目标', value: log.targetName || '-' },
                  { label: 'IP', value: log.ip || '-' },
                  { label: '详情', value: log.detail || '-', wrap: true },
                ]}
              />
            );
          })}
        </AdminNarrow></>}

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
