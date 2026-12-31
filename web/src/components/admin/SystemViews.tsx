import { useEffect, useState } from 'preact/hooks';
import {
  adminFetch,
  LOG_ACTION_LABELS,
  LOG_TARGET_LABELS,
  SETTING_GROUP_LABELS,
  SETTING_KEY_META,
} from './adminApi';

interface Props {
  onToast: (msg: string, isErr?: boolean) => void;
}

export function DictView({ onToast }: Props) {
  const [tab, setTab] = useState<'category' | 'style' | 'finish' | 'material' | 'install_method' | 'series'>('category');
  const [items, setItems] = useState<any[]>([]);
  const [editing, setEditing] = useState<any | null>(null);

  async function load() {
    try {
      const data =
        tab === 'series'
          ? await adminFetch('/api/klearvoy/admin/series')
          : await adminFetch(`/api/klearvoy/admin/dictionaries?type=${tab}`);
      setItems(data.items || []);
    } catch (e: any) {
      onToast(e.message, true);
    }
  }
  useEffect(() => { load(); }, [tab]);

  async function save() {
    if (!editing) return;
    try {
      const path = tab === 'series' ? '/api/klearvoy/admin/series' : '/api/klearvoy/admin/dictionaries';
      const body =
        tab === 'series'
          ? { slug: editing.slug, sort_order: Number(editing.sort_order) || 0, i18n: editing.i18n }
          : { type: tab, code: editing.code, sort_order: Number(editing.sort_order) || 0, i18n: editing.i18n };
      if (editing.isNew) {
        await adminFetch(path, { method: 'POST', body: JSON.stringify(body) });
      } else {
        await adminFetch(`${path}/${editing.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      }
      onToast('字典已保存');
      setEditing(null);
      load();
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  return (
    <div>
      <div class="admin-top">
        <div>
          <h1 class="admin-page-title">字典与系列管理</h1>
          <p class="admin-top-meta">统一管理类目 / 风格 / 表面处理 / 材质 / 安装方式及结构系列</p>
        </div>
        <button
          type="button"
          class="admin-btn-primary"
          onClick={() =>
            setEditing({
              isNew: true,
              code: '',
              slug: '',
              sort_order: 0,
              i18n: { en: { name: '', review_status: 'REVIEWED' }, zh: { name: '', review_status: 'REVIEWED' } },
            })
          }
        >
          + 新增项
        </button>
      </div>

      <div class="admin-paper">
        <div class="admin-toolbar">
          {[
            ['category', '类目'],
            ['style', '风格'],
            ['finish', '表面处理'],
            ['material', '材质'],
            ['install_method', '安装方式'],
            ['series', '结构系列'],
          ].map(([k, l]) => (
            <button key={k} type="button" onClick={() => setTab(k as any)} class={`admin-lang-tab ${tab === k ? 'active' : ''}`}>
              {l}
            </button>
          ))}
        </div>

        <table class="admin-table">
          <thead><tr><th>编码 / 路径标识</th><th>中文</th><th>英文</th><th>排序</th><th>操作</th></tr></thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.id}>
                <td><code>{it.code || it.slug}</code></td>
                <td>{it.i18n?.zh?.name || '-'}</td>
                <td>{it.i18n?.en?.name || '-'}</td>
                <td>{it.sort_order}</td>
                <td><button type="button" class="admin-btn-ghost" style="min-height:28px;font-size:12px" onClick={() => setEditing({ ...it, isNew: false })}>编辑</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <div class="admin-drawer-root">
          <button type="button" class="admin-drawer-overlay" onClick={() => setEditing(null)} />
          <div class="admin-drawer">
            <div class="admin-drawer-head">
              <h2>{editing.isNew ? '新增字典项' : '编辑字典项'}</h2>
              <button type="button" class="admin-btn-ghost" onClick={() => setEditing(null)}>关闭</button>
            </div>
            <div class="admin-drawer-body" style="display:grid;gap:10px">
              <label style="font-size:12px">{tab === 'series' ? '路径标识' : '编码'}
                <input
                  class="admin-input mt-1"
                  value={tab === 'series' ? editing.slug || '' : editing.code || ''}
                  onInput={(e) => setEditing({ ...editing, [tab === 'series' ? 'slug' : 'code']: (e.target as HTMLInputElement).value })}
                />
              </label>
              <label style="font-size:12px">排序
                <input class="admin-input mt-1" type="number" value={editing.sort_order || 0} onInput={(e) => setEditing({ ...editing, sort_order: Number((e.target as HTMLInputElement).value) })} />
              </label>
              <label style="font-size:12px">英文名称
                <input
                  class="admin-input mt-1"
                  value={editing.i18n?.en?.name || ''}
                  onInput={(e) =>
                    setEditing({
                      ...editing,
                      i18n: { ...editing.i18n, en: { ...editing.i18n?.en, name: (e.target as HTMLInputElement).value, review_status: 'REVIEWED' } },
                    })
                  }
                />
              </label>
              <label style="font-size:12px">中文名称
                <input
                  class="admin-input mt-1"
                  value={editing.i18n?.zh?.name || ''}
                  onInput={(e) =>
                    setEditing({
                      ...editing,
                      i18n: { ...editing.i18n, zh: { ...editing.i18n?.zh, name: (e.target as HTMLInputElement).value, review_status: 'REVIEWED' } },
                    })
                  }
                />
              </label>
            </div>
            <div class="admin-drawer-foot">
              <button type="button" class="admin-btn-ghost" onClick={() => setEditing(null)}>取消</button>
              <button type="button" class="admin-btn-primary" onClick={save}>保存</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function LogsView({ onToast }: Props) {
  const [items, setItems] = useState<any[]>([]);
  const [action, setAction] = useState('');

  async function load() {
    try {
      const qs = action ? `?action=${action}&size=100` : '?size=100';
      const data = await adminFetch(`/api/klearvoy/admin/logs${qs}`);
      setItems(data.items || []);
    } catch (e: any) {
      onToast(e.message, true);
    }
  }
  useEffect(() => { load(); }, [action]);

  return (
    <div>
      <div class="admin-top">
        <div>
          <h1 class="admin-page-title">操作日志</h1>
          <p class="admin-top-meta">全局写操作自动审计，超 12 个月日志由定时任务归档至对象存储</p>
        </div>
      </div>

      <div class="admin-paper">
        <div class="admin-toolbar">
          <select class="admin-select" style="width:150px" value={action} onChange={(e) => setAction((e.target as HTMLSelectElement).value)}>
            <option value="">全部动作</option>
            <option value="CREATE">新增</option>
            <option value="UPDATE">更新</option>
            <option value="DELETE">删除</option>
            <option value="RESTORE">恢复</option>
            <option value="PURGE">彻底清理</option>
            <option value="LOGIN">登录</option>
            <option value="TRANSLATE">智能翻译</option>
            <option value="EXPORT">导出</option>
          </select>
        </div>
        <table class="admin-table">
          <thead><tr><th>时间</th><th>操作人</th><th>动作</th><th>对象</th><th>详情</th></tr></thead>
          <tbody>
            {items.map((l) => (
              <tr key={l.id}>
                <td style="font-size:12px;color:var(--muted);white-space:nowrap">{(l.created || '').slice(0, 19)}</td>
                <td>{l.operator_name === 'system' ? '系统' : (l.operator_name || '系统')}</td>
                <td><span class="admin-pill accent">{LOG_ACTION_LABELS[l.action] || l.action}</span></td>
                <td>{LOG_TARGET_LABELS[l.target_type] || l.target_type} · {l.target_name}</td>
                <td style="font-size:12px;color:var(--slate)">{l.detail}</td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr><td colSpan={5} style="text-align:center;color:var(--muted);padding:32px">暂无日志记录</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SettingsView({ onToast }: Props) {
  const [groups, setGroups] = useState<Record<string, any[]>>({});
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const [mail, setMail] = useState({
    smtp_enabled: false,
    mail_enabled: false,
    host: '',
    port: 587,
    tls: true,
    username: '',
    password: '',
    has_password: false,
    clear_password: false,
    sender_name: 'Klearvoy',
    sender_address: '',
    admin_recipients: '',
  });
  const [outbox, setOutbox] = useState({ pending: 0, sent: 0, failed: 0 });
  const [savingMail, setSavingMail] = useState(false);
  const [testTo, setTestTo] = useState('');
  const [sendingTest, setSendingTest] = useState(false);

  async function load() {
    try {
      const [data, mailData] = await Promise.all([
        adminFetch('/api/klearvoy/admin/settings'),
        adminFetch('/api/klearvoy/admin/mail'),
      ]);
      setGroups(data.groups || {});
      const initial: Record<string, string> = {};
      Object.values(data.groups || {}).forEach((list: any) => {
        for (const item of list) initial[item.key] = item.value;
      });
      setDraft(initial);
      if (mailData?.smtp) {
        setMail({
          smtp_enabled: !!mailData.smtp.enabled,
          mail_enabled: !!mailData.mail_enabled,
          host: mailData.smtp.host || '',
          port: Number(mailData.smtp.port) || 587,
          tls: mailData.smtp.tls !== false,
          username: mailData.smtp.username || '',
          password: mailData.smtp.has_password ? '***' : '',
          has_password: !!mailData.smtp.has_password,
          clear_password: false,
          sender_name: mailData.smtp.sender_name || 'Klearvoy',
          sender_address: mailData.smtp.sender_address || '',
          admin_recipients: mailData.admin_recipients || '',
        });
      }
      if (mailData?.outbox) setOutbox(mailData.outbox);
    } catch (e: any) {
      onToast(e.message, true);
    }
  }
  useEffect(() => { load(); }, []);

  async function saveMail() {
    setSavingMail(true);
    try {
      await adminFetch('/api/klearvoy/admin/mail', {
        method: 'PUT',
        body: JSON.stringify({
          smtp_enabled: mail.smtp_enabled,
          mail_enabled: mail.mail_enabled,
          host: mail.host,
          port: Number(mail.port) || 587,
          tls: mail.tls,
          username: mail.username,
          password: mail.password,
          clear_password: mail.clear_password,
          sender_name: mail.sender_name,
          sender_address: mail.sender_address,
          admin_recipients: mail.admin_recipients,
        }),
      });
      onToast('发信与审核通知配置已保存');
      load();
    } catch (e: any) {
      onToast(e.message, true);
    } finally {
      setSavingMail(false);
    }
  }

  async function sendTestMail() {
    if (!testTo.trim()) {
      onToast('请先填写测试收件邮箱', true);
      return;
    }
    setSendingTest(true);
    try {
      await adminFetch('/api/klearvoy/admin/mail/test', {
        method: 'POST',
        body: JSON.stringify({ to: testTo.trim() }),
      });
      onToast(`测试邮件已发送至 ${testTo.trim()}`);
    } catch (e: any) {
      onToast(e.message, true);
    } finally {
      setSendingTest(false);
    }
  }

  async function save() {
    setSaving(true);
    try {
      const items = Object.entries(draft).map(([key, value]) => ({ key, value }));
      await adminFetch('/api/klearvoy/admin/settings', { method: 'PUT', body: JSON.stringify({ items }) });
      onToast('系统设置已保存');
      load();
    } catch (e: any) {
      onToast(e.message, true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div class="admin-top">
        <div>
          <h1 class="admin-page-title">系统设置</h1>
          <p class="admin-top-meta">敏感密钥自动脱敏为 ***（保留 *** 保存不会覆盖原值）；配置发布令牌后可一键触发前台静态站构建</p>
        </div>
        <button type="button" class="admin-btn-primary" disabled={saving} onClick={save}>
          {saving ? '保存中...' : '保存全部设置'}
        </button>
      </div>

      <div class="admin-paper" style="margin-bottom:16px">
        <div class="admin-toolbar" style="justify-content:space-between;flex-wrap:wrap;gap:8px">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <strong>邮件发信与审核通知配置</strong>
            <span class="admin-pill">待发 {outbox.pending}</span>
            <span class="admin-pill accent">已发 {outbox.sent}</span>
            <span class="admin-pill" style={outbox.failed > 0 ? 'color:#b42318;border-color:#fecdca;background:#fef3f2' : undefined}>失败 {outbox.failed}</span>
          </div>
          <button type="button" class="admin-btn-primary" disabled={savingMail} onClick={saveMail}>
            {savingMail ? '保存中...' : '保存邮件配置'}
          </button>
        </div>
        <div class="admin-paper-pad" style="display:grid;gap:12px">
          <div style="display:flex;gap:20px;flex-wrap:wrap;font-size:13px">
            <label style="display:flex;align-items:center;gap:6px">
              <input type="checkbox" checked={mail.smtp_enabled} onChange={(e) => setMail({ ...mail, smtp_enabled: (e.target as HTMLInputElement).checked })} />
              启用邮件发信服务
            </label>
            <label style="display:flex;align-items:center;gap:6px">
              <input type="checkbox" checked={mail.mail_enabled} onChange={(e) => setMail({ ...mail, mail_enabled: (e.target as HTMLInputElement).checked })} />
              启用注册审核邮件队列
            </label>
            <label style="display:flex;align-items:center;gap:6px">
              <input type="checkbox" checked={mail.tls} onChange={(e) => setMail({ ...mail, tls: (e.target as HTMLInputElement).checked })} />
              启用加密传输（常用端口 465 / 587）
            </label>
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px">
            <label style="display:grid;gap:4px;font-size:13px">
              <span>发信服务器主机</span>
              <input class="admin-input" placeholder="如 smtp.exmail.qq.com" value={mail.host} onInput={(e) => setMail({ ...mail, host: (e.target as HTMLInputElement).value })} />
            </label>
            <label style="display:grid;gap:4px;font-size:13px">
              <span>端口</span>
              <input class="admin-input" type="number" value={mail.port} onInput={(e) => setMail({ ...mail, port: Number((e.target as HTMLInputElement).value) || 587 })} />
            </label>
            <label style="display:grid;gap:4px;font-size:13px">
              <span>发信账号</span>
              <input class="admin-input" value={mail.username} onInput={(e) => setMail({ ...mail, username: (e.target as HTMLInputElement).value })} />
            </label>
            <label style="display:grid;gap:4px;font-size:13px">
              <span>密码 / 授权码</span>
              <input class="admin-input" type="password" placeholder={mail.has_password ? '留 *** 保留原密码' : '输入密码或授权码'} value={mail.password} onInput={(e) => setMail({ ...mail, password: (e.target as HTMLInputElement).value, clear_password: false })} />
            </label>
            <label style="display:grid;gap:4px;font-size:13px">
              <span>发件人名称</span>
              <input class="admin-input" value={mail.sender_name} onInput={(e) => setMail({ ...mail, sender_name: (e.target as HTMLInputElement).value })} />
            </label>
            <label style="display:grid;gap:4px;font-size:13px">
              <span>发件人邮箱</span>
              <input class="admin-input" placeholder="no-reply@klearvoy.com" value={mail.sender_address} onInput={(e) => setMail({ ...mail, sender_address: (e.target as HTMLInputElement).value })} />
            </label>
          </div>
          <label style="display:grid;gap:4px;font-size:13px">
            <span>管理员通知收件箱（多个邮箱用英文逗号分隔）</span>
            <input class="admin-input" placeholder="info@klearvoy.com, admin@klearvoy.com" value={mail.admin_recipients} onInput={(e) => setMail({ ...mail, admin_recipients: (e.target as HTMLInputElement).value })} />
          </label>
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding-top:4px;border-top:1px solid var(--border)">
            <input class="admin-input" style="max-width:260px" placeholder="测试收件邮箱" value={testTo} onInput={(e) => setTestTo((e.target as HTMLInputElement).value)} />
            <button type="button" class="admin-btn-ghost" disabled={sendingTest} onClick={sendTestMail}>
              {sendingTest ? '发送中...' : '发送测试邮件'}
            </button>
            {mail.has_password && (
              <label style="display:flex;align-items:center;gap:6px;font-size:12px;color:var(--muted);margin-left:auto">
                <input type="checkbox" checked={mail.clear_password} onChange={(e) => setMail({ ...mail, clear_password: (e.target as HTMLInputElement).checked })} />
                保存时清空已存密码
              </label>
            )}
          </div>
        </div>
      </div>

      {Object.entries(groups).map(([group, list]) => (
        <div key={group} class="admin-paper">
          <div class="admin-toolbar"><strong>{SETTING_GROUP_LABELS[group] || group}</strong></div>
          <div class="admin-paper-pad" style="display:grid;gap:12px">
            {list.map((item) => {
              const meta = SETTING_KEY_META[item.key];
              const label = meta?.label || item.label || item.key;
              const desc = meta?.desc || item.description;
              return (
                <label key={item.key} title={item.key} style="display:grid;gap:4px;font-size:13px">
                  <span><strong>{label}</strong></span>
                  <input
                    class="admin-input"
                    type={item.is_secret ? 'password' : 'text'}
                    value={draft[item.key] ?? ''}
                    onInput={(e) => setDraft({ ...draft, [item.key]: (e.target as HTMLInputElement).value })}
                  />
                  {desc && <span style="font-size:11px;color:var(--muted)">{desc}</span>}
                </label>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
