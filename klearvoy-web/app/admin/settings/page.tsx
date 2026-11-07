'use client';

import { useMemo, useState } from 'react';
import { apiClient, type SettingItem } from '@/lib/api';
import { useAdminFetch } from '@/lib/useAdminFetch';
import { useFlashMessage } from '@/lib/useFlashMessage';
import { adminText, adminTextMuted, adminTextSecondary } from '@/lib/admin-theme';
import { AdminPageHead } from '@/components/admin/AdminPageHead';
import { AdminBanner, AdminPill } from '@/components/admin/AdminListChrome';
import { MailSettingsPanel } from '@/components/admin/MailSettingsPanel';

const GROUP_LABELS: Record<string, string> = {
  SITE: '网站信息',
  UPLOAD: '上传设置',
  SECURITY: '安全设置',
  MAIL: '邮件',
};

/**
 * 这九项在设置表里有种子，但运行时没有读取方。文案与后端
 * {@code SystemSettingService.INEFFECTIVE_NOTES} 对齐；改它们会被 batchUpdate 拒绝。
 * registration_approval 不在此列。不要改成让公开站读取站点名、描述或联系方式。
 */
const READ_ONLY_NOTES: Record<string, string> = {
  site_name:
    '只读，运行时不读取。站名写死在导航栏与页脚（KLEARVOY）、app/layout.tsx 的 metadata（title、applicationName）和 app/shared-metadata.ts 的 siteName（Klearvoy Hardware）。这里显示的是设置表里的记录，改它不会改变前台站名。',
  site_description:
    '只读，运行时不读取。首页副标题与页脚简介来自各语言包（home.heroSubtitle、footer.description）；全站 SEO 描述写死在 app/layout.tsx 的 metadata.description，各页描述来自语言包的 metaDescription。这里显示的是设置表里的记录，改它不会改变前台文案或 SEO。',
  contact_email:
    '只读，运行时不读取。联系邮箱写死为 info@klearvoy.com：页脚 components/layout/Footer.tsx、联系页 app/contact/ContactClient.tsx、根布局 JSON-LD，以及各语言包隐私政策正文。这里显示的是设置表里的记录，改它不会改变前台邮箱。',
  contact_phone:
    '只读，运行时不读取。电话与 WhatsApp 写死为 +86 198 7859 9413（wa.me/8619878599413）：页脚 Footer.tsx、联系页 ContactClient.tsx、根布局 JSON-LD 的 contactPoint.telephone。这里显示的是设置表里的记录，改它不会改变前台号码。',
  contact_address:
    '只读，运行时不读取。联系页与页脚地址来自各语言包的 contact.address；结构化地址写死在 app/layout.tsx 的 JSON-LD PostalAddress。这里显示的是设置表里的记录，改它不会改变前台地址。',
  jwt_expiration_hours:
    '只读，运行时不读取。令牌寿命来自 application.yml 的 jwt.expiration（JwtUtils 读取，默认 86400000 毫秒，即 24 小时）；绝对会话上限是 jwt.absolute-expiration（默认 7 天）。这里显示的是设置表里的记录，改它不会改变令牌寿命。',
  upload_max_size_mb:
    '只读，运行时不读取。容器上限来自 application.yml 的 spring.servlet.multipart.max-file-size 与 max-request-size（默认 500MB）；业务上限写死在 FileService（图片 10MB、视频 500MB、文档 50MB）。这里显示的是设置表里的记录，改它不会改变上传大小。',
  product_max_images:
    '只读，运行时不读取。产品图片张数由产品表单 FileUpload 的 maxFiles 决定（当前写死为 10）。这里显示的是设置表里的记录，改它不会改变可上传张数。',
  upload_allowed_types:
    '只读，运行时不读取，也不会接入 FileService 白名单。允许的扩展名按业务类型写死在 FileService：图片 jpg、jpeg、png、gif、webp；视频 mp4、avi、mov、wmv、flv；文档 pdf、doc、docx、xls、xlsx、ppt、pptx、txt。这里显示的是设置表里的记录。',
};

