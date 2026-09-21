'use client';

import { useState } from 'react';
import { apiClient } from '@/lib/api';
import { useAdminFetch } from '@/lib/useAdminFetch';
import TranslationsPanel from '@/components/admin/TranslationsPanel';
import { translationEntry, type Translations } from '@/lib/translations';
import {
  NEWS_FIELDS,
  NEWS_PRIMARY_FIELD,
  toForm,
  toPayload,
  validate as validateNews,
  type NewsForm,
} from '@/lib/news-form-mapping';
import { adminText, adminTextSecondary, adminTextMuted } from '@/lib/admin-theme';
import type { NewsTranslationEntry } from '@/lib/contract';

/**
 * 新闻条目（列表响应形状）。
 *
 * ⚠️ **不再手写扁平双语字段**（`title`/`titleEn`/`summary`/`summaryEn`/`content`/`contentEn`）：
 * 这些字段在后端 DTO 里已随 B11 迁到 `translations`（一行一语言）。此前列表用 `as NewsItem[]`
 * 关掉了类型检查，于是"手写类型 + 断言"让漂移变成静默的——`tsc` 全绿、运行时读到 `undefined`。
 * 现在字段来自契约收窄类型 `NewsTranslationEntry`，字段名写错会直接是编译错误。
 */
interface NewsItem {
  id: number;
  category: string;
  image: string | null;
  status: string;
  featured: boolean;
  sortOrder: number;
  publishedAt: string | null;
  createdAt: string;
  translations: Record<string, NewsTranslationEntry>;
  /** 乐观锁版本号（OP-49）：编辑时整对象回传，后端比对不一致即 409。 */
  version?: number;
}

/** 弹窗表单状态：非译文字段 + 10 语言译文模型 + 只读原始译文（面板徽章用）。 */
interface NewsFormState {
  id?: number;
  category: string;
  image: string;
  status: string;
  featured: boolean;
  sortOrder: number;
  version?: number;
  translations: NewsForm;
  sourceTranslations: Translations;
}

const CAT_LABELS: Record<string, string> = {
  product: '产品', exhibition: '展会', company: '公司', industry: '行业',
};

/** 新闻只有 `zh` 标题必填（后端 `validateForCreate` 只校验 zh）。 */
const REQUIRED_LANGS = ['zh'] as const;

