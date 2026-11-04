'use client';

import { useMemo, useState } from 'react';
import { apiClient, type SettingItem } from '@/lib/api';
import { useAdminFetch } from '@/lib/useAdminFetch';
import { useFlashMessage } from '@/lib/useFlashMessage';
import { adminInputStyle, adminText, adminTextMuted, adminTextSecondary } from '@/lib/admin-theme';

const GROUP_LABELS: Record<string, string> = {
  SITE: '网站信息',
  UPLOAD: '上传设置',
  SECURITY: '安全设置',
};

/**
 * 这四项在设置表里有种子，但运行时没有读取方。文案与后端
 * {@code SystemSettingService.INEFFECTIVE_NOTES} 对齐；改它们会被 batchUpdate 拒绝。
 * registration_approval 不在此列。
 */
const READ_ONLY_NOTES: Record<string, string> = {
  jwt_expiration_hours:
    '只读，运行时不读取。令牌寿命来自 application.yml 的 jwt.expiration（JwtUtils 读取，默认 86400000 毫秒，即 24 小时）；绝对会话上限是 jwt.absolute-expiration（默认 7 天）。这里显示的是设置表里的记录，改它不会改变令牌寿命。',
  upload_max_size_mb:
    '只读，运行时不读取。容器上限来自 application.yml 的 spring.servlet.multipart.max-file-size 与 max-request-size（默认 500MB）；业务上限写死在 FileService（图片 10MB、视频 500MB、文档 50MB）。这里显示的是设置表里的记录，改它不会改变上传大小。',
  product_max_images:
    '只读，运行时不读取。产品图片张数由产品表单 FileUpload 的 maxFiles 决定（当前写死为 10）。这里显示的是设置表里的记录，改它不会改变可上传张数。',
  upload_allowed_types:
    '只读，运行时不读取，也不会接入 FileService 白名单。允许的扩展名按业务类型写死在 FileService：图片 jpg、jpeg、png、gif、webp；视频 mp4、avi、mov、wmv、flv；文档 pdf、doc、docx、xls、xlsx、ppt、pptx、txt。这里显示的是设置表里的记录。',
};

const GROUP_ORDER = ['SITE', 'UPLOAD', 'SECURITY'];

