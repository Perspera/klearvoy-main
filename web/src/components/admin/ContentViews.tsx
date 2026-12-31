import { useEffect, useState } from 'preact/hooks';
import { adminFetch, ARTICLE_STATUS_LABELS, FILE_TYPE_LABELS, formatBytes, LANG_NAMES } from './adminApi';

interface Props {
  onToast: (msg: string, isErr?: boolean) => void;
}

export function FilesView({ onToast }: Props) {
  const [items, setItems] = useState<any[]>([]);
  const [sensitive, setSensitive] = useState(false);
  const [businessType, setBusinessType] = useState('CATALOG');
  const [uploading, setUploading] = useState(false);

  async function load() {
    try {
      const data = await adminFetch('/api/klearvoy/admin/files?size=100');
      setItems(data.items || []);
    } catch (e: any) {
      onToast(e.message, true);
    }
  }
  useEffect(() => { load(); }, []);

  async function handleUpload(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('business_type', businessType);
      fd.append('sensitive', sensitive ? 'true' : 'false');
      await adminFetch('/api/klearvoy/admin/files', { method: 'POST', body: fd });
      onToast('文件上传成功');
      input.value = '';
      load();
    } catch (err: any) {
      onToast(err.message, true);
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('确认删除该文件？')) return;
    try {
      await adminFetch(`/api/klearvoy/admin/files/${id}`, { method: 'DELETE' });
      onToast('文件已删除');
      load();
    } catch (err: any) {
      onToast(err.message, true);
    }
  }

  return (
    <div>
      <div class="admin-top">
        <div>
          <h1 class="admin-page-title">文件管理</h1>
          <p class="admin-top-meta">支持对象存储直传、文件头安全校验与敏感文件登录鉴权</p>
        </div>
      </div>

      <div class="admin-paper">
        <div class="admin-toolbar">
          <select class="admin-select" style="width:140px" value={businessType} onChange={(e) => setBusinessType((e.target as HTMLSelectElement).value)}>
            <option value="CATALOG">产品目录</option>
            <option value="MANUAL">安装说明书</option>
            <option value="DOCUMENT">技术文档</option>
          </select>
          <label style="display:flex;align-items:center;gap:6px;font-size:13px">
            <input type="checkbox" checked={sensitive} onChange={(e) => setSensitive((e.target as HTMLInputElement).checked)} />
            敏感文件（需登录下载）
          </label>
          <label class="admin-btn-primary" style="cursor:pointer">
            {uploading ? '上传中...' : '上传文件'}
            <input type="file" hidden disabled={uploading} onChange={handleUpload} />
          </label>
        </div>

        <table class="admin-table">
          <thead><tr><th>文件名</th><th>类型</th><th>大小</th><th>权限</th><th>操作</th></tr></thead>
          <tbody>
            {items.map((f) => (
              <tr key={f.id}>
                <td><strong>{f.original_name}</strong></td>
                <td>{FILE_TYPE_LABELS[f.business_type] || f.business_type || f.suffix || '-'}</td>
                <td>{formatBytes(f.file_size)}</td>
                <td><span class={`admin-pill ${f.sensitive ? 'warn' : 'ok'}`}>{f.sensitive ? '需登录' : '公开'}</span></td>
                <td><button type="button" class="admin-btn-danger" style="min-height:28px;font-size:12px" onClick={() => handleDelete(f.id)}>删除</button></td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr><td colSpan={5} style="text-align:center;color:var(--muted);padding:32px">暂无上传文件</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ArticleManagerView({ kind, onToast }: { kind: 'cases' | 'news'; onToast: (msg: string, isErr?: boolean) => void }) {
  const isCase = kind === 'cases';
  const title = isCase ? '案例管理' : '新闻管理';
  const [items, setItems] = useState<any[]>([]);
  const [editing, setEditing] = useState<any | null>(null);

  async function load() {
    try {
      const data = await adminFetch(`/api/klearvoy/admin/${kind}?deleted=all&size=100`);
      setItems(data.items || []);
    } catch (e: any) {
      onToast(e.message, true);
    }
  }
  useEffect(() => { load(); }, [kind]);

  async function save() {
    if (!editing) return;
    try {
      const body = {
        status: editing.status,
        sort_order: Number(editing.sort_order) || 0,
        legacy_image: editing.legacy_image || '',
        sector: editing.sector,
        category: editing.category,
        featured: Boolean(editing.featured),
        i18n: editing.i18n,
      };
      if (editing.isNew) {
        await adminFetch(`/api/klearvoy/admin/${kind}`, { method: 'POST', body: JSON.stringify(body) });
      } else {
        await adminFetch(`/api/klearvoy/admin/${kind}/${editing.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      }
      onToast('已保存');
      setEditing(null);
      load();
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  async function remove(id: string) {
    if (!confirm('确认软删除？')) return;
    try {
      await adminFetch(`/api/klearvoy/admin/${kind}/${id}`, { method: 'DELETE' });
      onToast('已移入回收站');
      load();
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  async function restore(id: string) {
    try {
      await adminFetch(`/api/klearvoy/admin/${kind}/${id}/restore`, { method: 'POST' });
      onToast('已恢复');
      load();
    } catch (e: any) {
      onToast(e.message, true);
    }
  }

  return (
    <div>
      <div class="admin-top">
        <div>
          <h1 class="admin-page-title">{title}</h1>
          <p class="admin-top-meta">发布状态设为「已发布」且至少英语「已审核」后会在前台导航自动显示</p>
        </div>
        <button
          type="button"
          class="admin-btn-primary"
          onClick={() =>
            setEditing({
              isNew: true,
              status: 'DRAFT',
              sort_order: 0,
              sector: '酒店',
              category: '产品动态',
              featured: false,
              legacy_image: '',
              i18n: { en: { title: '', description: '', summary: '', content: '', review_status: 'DRAFT' }, zh: { title: '', description: '', summary: '', content: '', review_status: 'DRAFT' } },
            })
          }
        >
          + 新建{isCase ? '案例' : '新闻'}
        </button>
      </div>

      <div class="admin-paper">
        <table class="admin-table">
          <thead><tr><th>标题</th><th>{isCase ? '行业' : '分类'}</th><th>状态</th><th>排序</th><th>操作</th></tr></thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.id}>
                <td><strong>{it.i18n?.zh?.title || it.i18n?.en?.title || '(未命名)'}</strong></td>
                <td>{isCase ? it.sector : it.category}</td>
                <td>
                  {it.deleted_at ? (
                    <span class="admin-pill err">已删除</span>
                  ) : (
                    <span class={`admin-pill ${it.status === 'PUBLISHED' ? 'ok' : 'warn'}`}>{ARTICLE_STATUS_LABELS[it.status] || it.status}</span>
                  )}
                </td>
                <td>{it.sort_order}</td>
                <td>
                  <div style="display:flex;gap:6px">
                    <button type="button" class="admin-btn-ghost" style="min-height:28px;font-size:12px" onClick={() => setEditing({ ...it, isNew: false })}>编辑</button>
                    {it.deleted_at ? (
                      <button type="button" class="admin-btn-ghost" style="min-height:28px;font-size:12px" onClick={() => restore(it.id)}>恢复</button>
                    ) : (
                      <button type="button" class="admin-btn-danger" style="min-height:28px;font-size:12px" onClick={() => remove(it.id)}>删除</button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr><td colSpan={5} style="text-align:center;color:var(--muted);padding:32px">暂无{isCase ? '案例' : '新闻'}数据</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {editing && (
        <div class="admin-drawer-root">
          <button type="button" class="admin-drawer-overlay" onClick={() => setEditing(null)} />
          <div class="admin-drawer">
            <div class="admin-drawer-head">
              <h2>{editing.isNew ? `新建${isCase ? '案例' : '新闻'}` : `编辑${isCase ? '案例' : '新闻'}`}</h2>
              <button type="button" class="admin-btn-ghost" onClick={() => setEditing(null)}>关闭</button>
            </div>
            <div class="admin-drawer-body" style="display:grid;gap:12px">
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
                <label style="font-size:12px">{isCase ? '行业分类' : '新闻分类'}
                  <input class="admin-input mt-1" value={isCase ? editing.sector || '' : editing.category || ''} onInput={(e) => setEditing({ ...editing, [isCase ? 'sector' : 'category']: (e.target as HTMLInputElement).value })} />
                </label>
                <label style="font-size:12px">发布状态
                  <select class="admin-select mt-1" value={editing.status} onChange={(e) => setEditing({ ...editing, status: (e.target as HTMLSelectElement).value })}>
                    <option value="DRAFT">草稿</option>
                    <option value="PUBLISHED">已发布</option>
                  </select>
                </label>
              </div>
              <label style="font-size:12px">封面图链接<input class="admin-input mt-1" value={editing.legacy_image || ''} onInput={(e) => setEditing({ ...editing, legacy_image: (e.target as HTMLInputElement).value })} /></label>
              {['en', 'zh'].map((l) => {
                const entry = editing.i18n?.[l] || { title: '', description: '', summary: '', content: '', review_status: 'DRAFT' };
                const setF = (k: string, val: string) =>
                  setEditing({ ...editing, i18n: { ...editing.i18n, [l]: { ...entry, [k]: val } } });
                return (
                  <div key={l} style="background:#F8FBFA;border:1px solid var(--border-soft);border-radius:10px;padding:12px;display:grid;gap:8px">
                    <div style="display:flex;justify-content:space-between;align-items:center">
                      <strong style="font-size:12px">{LANG_NAMES[l] || l}</strong>
                      <select class="admin-select" style="width:120px" value={entry.review_status || 'DRAFT'} onChange={(e) => setF('review_status', (e.target as HTMLSelectElement).value)}>
                        <option value="DRAFT">草稿</option>
                        <option value="REVIEWED">已审核</option>
                      </select>
                    </div>
                    <input class="admin-input" placeholder="标题" value={entry.title || ''} onInput={(e) => setF('title', (e.target as HTMLInputElement).value)} />
                    {isCase ? (
                      <textarea class="admin-textarea" rows={3} placeholder="案例描述" value={entry.description || ''} onInput={(e) => setF('description', (e.target as HTMLTextAreaElement).value)} />
                    ) : (
                      <>
                        <input class="admin-input" placeholder="摘要" value={entry.summary || ''} onInput={(e) => setF('summary', (e.target as HTMLInputElement).value)} />
                        <textarea class="admin-textarea" rows={4} placeholder="正文" value={entry.content || ''} onInput={(e) => setF('content', (e.target as HTMLTextAreaElement).value)} />
                      </>
                    )}
                  </div>
                );
              })}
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
