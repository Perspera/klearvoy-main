import { useEffect, useState } from 'preact/hooks';
import { adminFetch } from './adminApi';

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
          <thead><tr><th>代码 / Slug</th><th>中文</th><th>英文</th><th>排序</th><th>操作</th></tr></thead>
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
              <label style="font-size:12px">{tab === 'series' ? 'Slug' : 'Code'}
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
          <p class="admin-top-meta">全局写操作自动审计，超 12 个月日志由 Cron 归档至 OSS</p>
        </div>
      </div>

      <div class="admin-paper">
        <div class="admin-toolbar">
          <select class="admin-select" style="width:150px" value={action} onChange={(e) => setAction((e.target as HTMLSelectElement).value)}>
            <option value="">全部动作</option>
            <option value="CREATE">CREATE</option>
            <option value="UPDATE">UPDATE</option>
            <option value="DELETE">DELETE</option>
            <option value="RESTORE">RESTORE</option>
            <option value="PURGE">PURGE</option>
            <option value="LOGIN">LOGIN</option>
            <option value="TRANSLATE">TRANSLATE</option>
            <option value="EXPORT">EXPORT</option>
          </select>
        </div>
        <table class="admin-table">
          <thead><tr><th>时间</th><th>操作人</th><th>动作</th><th>对象</th><th>详情</th></tr></thead>
          <tbody>
            {items.map((l) => (
              <tr key={l.id}>
                <td style="font-size:12px;color:var(--muted);white-space:nowrap">{(l.created || '').slice(0, 19)}</td>
                <td>{l.operator_name || 'system'}</td>
                <td><span class="admin-pill accent">{l.action}</span></td>
                <td><code>{l.target_type}</code> · {l.target_name}</td>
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

  async function load() {
    try {
      const data = await adminFetch('/api/klearvoy/admin/settings');
      setGroups(data.groups || {});
      const initial: Record<string, string> = {};
      Object.values(data.groups || {}).forEach((list: any) => {
        for (const item of list) initial[item.key] = item.value;
      });
      setDraft(initial);
    } catch (e: any) {
      onToast(e.message, true);
    }
  }
  useEffect(() => { load(); }, []);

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
          <p class="admin-top-meta">敏感密钥自动脱敏为 ***（留着 *** 保存不会覆盖原值）；SMTP 主机/端口可在 <a href="/_/" target="_blank" rel="noreferrer" style="color:var(--accent-deep);text-decoration:underline">PocketBase 底层</a> 热配</p>
        </div>
        <button type="button" class="admin-btn-primary" disabled={saving} onClick={save}>
          {saving ? '保存中...' : '保存全部设置'}
        </button>
      </div>

      {Object.entries(groups).map(([group, list]) => (
        <div key={group} class="admin-paper">
          <div class="admin-toolbar"><strong>{group}</strong></div>
          <div class="admin-paper-pad" style="display:grid;gap:12px">
            {list.map((item) => (
              <label key={item.key} style="display:grid;gap:4px;font-size:13px">
                <span><strong>{item.label || item.key}</strong> <code style="font-size:11px;color:var(--muted)">{item.key}</code></span>
                <input
                  class="admin-input"
                  type={item.is_secret ? 'password' : 'text'}
                  value={draft[item.key] ?? ''}
                  onInput={(e) => setDraft({ ...draft, [item.key]: (e.target as HTMLInputElement).value })}
                />
                {item.description && <span style="font-size:11px;color:var(--muted)">{item.description}</span>}
              </label>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
