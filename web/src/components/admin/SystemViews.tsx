import { useEffect, useState } from 'preact/hooks';
import {
  adminFetch,
  LANGS,
  LANG_NAMES,
  LOG_ACTION_LABELS,
  LOG_TARGET_LABELS,
  SETTING_GROUP_LABELS,
  SETTING_KEY_META,
} from './adminApi';

interface Props {
  onToast: (msg: string, isErr?: boolean) => void;
}

const RTL_LANGS = new Set(['ar', 'he']);
const BOOL_KEYS = new Set(['registration_approval', 'TRANSLATION_ENABLED']);
const LEGACY_KEYS = new Set(['jwt_expiration_hours', 'product_max_images', 'upload_allowed_types', 'upload_max_size_mb']);

export function DictView({ onToast }: Props) {
  const [tab, setTab] = useState<'category' | 'style' | 'finish' | 'material' | 'install_method' | 'series'>('category');
  const [items, setItems] = useState<any[]>([]);
  const [editing, setEditing] = useState<any | null>(null);
  const [langTab, setLangTab] = useState('en');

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
    const keyVal = tab === 'series' ? (editing.slug || '').trim() : (editing.code || '').trim();
    if (!keyVal) {
      onToast(tab === 'series' ? '请填写路径标识' : '请填写编码', true);
      return;
    }
    if (tab === 'series' && !/^[a-z0-9-]+$/.test(keyVal)) {
      onToast('系列路径标识仅支持小写字母、数字和连字符', true);
      return;
    }
    try {
      const path = tab === 'series' ? '/api/klearvoy/admin/series' : '/api/klearvoy/admin/dictionaries';
      const body =
        tab === 'series'
          ? { slug: keyVal, sort_order: Number(editing.sort_order) || 0, i18n: editing.i18n }
          : { type: tab, code: keyVal, sort_order: Number(editing.sort_order) || 0, i18n: editing.i18n };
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

  async function remove(it: any) {
    if (!confirm(`确认删除「${it.i18n?.zh?.name || it.code || it.slug}」？（若正被产品引用，系统会阻止删除）`)) return;
    try {
      const path = tab === 'series' ? `/api/klearvoy/admin/series/${it.id}` : `/api/klearvoy/admin/dictionaries/${it.id}`;
      await adminFetch(path, { method: 'DELETE' });
      onToast('已删除');
      load();
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  const curLang = editing?.i18n?.[langTab] || { name: '', review_status: 'REVIEWED' };
  const setLangField = (k: string, val: string) =>
    setEditing({
      ...editing,
      i18n: {
        ...editing.i18n,
        [langTab]: { ...curLang, [k]: val, review_status: curLang.review_status || 'REVIEWED' },
      },
    });
  const isStyle = tab === 'style';
  const isSeries = tab === 'series';

  return (
    <div>
      <div class="admin-top">
        <div>
          <h1 class="admin-page-title">字典与系列管理</h1>
          <p class="admin-top-meta">统一管理类目 / 风格 / 表面处理 / 材质 / 安装方式及结构系列，支持 10 语言与引用保护</p>
        </div>
        <button
          type="button"
          class="admin-btn-primary"
          onClick={() => {
            setLangTab('en');
            setEditing({
              isNew: true,
              code: '',
              slug: '',
              sort_order: 0,
              i18n: { en: { name: '', review_status: 'REVIEWED' }, zh: { name: '', review_status: 'REVIEWED' } },
            });
          }}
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
          <thead><tr><th>编码 / 路径标识</th><th>中文</th><th>英文</th>{(isStyle || isSeries) && <th>简介</th>}<th>排序</th><th>操作</th></tr></thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.id}>
                <td><code>{it.code || it.slug}</code></td>
                <td>{it.i18n?.zh?.name || '-'}</td>
                <td>{it.i18n?.en?.name || '-'}</td>
                {(isStyle || isSeries) && (
                  <td style="max-width:220px;font-size:12px;color:var(--slate);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
                    {it.i18n?.zh?.description || it.i18n?.en?.description || '-'}
                  </td>
                )}
                <td>{it.sort_order}</td>
                <td>
                  <div style="display:flex;gap:6px">
                    <button type="button" class="admin-btn-ghost" style="min-height:28px;font-size:12px" onClick={() => { setLangTab('en'); setEditing({ ...it, isNew: false }); }}>编辑</button>
                    <button type="button" class="admin-btn-danger" style="min-height:28px;font-size:12px" onClick={() => remove(it)}>删除</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <div class="admin-drawer-root">
          <button type="button" class="admin-drawer-overlay" onClick={() => setEditing(null)} />
          <div class="admin-drawer" style="width:min(700px,100%)">
            <div class="admin-drawer-head">
              <h2>{editing.isNew ? '新增字典项' : '编辑字典项'}</h2>
              <button type="button" class="admin-btn-ghost" onClick={() => setEditing(null)}>关闭</button>
            </div>
            <div class="admin-drawer-body" style="display:grid;gap:12px">
              <div style="display:grid;grid-template-columns:1fr 120px;gap:10px">
                <label style="font-size:12px">{isSeries ? '路径标识（仅小写字母/数字/连字符）' : '编码'}
                  <input
                    class="admin-input mt-1"
                    value={isSeries ? editing.slug || '' : editing.code || ''}
                    onInput={(e) => setEditing({ ...editing, [isSeries ? 'slug' : 'code']: (e.target as HTMLInputElement).value })}
                  />
                </label>
                <label style="font-size:12px">排序
                  <input class="admin-input mt-1" type="number" value={editing.sort_order || 0} onInput={(e) => setEditing({ ...editing, sort_order: Number((e.target as HTMLInputElement).value) })} />
                </label>
              </div>

              <div class="admin-lang-tabs">
                {LANGS.map((l) => {
                  const st = editing.i18n?.[l]?.review_status;
                  return (
                    <button key={l} type="button" onClick={() => setLangTab(l)} class={`admin-lang-tab ${langTab === l ? 'active' : ''} ${st === 'REVIEWED' ? 'reviewed' : ''}`}>
                      {LANG_NAMES[l] || l} {st === 'REVIEWED' ? '✓' : ''}
                    </button>
                  );
                })}
              </div>

              <div style="background:#F8FBFA;border:1px solid var(--border-soft);border-radius:10px;padding:12px;display:grid;gap:8px">
                <div style="display:flex;justify-content:space-between;align-items:center">
                  <strong style="font-size:12px">{LANG_NAMES[langTab] || langTab}</strong>
                  <select class="admin-select" style="width:130px" value={curLang.review_status || 'REVIEWED'} onChange={(e) => setLangField('review_status', (e.target as HTMLSelectElement).value)}>
                    <option value="DRAFT">草稿</option>
                    <option value="REVIEWED">已审核</option>
                  </select>
                </div>
                <label style="font-size:12px">名称
                  <input dir={RTL_LANGS.has(langTab) ? 'rtl' : 'ltr'} class="admin-input mt-1" value={curLang.name || ''} onInput={(e) => setLangField('name', (e.target as HTMLInputElement).value)} />
                </label>
                {(isSeries || isStyle) && (
                  <label style="font-size:12px">描述
                    <textarea dir={RTL_LANGS.has(langTab) ? 'rtl' : 'ltr'} rows={3} class="admin-textarea mt-1" value={curLang.description || ''} onInput={(e) => setLangField('description', (e.target as HTMLTextAreaElement).value)} />
                  </label>
                )}
                {isStyle && (
                  <>
                    <label style="font-size:12px">风格关键词
                      <input dir={RTL_LANGS.has(langTab) ? 'rtl' : 'ltr'} class="admin-input mt-1" value={curLang.style_keywords || ''} onInput={(e) => setLangField('style_keywords', (e.target as HTMLInputElement).value)} />
                    </label>
                    <label style="font-size:12px">目标客户
                      <textarea dir={RTL_LANGS.has(langTab) ? 'rtl' : 'ltr'} rows={2} class="admin-textarea mt-1" value={curLang.target_customers || ''} onInput={(e) => setLangField('target_customers', (e.target as HTMLTextAreaElement).value)} />
                    </label>
                    <label style="font-size:12px">价格定位
                      <input dir={RTL_LANGS.has(langTab) ? 'rtl' : 'ltr'} class="admin-input mt-1" value={curLang.price_positioning || ''} onInput={(e) => setLangField('price_positioning', (e.target as HTMLInputElement).value)} />
                    </label>
                    <label style="font-size:12px">设计特点
                      <textarea dir={RTL_LANGS.has(langTab) ? 'rtl' : 'ltr'} rows={2} class="admin-textarea mt-1" value={curLang.design_features || ''} onInput={(e) => setLangField('design_features', (e.target as HTMLTextAreaElement).value)} />
                    </label>
                  </>
                )}
              </div>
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
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');
  const [targetType, setTargetType] = useState('');

  async function load() {
    try {
      const qs = new URLSearchParams({ page: String(page), size: '50' });
      if (action) qs.set('action', action);
      if (targetType) qs.set('target_type', targetType);
      const data = await adminFetch(`/api/klearvoy/admin/logs?${qs.toString()}`);
      setItems(data.items || []);
      setTotal(data.total || 0);
    } catch (e: any) {
      onToast(e.message, true);
    }
  }
  useEffect(() => { load(); }, [action, targetType, page]);

  const totalPages = Math.max(1, Math.ceil(total / 50));

  return (
    <div>
      <div class="admin-top">
        <div>
          <h1 class="admin-page-title">操作日志</h1>
          <p class="admin-top-meta">共 {total} 条 · 全局写操作自动审计，超 12 个月日志由定时任务归档至对象存储</p>
        </div>
      </div>

      <div class="admin-paper">
        <div class="admin-toolbar" style="flex-wrap:wrap;gap:8px">
          <select class="admin-select" style="width:140px" value={action} onChange={(e) => { setAction((e.target as HTMLSelectElement).value); setPage(1); }}>
            <option value="">全部动作</option>
            {Object.entries(LOG_ACTION_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <select class="admin-select" style="width:150px" value={targetType} onChange={(e) => { setTargetType((e.target as HTMLSelectElement).value); setPage(1); }}>
            <option value="">全部对象</option>
            {Object.entries(LOG_TARGET_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          {(action || targetType) && (
            <button type="button" class="admin-btn-ghost" onClick={() => { setAction(''); setTargetType(''); setPage(1); }}>重置筛选</button>
          )}
        </div>
        <div style="overflow-x:auto">
          <table class="admin-table">
            <thead><tr><th>时间</th><th>操作人</th><th>动作</th><th>对象</th><th>详情</th><th>来源地址</th></tr></thead>
            <tbody>
              {items.map((l) => (
                <tr key={l.id}>
                  <td style="font-size:12px;color:var(--muted);white-space:nowrap">{(l.created || '').slice(0, 19)}</td>
                  <td>{l.operator_name === 'system' ? '系统' : (l.operator_name || '系统')}</td>
                  <td><span class="admin-pill accent">{LOG_ACTION_LABELS[l.action] || l.action}</span></td>
                  <td>{LOG_TARGET_LABELS[l.target_type] || l.target_type} · {l.target_name}</td>
                  <td style="font-size:12px;color:var(--slate)">{l.detail}</td>
                  <td style="font-size:12px;color:var(--muted);white-space:nowrap">{l.ip || '-'}</td>
                </tr>
              ))}
              {items.length === 0 && (
                <tr><td colSpan={6} style="text-align:center;color:var(--muted);padding:32px">暂无日志记录</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div class="admin-toolbar" style="justify-content:flex-end;border-top:1px solid var(--border-soft);border-bottom:0">
          <button type="button" class="admin-btn-ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>上一页</button>
          <span style="font-size:12px;color:var(--muted)">{page} / {totalPages}</span>
          <button type="button" class="admin-btn-ghost" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>下一页</button>
        </div>
      </div>
    </div>
  );
}

export function SettingsView({ onToast }: Props) {
  const [groups, setGroups] = useState<Record<string, any[]>>({});
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [groupTab, setGroupTab] = useState('ALL');
  const [saving, setSaving] = useState(false);
  const [testingAI, setTestingAI] = useState(false);

  const [mail, setMail] = useState({
    smtp_enabled: false,
    mail_enabled: false,
    host: '',
    port: '587',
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
  const [showOutbox, setShowOutbox] = useState(false);
  const [outboxFilter, setOutboxFilter] = useState<'' | 'FAILED' | 'PENDING' | 'SENT'>('FAILED');
  const [outboxItems, setOutboxItems] = useState<any[]>([]);
  const [outboxLoading, setOutboxLoading] = useState(false);
  const [retryingId, setRetryingId] = useState('');
  const [retryingAll, setRetryingAll] = useState(false);
  const [savingMail, setSavingMail] = useState(false);
  const [testTo, setTestTo] = useState('');
  const [sendingTest, setSendingTest] = useState(false);

  async function loadOutbox(status: '' | 'FAILED' | 'PENDING' | 'SENT' = outboxFilter) {
    setOutboxLoading(true);
    try {
      const qs = new URLSearchParams({ page: '1', size: '30' });
      if (status) qs.set('status', status);
      const data = await adminFetch(`/api/klearvoy/admin/mail/outbox?${qs.toString()}`);
      setOutboxItems(Array.isArray(data?.items) ? data.items : []);
      if (data?.counts) setOutbox(data.counts);
    } catch (e: any) {
      onToast(e.message, true);
    } finally {
      setOutboxLoading(false);
    }
  }

  async function retryOutboxItem(id: string) {
    setRetryingId(id);
    try {
      await adminFetch(`/api/klearvoy/admin/mail/outbox/${encodeURIComponent(id)}/retry`, { method: 'POST' });
      onToast('已重置为待发状态，将在 1 分钟内重新投递');
      await loadOutbox(outboxFilter);
    } catch (e: any) {
      onToast(e.message, true);
    } finally {
      setRetryingId('');
    }
  }

  async function retryAllFailed() {
    if (!confirm('确认将全部失败邮件重置为待发并重新投递？')) return;
    setRetryingAll(true);
    try {
      const r = await adminFetch('/api/klearvoy/admin/mail/outbox/retry-failed', { method: 'POST' });
      onToast(`已重置 ${r?.retried ?? 0} 封失败邮件为待发${r?.failed ? `（${r.failed} 封重置失败）` : ''}`, Boolean(r?.failed));
      await loadOutbox(outboxFilter);
    } catch (e: any) {
      onToast(e.message, true);
    } finally {
      setRetryingAll(false);
    }
  }

  async function load() {
    try {
      const [data, mailData] = await Promise.all([
        adminFetch('/api/klearvoy/admin/settings'),
        adminFetch('/api/klearvoy/admin/mail'),
      ]);
      const rawGroups: Record<string, any[]> = data.groups || {};
      // Exclude MAIL group here — mail settings are managed exclusively in the dedicated card above
      const filtered: Record<string, any[]> = {};
      const initial: Record<string, string> = {};
      for (const [g, list] of Object.entries(rawGroups)) {
        if (g === 'MAIL') continue;
        filtered[g] = list;
        for (const item of list) initial[item.key] = item.value;
      }
      setGroups(filtered);
      setDraft(initial);
      if (mailData?.smtp) {
        setMail({
          smtp_enabled: !!mailData.smtp.enabled,
          mail_enabled: !!mailData.mail_enabled,
          host: mailData.smtp.host || '',
          port: String(mailData.smtp.port || 587),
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
    const parsedPort = parseInt(mail.port.trim(), 10);
    if (!Number.isFinite(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
      onToast('请输入有效的 SMTP 端口（1–65535）', true);
      return;
    }
    setSavingMail(true);
    try {
      await adminFetch('/api/klearvoy/admin/mail', {
        method: 'PUT',
        body: JSON.stringify({
          smtp_enabled: mail.smtp_enabled,
          mail_enabled: mail.mail_enabled,
          host: mail.host,
          port: parsedPort,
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

  async function testTranslation() {
    setTestingAI(true);
    try {
      const r = await adminFetch('/api/klearvoy/admin/translations/test', { method: 'POST' });
      onToast(`翻译接口连通正常：${r.reply}`);
    } catch (e: any) {
      onToast(e.message, true);
    } finally {
      setTestingAI(false);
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

  const groupKeys = Object.keys(groups);
  const visibleGroups = groupTab === 'ALL' ? Object.entries(groups) : Object.entries(groups).filter(([g]) => g === groupTab);

  return (
    <div>
      <div class="admin-top">
        <div>
          <h1 class="admin-page-title">系统设置</h1>
          <p class="admin-top-meta">敏感密钥自动脱敏为 ***（保留 *** 保存不会覆盖原值）</p>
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
              <input class="admin-input" type="number" min="1" max="65535" value={mail.port} onInput={(e) => setMail({ ...mail, port: (e.target as HTMLInputElement).value })} />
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
            <button
              type="button"
              class="admin-btn-ghost"
              onClick={() => {
                const next = !showOutbox;
                setShowOutbox(next);
                if (next) loadOutbox(outboxFilter);
              }}
            >
              {showOutbox ? '收起发信队列' : '查看发信队列'}
            </button>
            {mail.has_password && (
              <label style="display:flex;align-items:center;gap:6px;font-size:12px;color:var(--muted);margin-inline-start:auto">
                <input type="checkbox" checked={mail.clear_password} onChange={(e) => setMail({ ...mail, clear_password: (e.target as HTMLInputElement).checked })} />
                保存时清空已存密码
              </label>
            )}
          </div>
          {showOutbox && (
            <div style="border:1px solid var(--border);border-radius:10px;padding:12px;background:var(--surface);display:grid;gap:10px">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                {([
                  ['', '全部'],
                  ['FAILED', '失败'],
                  ['PENDING', '待发'],
                  ['SENT', '已发'],
                ] as const).map(([val, lbl]) => (
                  <button
                    key={val || 'ALL'}
                    type="button"
                    class={`admin-lang-tab ${outboxFilter === val ? 'active' : ''}`}
                    onClick={() => { setOutboxFilter(val); loadOutbox(val); }}
                  >
                    {lbl}
                  </button>
                ))}
                <button type="button" class="admin-btn-ghost" style="margin-inline-start:auto;min-height:28px;font-size:12px" disabled={outboxLoading} onClick={() => loadOutbox(outboxFilter)}>
                  {outboxLoading ? '刷新中...' : '刷新队列'}
                </button>
                {outbox.failed > 0 && (
                  <button type="button" class="admin-btn-primary" style="min-height:28px;font-size:12px" disabled={retryingAll} onClick={retryAllFailed}>
                    {retryingAll ? '重投中...' : `重投全部失败 (${outbox.failed})`}
                  </button>
                )}
              </div>
              <div style="overflow-x:auto">
                <table class="admin-table" style="font-size:12px">
                  <thead><tr><th>收件人</th><th>主题</th><th>状态</th><th>尝试次数</th><th>错误原因</th><th>操作</th></tr></thead>
                  <tbody>
                    {outboxItems.map((row) => (
                      <tr key={row.id}>
                        <td>{row.recipient}</td>
                        <td>{row.subject}</td>
                        <td>
                          <span class={`admin-pill ${row.status === 'SENT' ? 'ok' : row.status === 'FAILED' ? 'err' : 'warn'}`}>
                            {row.status === 'SENT' ? '已发' : row.status === 'FAILED' ? '失败' : '待发'}
                          </span>
                        </td>
                        <td>{row.attempts ?? 0}</td>
                        <td style="max-width:260px;word-break:break-word;color:var(--muted)">{row.last_error || '-'}</td>
                        <td>
                          {row.status !== 'SENT' ? (
                            <button type="button" class="admin-btn-ghost" style="min-height:26px;font-size:11px" disabled={retryingId === row.id} onClick={() => retryOutboxItem(row.id)}>
                              {retryingId === row.id ? '处理中...' : '重试'}
                            </button>
                          ) : '-'}
                        </td>
                      </tr>
                    ))}
                    {outboxItems.length === 0 && (
                      <tr><td colSpan={6} style="text-align:center;color:var(--muted);padding:16px">{outboxLoading ? '加载中...' : '当前筛选下暂无队列记录'}</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {groupKeys.length > 0 && (
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin:0 20px 12px">
          <button type="button" class={`admin-lang-tab ${groupTab === 'ALL' ? 'active' : ''}`} onClick={() => setGroupTab('ALL')}>全部</button>
          {groupKeys.map((g) => (
            <button key={g} type="button" class={`admin-lang-tab ${groupTab === g ? 'active' : ''}`} onClick={() => setGroupTab(g)}>
              {SETTING_GROUP_LABELS[g] || g}
            </button>
          ))}
        </div>
      )}

      {visibleGroups.map(([group, list]) => (
        <div key={group} class="admin-paper">
          <div class="admin-toolbar" style="justify-content:space-between">
            <strong>{SETTING_GROUP_LABELS[group] || group}</strong>
            {group === 'TRANSLATION' && (
              <button type="button" class="admin-btn-ghost" style="min-height:28px;font-size:12px" disabled={testingAI} onClick={testTranslation}>
                {testingAI ? '测试中...' : '测试翻译连通性'}
              </button>
            )}
          </div>
          <div class="admin-paper-pad" style="display:grid;gap:12px">
            {list.map((item) => {
              const meta = SETTING_KEY_META[item.key];
              const label = meta?.label || item.label || item.key;
              const desc = meta?.desc || item.description;
              const isBool = BOOL_KEYS.has(item.key);
              const isLegacy = LEGACY_KEYS.has(item.key);
              return (
                <div key={item.key} title={item.key} style="display:grid;gap:4px;font-size:13px">
                  <div style="display:flex;align-items:center;gap:8px">
                    <strong>{label}</strong>
                    {isLegacy && <span class="admin-pill neutral" style="font-size:10px">兼容参考</span>}
                  </div>
                  {isBool ? (
                    <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer">
                      <input
                        type="checkbox"
                        checked={draft[item.key] === 'true' || draft[item.key] === '1'}
                        onChange={(e) => setDraft({ ...draft, [item.key]: (e.target as HTMLInputElement).checked ? 'true' : 'false' })}
                      />
                      <span>{draft[item.key] === 'true' || draft[item.key] === '1' ? '已启用' : '已关闭'}</span>
                    </label>
                  ) : (
                    <div style="display:flex;gap:8px;align-items:center">
                      {item.is_secret ? (
                        <input
                          class="admin-input"
                          disabled={isLegacy}
                          type="password"
                          autoComplete="new-password"
                          value={draft[item.key] ?? ''}
                          onInput={(e) => setDraft({ ...draft, [item.key]: (e.target as HTMLInputElement).value })}
                        />
                      ) : (
                        <input
                          class="admin-input"
                          disabled={isLegacy}
                          type="text"
                          value={draft[item.key] ?? ''}
                          onInput={(e) => setDraft({ ...draft, [item.key]: (e.target as HTMLInputElement).value })}
                        />
                      )}
                      {item.is_secret && draft[item.key] === '***' && (
                        <button type="button" class="admin-btn-ghost" style="min-height:34px;font-size:12px" onClick={() => setDraft({ ...draft, [item.key]: '' })}>清空密钥</button>
                      )}
                    </div>
                  )}
                  {desc && <span style="font-size:11px;color:var(--muted)">{desc}</span>}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