const GROUP_ORDER = ['SITE', 'UPLOAD', 'SECURITY', 'MAIL'];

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
          // 只读项即使被改过本地草稿也不提交：后端会整批拒绝，连同 registration_approval。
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
      <div>
        <div className="mb-3 h-8 w-40 animate-pulse rounded-full" style={{ background: 'var(--surface-raised)' }} />
        <div className="admin-paper p-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="mb-3 h-10 animate-pulse rounded-2xl" style={{ background: 'var(--surface)' }} />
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
          className={`admin-input text-sm ${isNumber ? 'max-w-xs' : 'max-w-xl'}`}
          style={{ color: 'var(--muted)', background: 'var(--surface)' }}
        />
      );
    }

    const dirtyStyle = hasChanged ? { borderColor: 'var(--accent)' } : undefined;

    switch (item.type) {
      case 'BOOLEAN':
        return (
          <div className="flex items-center gap-3">
            <button
              id={inputId}
              type="button"
              aria-pressed={value === 'true'}
              onClick={() => updateField(item.key, value === 'true' ? 'false' : 'true')}
              className="relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors duration-200"
              style={{
                background: value === 'true' ? 'var(--accent)' : 'var(--border)',
              }}>
              <span
                className="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm"
                style={{
                  insetInlineStart: value === 'true' ? 'calc(100% - 1.375rem)' : '0.125rem',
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
            className="admin-input max-w-xs text-sm"
            style={dirtyStyle}
          />
        );

      default: // STRING
        return (
          <input
            id={inputId}
            type="text"
            value={value}
            onChange={e => updateField(item.key, e.target.value)}
            className="admin-input max-w-md text-sm"
            style={dirtyStyle}
          />
        );
    }
  };

  return (
    <div>
      <AdminPageHead
        eyebrow="系统"
        title="系统设置"
        meta="注册审核和审核邮件可改。网站名称、描述和联系方式，以及上传限制、允许的文件类型和令牌寿命为只读，实际来源写在对应项下面。"
      />

      {successMsg && <AdminBanner tone="ok">{successMsg}</AdminBanner>}
      {error && <AdminBanner tone="err" onClose={() => setError('')}>{error}</AdminBanner>}

      <div className="admin-paper">
        <div className="admin-toolbar">
          <div className="admin-seg" role="group" aria-label="设置分组">
            {GROUP_ORDER.map(g => (
              <button
                key={g}
                type="button"
                aria-pressed={activeGroup === g}
                onClick={() => setActiveGroup(g)}
                className="cursor-pointer">
                {GROUP_LABELS[g]}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-5 px-4 py-5">
          <h2 className="text-sm font-semibold" style={adminText}>
            {GROUP_LABELS[activeGroup]}
          </h2>

          {activeGroup === 'MAIL' ? (
            <MailSettingsPanel />
          ) : currentItems.length === 0 ? (
            <p className="text-sm" style={adminTextMuted}>该分组暂无设置项</p>
          ) : (
            currentItems.map(item => {
              const readOnlyNote = READ_ONLY_NOTES[item.key];
              const inputId = `setting-${item.key}`;
              return (
                <div key={item.key}>
                  <div className="mb-1.5 flex items-center">
                    <label htmlFor={inputId} className="text-sm font-medium" style={adminText}>
                      {item.label}
                    </label>
                    {readOnlyNote ? (
                      <span className="ms-2"><AdminPill tone="off">只读</AdminPill></span>
                    ) : (editing[item.key] ?? item.value) !== item.value && (
                      <span className="ms-2"><AdminPill>已修改</AdminPill></span>
                    )}
                  </div>
                  {readOnlyNote ? (
                    <p id={`${inputId}-note`} className="mb-2 text-xs" style={adminTextSecondary}>{readOnlyNote}</p>
                  ) : item.description && (
                    <p className="mb-2 text-xs" style={adminTextSecondary}>{item.description}</p>
                  )}
                  {renderField(item)}
                </div>
              );
            })
          )}

          {currentItems[0]?.updatedAt && (
            <p className="pt-2 text-xs" style={adminTextMuted}>
              最后更新: {new Date(currentItems[0].updatedAt).toLocaleString('zh-CN')}
            </p>
          )}
        </div>

        {activeGroup !== 'MAIL' && (
          <div className="admin-sheet-bar">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="admin-btn-primary cursor-pointer text-sm disabled:opacity-50">
              {saving ? '保存中...' : '保存设置'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