export default function AdminNews() {
  const [successMsg, setSuccessMsg] = useState('');
  const [editing, setEditing] = useState<NewsFormState | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [showForm, setShowForm] = useState(false);
  const [page, setPage] = useState(0);

  // 取数走 lib/useAdminFetch（OP-12）：effect 里不再直接 setState，也不需要白条 disable。
  const { data, loading, error, setError, reload } = useAdminFetch(
    async () => {
      const r = await apiClient.getNews(page, 20);
      if (!r.success || !r.data) throw new Error(r.message || '获取列表失败');
      return {
        items: (r.data.content as NewsItem[] | undefined) ?? [],
        totalPages: r.data.totalPages || 0,
      };
    },
    [page],
    '获取列表失败',
  );
  const news = data?.items ?? [];
  const totalPages = data?.totalPages ?? 0;

  const msg = (m: string) => { setSuccessMsg(m); setTimeout(() => setSuccessMsg(''), 2000); };

  const openNew = () => {
    setFormErrors({});
    setEditing({
      category: 'product', image: '', status: 'PUBLISHED', featured: false, sortOrder: 0,
      translations: toForm(null), sourceTranslations: undefined,
    });
    setShowForm(true);
  };
  const openEdit = (n: NewsItem) => {
    setFormErrors({});
    setEditing({
      id: n.id, category: n.category, image: n.image ?? '', status: n.status,
      featured: n.featured, sortOrder: n.sortOrder, version: n.version,
      translations: toForm(n), sourceTranslations: n.translations,
    });
    setShowForm(true);
  };

  const handleSave = async () => {
    if (!editing) return;
    const errs = validateNews(editing.translations);
    if (Object.keys(errs).length > 0) { setFormErrors(errs); return; }
    setFormErrors({});
    setError('');
    try {
      const payload = {
        category: editing.category,
        image: editing.image,
        status: editing.status,
        featured: editing.featured,
        sortOrder: editing.sortOrder,
        // 译文经 toPayload 折成契约形状（只带用户碰过的语言）；更新时回传乐观锁版本号。
        ...toPayload(editing.translations),
        ...(editing.id ? { version: editing.version } : {}),
      };
      if (editing.id) {
        await apiClient.updateNews(editing.id, payload);
        msg('更新成功');
      } else {
        await apiClient.createNews(payload);
        msg('创建成功');
      }
      setShowForm(false); reload();
    } catch (err) {
      // 409 = 期间已被他人改过，如实显示后端文案（别笼统报"保存失败"）
      setError(err instanceof Error ? err.message : '保存失败');
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('确定删除?')) return;
    try { await apiClient.deleteNews(id); reload(); msg('删除成功'); } catch { setError('删除失败'); }
  };

  const s = { color: 'var(--admin-text)' }, sm = { color: 'var(--admin-text-muted)' };
  const fieldLabel = 'text-xs block mb-1';
  const fieldStyle = { background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div><h1 className="text-2xl font-bold" style={adminText}>新闻管理</h1><p className="text-sm mt-0.5" style={adminTextMuted}>管理新闻动态文章</p></div>
        <button onClick={openNew} className="px-4 py-2 text-sm font-medium rounded-2xl text-white active:scale-[0.98] cursor-pointer" style={{ background: '#18181b' }}>新建新闻</button>
      </div>

      {successMsg && <div className="p-3 rounded-2xl text-sm" style={{ background: 'var(--admin-green-bg)', color: 'var(--admin-green)' }}>{successMsg}</div>}
      {error && <div className="p-3 rounded-2xl text-sm flex items-center gap-2" style={{ background: 'rgba(239,68,68,0.08)', color: '#ef4444' }}>{error}<button onClick={() => setError('')} className="ms-auto text-xs underline cursor-pointer">关闭</button></div>}

      <div className="admin-card overflow-hidden">
        {loading ? <p className="text-sm py-12 text-center" style={sm}>加载中...</p> :
         news.length === 0 ? <p className="text-sm py-12 text-center" style={sm}>暂无新闻，点击“新建新闻”创建</p> :
        <div className="overflow-x-auto"><table className="w-full"><thead><tr style={{ borderBottom: '1px solid var(--admin-border)' }}>
          {['标题','分类','精选','状态','排序','发布时间','操作'].map(h => <th key={h} className="text-start py-2.5 px-3 text-xs font-semibold uppercase" style={adminTextMuted}>{h}</th>)}
        </tr></thead>
        <tbody>{news.map(n => (
          <tr key={n.id} className="transition-colors" style={{ borderBottom: '1px solid var(--admin-border)' }}>
            <td className="py-2.5 px-3 text-sm font-medium" style={s}>{translationEntry(n.translations, 'zh')?.title || ''}</td>
            <td className="py-2.5 px-3"><span className="px-2 py-0.5 rounded-full text-xs" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>{CAT_LABELS[n.category] || n.category}</span></td>
            <td className="py-2.5 px-3">{n.featured ? <span className="px-2 py-0.5 rounded-full text-xs font-medium" style={{ background: 'rgba(245,158,11,0.08)', color: '#d97706' }}>精选</span> : <span className="text-xs" style={sm}>-</span>}</td>
            <td className="py-2.5 px-3"><span className="px-2 py-0.5 rounded-full text-xs font-medium" style={n.status === 'PUBLISHED' ? { background: 'rgba(16,185,129,0.08)', color: '#059669' } : { background: 'rgba(156,163,175,0.15)', color: '#6b7280' }}>{n.status === 'PUBLISHED' ? '已发布' : '草稿'}</span></td>
            <td className="py-2.5 px-3 text-xs" style={adminTextSecondary}>{n.sortOrder}</td>
            <td className="py-2.5 px-3 text-xs" style={sm}>{n.publishedAt ? new Date(n.publishedAt).toLocaleDateString('zh-CN') : '-'}</td>
            <td className="py-2.5 px-3"><div className="flex gap-1">
              <button onClick={() => openEdit(n)} className="px-2.5 py-1 text-xs rounded-2xl cursor-pointer hover:bg-[var(--admin-bg-hover)] hover:text-[var(--admin-text)] text-[var(--admin-text-muted)]">编辑</button>
              <button onClick={() => handleDelete(n.id)} className="px-2.5 py-1 text-xs rounded-2xl cursor-pointer hover:bg-[rgba(239,68,68,0.08)] hover:text-[#ef4444] text-[var(--admin-text-muted)]">删除</button>
            </div></td>
          </tr>
        ))}</tbody></table></div>}
        {totalPages > 1 && <div className="flex justify-between px-4 py-3" style={{ borderTop: '1px solid var(--admin-border)' }}><span className="text-xs" style={sm}>第 {page + 1}/{totalPages} 页</span><div className="flex gap-1"><button onClick={() => setPage(Math.max(0, page - 1))} disabled={page === 0} className="px-3 py-1.5 text-xs rounded-2xl cursor-pointer disabled:opacity-30" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>上一页</button><button onClick={() => setPage(Math.min(totalPages - 1, page + 1))} disabled={page >= totalPages - 1} className="px-3 py-1.5 text-xs rounded-2xl cursor-pointer disabled:opacity-30" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>下一页</button></div></div>}
      </div>

      {/* Form Modal */}
      {showForm && editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.3)', backdropFilter: 'blur(2px)' }} onClick={() => setShowForm(false)}>
          <div className="admin-card p-6 max-w-4xl w-full max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-semibold mb-4" style={s}>{editing.id ? '编辑新闻' : '新建新闻'}</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div><label className={fieldLabel} style={sm}>分类</label><select value={editing.category} onChange={e => setEditing({ ...editing, category: e.target.value })} className="w-full px-3 py-2.5 rounded-2xl text-sm cursor-pointer" style={fieldStyle}>{Object.entries(CAT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
              <div><label className={fieldLabel} style={sm}>封面图URL</label><input value={editing.image} onChange={e => setEditing({ ...editing, image: e.target.value })} className="w-full px-3 py-2.5 rounded-2xl text-sm" style={fieldStyle} /></div>
              <div><label className={fieldLabel} style={sm}>状态</label><select value={editing.status} onChange={e => setEditing({ ...editing, status: e.target.value })} className="w-full px-3 py-2.5 rounded-2xl text-sm cursor-pointer" style={fieldStyle}><option value="PUBLISHED">已发布</option><option value="DRAFT">草稿</option></select></div>
              <div className="flex items-end gap-4">
                <label className="flex items-center gap-2 cursor-pointer pb-1"><input type="checkbox" checked={editing.featured} onChange={e => setEditing({ ...editing, featured: e.target.checked })} /><span className="text-sm" style={adminText}>精选</span></label>
                <div className="flex-1"><label className={fieldLabel} style={sm}>排序</label><input type="number" value={editing.sortOrder} onChange={e => setEditing({ ...editing, sortOrder: parseInt(e.target.value) || 0 })} className="w-full px-3 py-2.5 rounded-2xl text-sm" style={fieldStyle} /></div>
              </div>
            </div>

            <div className="mt-6">
              <TranslationsPanel
                fields={NEWS_FIELDS}
                primaryField={NEWS_PRIMARY_FIELD}
                value={editing.translations}
                onChange={(next) => setEditing(prev => (prev ? { ...prev, translations: next } : prev))}
                sourceTranslations={editing.sourceTranslations}
                errors={formErrors}
                requiredLangs={REQUIRED_LANGS}
              />
            </div>

            <div className="flex justify-end gap-3 mt-6"><button onClick={() => setShowForm(false)} className="px-4 py-2 text-sm rounded-2xl cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>取消</button><button onClick={handleSave} className="px-4 py-2 text-sm font-medium rounded-2xl text-white cursor-pointer" style={{ background: '#18181b' }}>保存</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
