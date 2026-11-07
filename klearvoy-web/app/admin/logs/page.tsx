'use client';

import { useState } from 'react';
import { apiClient } from '@/lib/api';
import { useAdminFetch } from '@/lib/useAdminFetch';
import { useAdminNarrow } from '@/lib/useAdminNarrow';
import { AdminPageHead } from '@/components/admin/AdminPageHead';
import {
  AdminEmpty,
  AdminPager,
  AdminPill,
  AdminViewSeg,
  type AdminListView,
} from '@/components/admin/AdminListChrome';
import { InlineError, ListLoading } from '@/components/admin/ListState';
import { Clock } from '@/components/icons';

// 日志条目的形状来自 `lib/contract.ts#OperationLogEntry`——**不在页面里手写**。
// 此前这里是 12 行本地 `interface LogEntry`，因为 `getOperationLogs()` 返回
// `PageResponse<unknown>`，页面只能用 `as LogEntry[]` 把断点补回来：后端
// `OperationLogResponse` 改字段名时 `tsc` 全绿，日志页静默显示空白列。
// 现在 `useAdminFetch` 的泛型从 `getOperationLogs` 一路推下来，不需要再点名类型。

const PAGE_SIZE = 20;

const ACTION_LABELS: Record<string, string> = {
  CREATE: '创建', UPDATE: '更新', DELETE: '删除',
  LOGIN: '登录', REGISTER: '注册', EXPORT: '导出',
  RESTORE: '恢复', PURGE: '彻底清除',
  TRANSLATE: '机翻', REVIEW: '校对', UNREVIEW: '撤销校对',
};

const TARGET_LABELS: Record<string, string> = {
  PRODUCT: '产品', CONTACT: '联系表单', USER: '用户',
  SERIES: '产品系列', MATERIAL: '材质', INSTALL_METHOD: '安装方式',
  FILE: '文件', SETTING: '系统设置',
  NEWS: '新闻', CASE: '案例',
  PRODUCT_CATEGORY: '产品类目', PRODUCT_STYLE: '风格系列',
  SURFACE_FINISH: '表面处理', TRANSLATION_CONFIG: '机翻配置',
};

function actionTone(action: string): 'on' | 'draft' | 'off' | 'danger' {
  if (action === 'DELETE') return 'danger';
  if (action === 'CREATE' || action === 'REGISTER') return 'on';
  if (action === 'UPDATE' || action === 'LOGIN') return 'draft';
  return 'off';
}

export default function AdminLogs() {
  const narrow = useAdminNarrow();
  const [page, setPage] = useState(0);
  const [view, setView] = useState<AdminListView>('table');
  const [actionFilter, setActionFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');

  // 取数走 lib/useAdminFetch（OP-12）：页码 / 筛选一变即重新取数，effect 里不再直接 setState。
  const { data, loading, error, setError, reload } = useAdminFetch(
    async () => {
      const r = await apiClient.getOperationLogs(page, PAGE_SIZE, actionFilter || undefined, typeFilter || undefined);
      if (!r.success || !r.data) throw new Error(r.message || '获取日志失败');
      return {
        items: r.data.content ?? [],
        totalPages: r.data.totalPages || 0,
        totalElements: r.data.totalElements ?? 0,
      };
    },
    [page, actionFilter, typeFilter],
    '获取日志失败',
  );
  const logs = data?.items ?? [];
  const totalPages = data?.totalPages ?? 0;
  const totalElements = data?.totalElements ?? 0;
  const showTable = !narrow && view === 'table';
  const sm = { color: 'var(--muted)' };

  return (
    <div>
      {error && <InlineError message={error} onClose={() => setError('')} onRetry={reload} />}

      <AdminPageHead
        eyebrow="日志"
        title="操作日志"
        count={data ? totalElements : undefined}
        meta="管理员操作记录。日志只读，没有打开或批量操作。"
      />

      <div className="admin-paper">
        <div className="admin-toolbar" role="toolbar" aria-label="日志筛选">
          <select
            className="admin-sort cursor-pointer text-sm"
            aria-label="动作"
            value={actionFilter}
            onChange={e => { setActionFilter(e.target.value); setPage(0); }}
          >
            <option value="">全部动作</option>
            {Object.entries(ACTION_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select
            className="admin-sort cursor-pointer text-sm"
            aria-label="目标类型"
            value={typeFilter}
            onChange={e => { setTypeFilter(e.target.value); setPage(0); }}
          >
            <option value="">全部类型</option>
            {Object.entries(TARGET_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <button type="button" onClick={() => { setActionFilter(''); setTypeFilter(''); setPage(0); }} className="admin-btn-ghost cursor-pointer text-sm">
            清除筛选
          </button>
          <span className="flex-1" />
          <AdminViewSeg view={view} narrow={narrow} onChange={setView} />
        </div>

        {loading ? <ListLoading rows={6} /> : logs.length === 0 ? (
          <AdminEmpty icon={<Clock size={20} />} title={actionFilter || typeFilter ? '没有匹配的操作日志' : '暂无操作日志'} />
        ) : showTable ? (
          <div className="admin-list-table">
            <table>
              <thead>
                <tr>
                  {['时间', '操作人', '动作', '目标类型', '目标', '详情', 'IP'].map(h => <th key={h}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {logs.map(log => (
                  <tr key={log.id}>
                    <td className="whitespace-nowrap" style={sm}>{new Date(log.createdAt).toLocaleString('zh-CN')}</td>
                    <td className="font-semibold">{log.operatorName || '系统'}</td>
                    <td><AdminPill tone={actionTone(log.action)}>{ACTION_LABELS[log.action] || log.action}</AdminPill></td>
                    <td>{TARGET_LABELS[log.targetType] || log.targetType}</td>
                    <td className="max-w-[200px] truncate">{log.targetName || '-'}</td>
                    <td className="max-w-[250px] truncate" style={sm}>{log.detail || '-'}</td>
                    <td className="font-display" style={sm}>{log.ip || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="admin-cards">
            {logs.map(log => (
              <article key={log.id} className="admin-list-card">
                <div className="min-w-0">
                  <span className="block truncate font-semibold">{log.operatorName || '系统'}</span>
                  <span className="mt-1 block truncate text-body-sm" style={sm}>{new Date(log.createdAt).toLocaleString('zh-CN')}</span>
                  <span className="mt-1 block truncate text-body-sm" style={sm}>
                    {TARGET_LABELS[log.targetType] || log.targetType} · {log.targetName || '-'} · {log.ip || '-'}
                  </span>
                  {log.detail ? <span className="mt-1 block text-body-sm" style={sm}>{log.detail}</span> : null}
                </div>
                <AdminPill tone={actionTone(log.action)}>{ACTION_LABELS[log.action] || log.action}</AdminPill>
              </article>
            ))}
          </div>
        )}

        <AdminPager page={page} totalPages={totalPages} totalElements={totalElements} pageSize={PAGE_SIZE} onPage={setPage} />
      </div>
    </div>
  );
}