export default function AdminSettings() {
  const { message: successMsg, show: showSuccess } = useFlashMessage();
  const [activeGroup, setActiveGroup] = useState('SITE');
  const [saving, setSaving] = useState(false);

  // 取数走 lib/useAdminFetch（OP-12）：effect 里不再直接 setState，也不需要白条 disable。
  const { data: settings, loading, error, setError, mutate } = useAdminFetch(
    async () => {
      const res = await apiClient.getSettings();
      if (!res.success || !res.data) throw new Error(res.message || '获取设置失败');
      return res.data;
    },
    [],
    '获取设置失败',
  );

  /**
   * 编辑态改成"草稿为空时以服务端值为初值"的派生写法。
   *
   * 旧写法在 effect 里 `setEditing(initial)`：既触发 set-state-in-effect，又必须保证
   * "取数成功"和"初始化表单"两件事永远成对出现。派生之后，基线由数据自己算出来，
   * 没有"忘了初始化"这种可能——改完保存只需把草稿清空即回到新基线。
   */
  const baseline = useMemo(() => {
    const initial: Record<string, string> = {};
    for (const items of Object.values(settings?.groups || {})) {
      for (const item of items) initial[item.key] = item.value;
    }
    return initial;
  }, [settings]);

  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const editing = draft ?? baseline;
  const updateField = (key: string, value: string) => setDraft({ ...editing, [key]: value });

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      // Only send changed values
      const changed: Record<string, string> = {};
      const groups = settings?.groups || {};
      for (const items of Object.values(groups)) {
        for (const item of items) {
          // 四项死开关即使被改过本地草稿也不提交：后端会整批拒绝，连同 registration_approval。
          if (READ_ONLY_NOTES[item.key]) continue;
          // `editing[item.key]` 可能缺键（同字段渲染处的 `?? item.value` 口径）。缺键＝没有本地编辑，
          // 跳过即可——旧写法会把 `undefined` 塞进 changed 再发给后端。
          const next = editing[item.key];
          if (next !== undefined && next !== item.value) {
            changed[item.key] = next;
          }
        }
      }
      if (Object.keys(changed).length === 0) {
        showSuccess('没有需要保存的更改');
        setSaving(false);
        return;
      }
      const res = await apiClient.updateSettings(changed);
      if (res.success && res.data) {
        // 收进局部常量：闭包里 TS 才会保住非空收窄（属性访问的收窄不进回调）。
        const updated = res.data;
        // 用响应里的最新值就地替换，不再多发一次取数（也不会闪一次骨架），
        // 然后清空草稿——编辑态随即回到新基线。
        mutate(() => updated);
        setDraft(null);
        showSuccess('设置已保存');
      }
    } catch (e) {
      const message = e instanceof Error ? e.message.trim() : '';
      setError(message || '保存失败');
    } finally {
      setSaving(false);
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

  const groups = settings?.groups || {};
  const currentItems = groups[activeGroup] || [];

  const renderField = (item: SettingItem) => {
    const value = editing[item.key] ?? item.value;
    const hasChanged = value !== item.value;
    const inputId = `setting-${item.key}`;
    const readOnlyNote = READ_ONLY_NOTES[item.key];

    if (readOnlyNote) {
      const isNumber = item.type === 'NUMBER';
      return (
        <input
          id={inputId}
          type={isNumber ? 'number' : 'text'}
          value={value}
          readOnly
          disabled
          aria-readonly="true"
          aria-describedby={`${inputId}-note`}
          className={`w-full px-4 py-2.5 rounded-2xl text-sm ${isNumber ? 'max-w-xs' : 'max-w-xl'}`}
          style={{ ...adminInputStyle, color: 'var(--admin-text-muted)' }}
        />
      );
    }

    switch (item.type) {
      case 'BOOLEAN':
        return (
          <div className="flex items-center gap-3" key={item.key}>
            <button
              id={inputId}
              type="button"
              aria-pressed={value === 'true'}
              onClick={() => updateField(item.key, value === 'true' ? 'false' : 'true')}
              className="relative w-11 h-6 rounded-full transition-colors duration-200 cursor-pointer flex-shrink-0"
              style={{
                background: value === 'true' ? 'var(--success)' : 'var(--border)',
              }}>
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
            id={inputId}
            type="number"
            value={value}
            onChange={e => updateField(item.key, e.target.value)}
            className="w-full max-w-xs px-4 py-2.5 rounded-2xl text-sm transition-colors"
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
            id={inputId}
            type="text"
            value={value}
            onChange={e => updateField(item.key, e.target.value)}
            className="w-full max-w-md px-4 py-2.5 rounded-2xl text-sm transition-colors"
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
        <h1 className="text-h3 font-bold" style={adminText}>系统设置</h1>
        <p className="text-body-sm mt-1" style={adminTextSecondary}>管理网站信息与注册审核。上传限制、允许的文件类型和令牌寿命为只读，实际来源写在对应项下面。</p>
      </div>

      {successMsg && (
        <div className="p-3 rounded-2xl text-sm" style={{ background: 'var(--admin-green-bg)', color: 'var(--admin-green)' }}>
          {successMsg}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-2xl text-sm flex items-center gap-2" style={{ background: 'rgba(239,68,68,0.08)', color: 'var(--danger)' }}>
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
                className={`w-full text-start px-3 py-2.5 rounded-2xl text-sm font-medium transition-colors cursor-pointer ${
                  activeGroup === g
                    ? 'bg-[var(--admin-bg-hover)] text-[var(--admin-blue)]'
                    : 'text-[var(--admin-text-secondary)] hover:text-[var(--admin-text)]'
                }`}>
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
              {currentItems.map(item => {
                const readOnlyNote = READ_ONLY_NOTES[item.key];
                const inputId = `setting-${item.key}`;
                return (
                <div key={item.key}>
                  <div className="flex items-center mb-1.5">
                    <label htmlFor={inputId} className="text-sm font-medium" style={adminText}>
                      {item.label}
                    </label>
                    {readOnlyNote ? (
                      <span className="ms-2 text-xs px-1.5 py-0.5 rounded-full" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-muted)' }}>
                        只读
                      </span>
                    ) : editing[item.key] !== item.value && (
                      <span className="ms-2 text-xs px-1.5 py-0.5 rounded-full" style={{ background: 'var(--warning-soft)', color: 'var(--warning)' }}>
                        已修改
                      </span>
                    )}
                  </div>
                  {readOnlyNote ? (
                    <p id={`${inputId}-note`} className="text-xs mb-2" style={adminTextSecondary}>{readOnlyNote}</p>
                  ) : item.description && (
                    <p className="text-xs mb-2" style={adminTextSecondary}>{item.description}</p>
                  )}
                  {renderField(item)}
                </div>
                );
              })}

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
              style={{ background: 'var(--ink)' }}>
              {saving ? '保存中...' : '保存设置'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
