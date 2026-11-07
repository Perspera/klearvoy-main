'use client';

import { useState, type ReactNode } from 'react';
import { apiClient, type MailConfig, type MailConfigUpdate } from '@/lib/api';
import { useAdminFetch } from '@/lib/useAdminFetch';
import { useFlashMessage } from '@/lib/useFlashMessage';
import { adminText, adminTextMuted, adminTextSecondary } from '@/lib/admin-theme';
import { AdminBanner } from '@/components/admin/AdminListChrome';

/**
 * 系统设置里的「邮件」页。可热更项写入本机配置文件；密码输入框始终为空，
 * 不把掩码填回去，避免把星号当成新密码提交。
 */
export function MailSettingsPanel() {
  const { message: successMsg, show: showSuccess } = useFlashMessage();
  const [saving, setSaving] = useState(false);
  const [password, setPassword] = useState('');
  const [clearPassword, setClearPassword] = useState(false);
  const [draft, setDraft] = useState<MailConfig | null>(null);

  const { data, loading, error, setError, mutate } = useAdminFetch(
    async () => {
      const res = await apiClient.getMailConfig();
      if (!res.success || !res.data) throw new Error(res.message || '获取邮件配置失败');
      return res.data;
    },
    [],
    '获取邮件配置失败',
  );

  const form = draft ?? data;

  const update = (patch: Partial<MailConfig>) => {
    if (!form) return;
    setDraft({ ...form, ...patch });
  };

  const handleSave = async () => {
    if (!form) return;
    setSaving(true);
    setError('');
    try {
      const body: MailConfigUpdate = {
        enabled: form.enabled,
        host: form.host,
        port: form.port,
        username: form.username,
        from: form.from,
        starttls: form.starttls,
        adminRecipients: form.adminRecipients,
        maxAttempts: form.maxAttempts,
        batchSize: form.batchSize,
      };
      if (clearPassword) body.clearPassword = true;
      else if (password.trim()) body.password = password;
      const res = await apiClient.updateMailConfig(body);
      if (res.success && res.data) {
        const updated = res.data;
        mutate(() => updated);
        setDraft(null);
        setPassword('');
        setClearPassword(false);
        showSuccess('邮件配置已保存，下一轮投递即生效');
      }
    } catch (e) {
      const message = e instanceof Error ? e.message.trim() : '';
      setError(message || '保存失败');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !form) {
    return (
      <div>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="mb-3 h-10 animate-pulse rounded-2xl" style={{ background: 'var(--surface)' }} />
        ))}
      </div>
    );
  }

  const writable = form.settingsFileWritable;
  const passwordHint = form.hasPassword
    ? `已设置（${form.passwordSource === 'file' ? '来自后台保存的配置文件' : '来自环境变量'}），留空表示不修改`
    : '未设置。用户名留空时可以不填密码';

  return (
    <div className="space-y-5">
      {successMsg && <AdminBanner tone="ok">{successMsg}</AdminBanner>}
      {error && <AdminBanner tone="err" onClose={() => setError('')}>{error}</AdminBanner>}
      {!writable && (
        <AdminBanner tone="err">
          配置文件当前不可写：{form.settingsFile}。保存会失败。请让应用用户能创建该目录。
        </AdminBanner>
      )}
      <p className="text-xs" style={adminTextSecondary}>
        主机、发件地址、密码和收件人保存在本机 {form.settingsFile}，优先于环境变量，保存后不用重启。
        密码不会回显。投递间隔和首次等待仍只读环境变量，改完要重启后端。
      </p>

      <Toggle
        id="mail-enabled"
        label="启用发信"
        pressed={form.enabled}
        onClick={() => update({ enabled: !form.enabled })}
      />

      <Field id="mail-host" label="SMTP 主机" hint="启用时必填。只写主机名或 IP，不要带 smtp://。">
        <input id="mail-host" className="admin-input max-w-md text-sm" value={form.host}
          onChange={e => update({ host: e.target.value })} autoComplete="off" />
      </Field>
      <Field id="mail-port" label="端口" hint="默认 587。">
        <input id="mail-port" type="number" min={1} max={65535} className="admin-input max-w-xs text-sm"
          value={form.port} onChange={e => update({ port: Number(e.target.value) })} />
      </Field>
      <Field id="mail-username" label="用户名" hint="留空表示不走 SMTP 认证。">
        <input id="mail-username" className="admin-input max-w-md text-sm" value={form.username}
          onChange={e => update({ username: e.target.value })} autoComplete="off" />
      </Field>
      <Field id="mail-password" label="密码" hint={passwordHint}>
        <input id="mail-password" type="password" className="admin-input max-w-md text-sm"
          value={password} onChange={e => setPassword(e.target.value)}
          autoComplete="new-password" spellCheck={false}
          placeholder={form.hasPassword ? '••••••••' : ''} />
        {form.hasPassword && (
          <label className="mt-2 flex items-center gap-2 text-sm" style={adminText}>
            <input type="checkbox" checked={clearPassword} onChange={e => setClearPassword(e.target.checked)} />
            清除已保存的密码
          </label>
        )}
      </Field>
      <Field id="mail-from" label="发件地址" hint="启用时必填。">
        <input id="mail-from" type="email" className="admin-input max-w-md text-sm" value={form.from}
          onChange={e => update({ from: e.target.value })} autoComplete="off" />
      </Field>
      <Toggle id="mail-starttls" label="STARTTLS" pressed={form.starttls}
        onClick={() => update({ starttls: !form.starttls })} />
      <Field id="mail-admins" label="管理员收件人" hint="逗号分隔。留空则发给所有已启用的管理员。">
        <input id="mail-admins" className="admin-input max-w-xl text-sm" value={form.adminRecipients}
          onChange={e => update({ adminRecipients: e.target.value })} autoComplete="off" />
      </Field>
      <Field id="mail-attempts" label="最大尝试次数" hint="1 到 20。失败后退避 1、5、15、60 分钟。">
        <input id="mail-attempts" type="number" min={1} max={20} className="admin-input max-w-xs text-sm"
          value={form.maxAttempts} onChange={e => update({ maxAttempts: Number(e.target.value) })} />
      </Field>
      <Field id="mail-batch" label="每轮封数" hint="1 到 100。">
        <input id="mail-batch" type="number" min={1} max={100} className="admin-input max-w-xs text-sm"
          value={form.batchSize} onChange={e => update({ batchSize: Number(e.target.value) })} />
      </Field>

      <Field id="mail-interval" label="投递间隔（毫秒）" hint="只读，来自 MAIL_DISPATCH_INTERVAL_MS。改环境变量后要重启。">
        <input id="mail-interval" type="number" className="admin-input max-w-xs text-sm" readOnly disabled
          aria-readonly="true" value={form.dispatchIntervalMs}
          style={{ color: 'var(--muted)', background: 'var(--surface)' }} />
      </Field>
      <Field id="mail-initial" label="首次等待（毫秒）" hint="只读，来自 MAIL_DISPATCH_INITIAL_DELAY_MS。改环境变量后要重启。">
        <input id="mail-initial" type="number" className="admin-input max-w-xs text-sm" readOnly disabled
          aria-readonly="true" value={form.dispatchInitialDelayMs}
          style={{ color: 'var(--muted)', background: 'var(--surface)' }} />
      </Field>

      <div className="admin-sheet-bar">
        <button type="button" onClick={handleSave} disabled={saving || !writable}
          className="admin-btn-primary cursor-pointer text-sm disabled:opacity-50">
          {saving ? '保存中...' : '保存邮件配置'}
        </button>
        <span className="text-xs" style={adminTextMuted}>
          {form.settingsFileExists ? '配置文件已存在' : '保存时会创建配置文件'}
        </span>
      </div>
    </div>
  );
}

function Field({ id, label, hint, children }: { id: string; label: string; hint: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium" style={adminText}>{label}</label>
      <p className="mb-2 text-xs" style={adminTextSecondary}>{hint}</p>
      {children}
    </div>
  );
}

function Toggle({ id, label, pressed, onClick }: { id: string; label: string; pressed: boolean; onClick: () => void }) {
  return (
    <div>
      <span id={`${id}-label`} className="mb-1.5 block text-sm font-medium" style={adminText}>{label}</span>
      <button id={id} type="button" aria-pressed={pressed} aria-labelledby={`${id}-label`} onClick={onClick}
        className="relative h-6 w-11 shrink-0 cursor-pointer rounded-full"
        style={{ background: pressed ? 'var(--accent)' : 'var(--border)' }}>
        <span className="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm"
          style={{ insetInlineStart: pressed ? 'calc(100% - 1.375rem)' : '0.125rem' }} />
      </button>
      <span className="ms-3 text-sm" style={adminText}>{pressed ? '开启' : '关闭'}</span>
    </div>
  );
}
