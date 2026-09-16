'use client';

import { useState, useEffect } from 'react';
import { apiClient, type SettingsResponse, type SettingItem } from '@/lib/api';
import { adminText, adminTextSecondary, adminTextMuted } from '@/lib/admin-theme';

const GROUP_LABELS: Record<string, string> = {
  SITE: '网站信息',
  UPLOAD: '上传设置',
  SECURITY: '安全设置',
};

const GROUP_ORDER = ['SITE', 'UPLOAD', 'SECURITY'];

export default function AdminSettings() {
  const [settings, setSettings] = useState<SettingsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [activeGroup, setActiveGroup] = useState('SITE');
  const [editing, setEditing] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const fetchSettings = async () => {
    setLoading(true);
    try {
      const res = await apiClient.getSettings();
      if (res.success && res.data) {
        setSettings(res.data);
        // Initialize editing state
        const initial: Record<string, string> = {};
        const groups = res.data.groups || {};
        for (const items of Object.values(groups)) {
          for (const item of items) {
            initial[item.key] = item.value;
          }
        }
        setEditing(initial);
      }
    } catch {
      setError('获取设置失败');
    } finally {
      setLoading(false);
    }
  };

  // 放在 fetchSettings 之后：effect 里引用"后面才声明的 const 函数"会触发
  // React Compiler 的 react-hooks/immutability（"accessed before it is declared"）。
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 后台「进入页面即取数」的既有交互（fetch 里会同步 setLoading(true)）；改成编译器友好写法需要把 loading 标志挪进各触发器，属后台批量重构、需登录后台回归，已记入 docx/优化点.md 的 OP-12
    fetchSettings();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      // Only send changed values
      const changed: Record<string, string> = {};
      const groups = settings?.groups || {};
      for (const items of Object.values(groups)) {
        for (const item of items) {
          if (editing[item.key] !== item.value) {
            changed[item.key] = editing[item.key];
          }
        }
      }
      if (Object.keys(changed).length === 0) {
        setSuccessMsg('没有需要保存的更改');
        setTimeout(() => setSuccessMsg(''), 2000);
        setSaving(false);
        return;
      }
      const res = await apiClient.updateSettings(changed);
      if (res.success && res.data) {
        setSettings(res.data);
        setSuccessMsg('设置已保存');
        setTimeout(() => setSuccessMsg(''), 2000);
      }
    } catch {
      setError('保存失败');
    } finally {
      setSaving(false);
    }
  };

  const s = { color: 'var(--admin-text)' };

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

  const groups = settings?.groups || {};
  const currentItems = groups[activeGroup] || [];

  const renderField = (item: SettingItem) => {
    const value = editing[item.key] ?? item.value;
    const hasChanged = value !== item.value;

    switch (item.type) {
      case 'BOOLEAN':
        return (
          <div className="flex items-center gap-3" key={item.key}>
            <button
              onClick={() => setEditing(prev => ({ ...prev, [item.key]: value === 'true' ? 'false' : 'true' }))}
              className="relative w-11 h-6 rounded-full transition-colors duration-200 cursor-pointer flex-shrink-0"
              style={{
                background: value === 'true' ? '#10b981' : '#d1d5db',
              }}
            >
              <span
                className="absolute top-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform duration-200"
                style={{
                  left: value === 'true' ? 'calc(100% - 1.375rem)' : '0.125rem',
                }}
              />
            </button>
            <span className="text-sm font-medium" style={adminText}>
              {value === 'true' ? '开启' : '关闭'}
            </span>
          </div>
        );

      case 'NUMBER':
        return (
          <input
            type="number"
            value={value}
            onChange={e => setEditing(prev => ({ ...prev, [item.key]: e.target.value }))}
            className="w-full max-w-xs px-4 py-2.5 rounded-2xl text-sm outline-none transition-colors"
            style={{
              background: 'var(--admin-bg)',
              border: hasChanged ? '1px solid #f59e0b' : '1px solid var(--admin-border)',
              color: 'var(--admin-text)',
            }}
          />
        );

      default: // STRING
        return (
          <input
            type="text"
            value={value}
            onChange={e => setEditing(prev => ({ ...prev, [item.key]: e.target.value }))}
            className="w-full max-w-md px-4 py-2.5 rounded-2xl text-sm outline-none transition-colors"
            style={{
              background: 'var(--admin-bg)',
              border: hasChanged ? '1px solid #f59e0b' : '1px solid var(--admin-border)',
              color: 'var(--admin-text)',
            }}
          />
        );
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold" style={adminText}>系统设置</h1>
        <p className="text-sm mt-0.5" style={adminTextMuted}>管理网站配置、上传限制和安全策略</p>
      </div>

      {successMsg && (
        <div className="p-3 rounded-2xl text-sm" style={{ background: 'var(--admin-green-bg)', color: 'var(--admin-green)' }}>
          {successMsg}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-2xl text-sm flex items-center gap-2" style={{ background: 'rgba(239,68,68,0.08)', color: '#ef4444' }}>
          {error}
          <button onClick={() => setError('')} className="ms-auto text-xs underline cursor-pointer">关闭</button>
        </div>
      )}

      <div className="admin-card flex flex-col md:flex-row overflow-hidden">
        {/* 分组标签栏。分隔线用 borderInlineEnd 而非 borderRight：
            RTL 下这栏翻到右侧，物理右边会把线画到面板外缘。 */}
        <div className="md:w-48 shrink-0 p-4" style={{ borderInlineEnd: '1px solid var(--admin-border)' }}>
          <nav className="space-y-1">
            {GROUP_ORDER.map(g => (
              <button
                key={g}
                onClick={() => setActiveGroup(g)}
                className="w-full text-start px-3 py-2.5 rounded-2xl text-sm font-medium transition-colors cursor-pointer"
                style={activeGroup === g
                  ? { background: 'var(--admin-bg-hover)', color: 'var(--admin-blue)' }
                  : { color: 'var(--admin-text-secondary)' }
                }
                onMouseEnter={e => { if (activeGroup !== g) e.currentTarget.style.color = 'var(--admin-text)'; }}
                onMouseLeave={e => { if (activeGroup !== g) e.currentTarget.style.color = 'var(--admin-text-secondary)'; }}
              >
                {GROUP_LABELS[g]}
              </button>
            ))}
          </nav>
        </div>

        {/* Right: form */}
        <div className="flex-1 p-6">
          <h2 className="text-lg font-semibold mb-6" style={adminText}>
            {GROUP_LABELS[activeGroup]}
          </h2>

          {currentItems.length === 0 ? (
            <p className="text-sm" style={adminTextMuted}>该分组暂无设置项</p>
          ) : (
            <div className="space-y-5">
              {currentItems.map(item => (
                <div key={item.key}>
                  <label className="block text-sm font-medium mb-1.5" style={adminText}>
                    {item.label}
                    {editing[item.key] !== item.value && (
                      <span className="ms-2 text-xs px-1.5 py-0.5 rounded-full" style={{ background: 'rgba(245,158,11,0.1)', color: '#d97706' }}>
                        已修改
                      </span>
                    )}
                  </label>
                  {item.description && (
                    <p className="text-xs mb-2" style={adminTextMuted}>{item.description}</p>
                  )}
                  {renderField(item)}
                </div>
              ))}

              {/* Last updated info */}
              {currentItems[0]?.updatedAt && (
                <p className="text-xs pt-2" style={adminTextMuted}>
                  最后更新: {new Date(currentItems[0].updatedAt).toLocaleString('zh-CN')}
                </p>
              )}
            </div>
          )}

          {/* Save button */}
          <div className="mt-8 pt-6" style={{ borderTop: '1px solid var(--admin-border)' }}>
            <button
              onClick={handleSave}
              disabled={saving}
              className="px-6 py-2.5 text-sm font-medium rounded-2xl text-white active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
              style={{ background: '#18181b' }}
            >
              {saving ? '保存中...' : '保存设置'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
