'use client';

import { useState } from 'react';
import { apiClient } from '@/lib/api';
import { useAdminFetch } from '@/lib/useAdminFetch';
import TranslationsPanel from '@/components/admin/TranslationsPanel';
import { translationEntry, type Translations } from '@/lib/translations';
import {
  CASE_FIELDS,
  CASE_PRIMARY_FIELD,
  toForm,
  toPayload,
  validate as validateCase,
  type CaseForm,
} from '@/lib/case-form-mapping';
import { adminText, adminTextMuted } from '@/lib/admin-theme';
import type { CaseTranslationEntry } from '@/lib/contract';

/**
 * 案例条目（列表响应形状）。
 *
 * ⚠️ **不再手写扁平双语字段**（`title`/`titleEn`/`description`/`descriptionEn`）：这些字段
 * 在后端 DTO 里已随 B11 迁到 `translations`（一行一语言）。此前列表用 `as CaseItem[]` 关掉了
 * 类型检查，于是手写类型里的旧字段名不会报错、运行时读到 `undefined`。现在字段来自契约收窄
 * 类型 `CaseTranslationEntry`，写错字段名会直接是编译错误。
 */
interface CaseItem {
  id: number;
  sector: string;
  image: string | null;
  status: string;
  sortOrder: number;
  createdAt: string;
  translations: Record<string, CaseTranslationEntry>;
  /** 乐观锁版本号（OP-49）：编辑时整对象回传，后端比对不一致即 409。 */
  version?: number;
}

/** 弹窗表单状态：非译文字段 + 10 语言译文模型 + 只读原始译文（面板徽章用）。 */
interface CaseFormState {
  id?: number;
  sector: string;
  image: string;
  status: string;
  sortOrder: number;
  version?: number;
  translations: CaseForm;
  sourceTranslations: Translations;
}

const SECTOR_LABELS: Record<string, string> = {
  office: '办公', hotel: '酒店', hospital: '医疗', education: '教育', residential: '住宅', retail: '商业零售',
};

/** 案例只有 `zh` 标题必填（后端 `validateForCreate` 只校验 zh）。 */
const REQUIRED_LANGS = ['zh'] as const;

export default function AdminCases() {
  const [successMsg, setSuccessMsg] = useState('');
  const [editing, setEditing] = useState<CaseFormState | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [showForm, setShowForm] = useState(false);
  const [page, setPage] = useState(0);

  // 取数走 lib/useAdminFetch（OP-12）：effect 里不再直接 setState，也不需要白条 disable。
  // 页码变化即重新取数，并由 hook 丢弃过期响应（旧写法连点翻页时会被慢响应覆盖）。
  const { data, loading, error, setError, reload } = useAdminFetch(
    async () => {
      const r = await apiClient.getCases(page, 20);
      if (!r.success || !r.data) throw new Error(r.message || '获取列表失败');
      return {
        items: (r.data.content as CaseItem[] | undefined) ?? [],
        totalPages: r.data.totalPages || 0,
      };
    },
    [page],
    '获取列表失败',
  );
  const cases = data?.items ?? [];
  const totalPages = data?.totalPages ?? 0;

  const msg = (m: string) => { setSuccessMsg(m); setTimeout(() => setSuccessMsg(''), 2000); };

  const openNew = () => {
    setFormErrors({});
    setEditing({
      sector: 'office', image: '', status: 'PUBLISHED', sortOrder: 0,
      translations: toForm(null), sourceTranslations: undefined,
    });
    setShowForm(true);
  };
  const openEdit = (c: CaseItem) => {
    setFormErrors({});
    setEditing({
      id: c.id, sector: c.sector, image: c.image ?? '', status: c.status,
      sortOrder: c.sortOrder, version: c.version,
      translations: toForm(c), sourceTranslations: c.translations,
    });
    setShowForm(true);
  };

  const handleSave = async () => {
    if (!editing) return;
    const errs = validateCase(editing.translations);
    if (Object.keys(errs).length > 0) { setFormErrors(errs); return; }
    setFormErrors({});
    setError('');
    try {
      const payload = {
        sector: editing.sector,
        image: editing.image,
        status: editing.status,
        sortOrder: editing.sortOrder,
        // 译文经 toPayload 折成契约形状（只带用户碰过的语言）；更新时回传乐观锁版本号。
        ...toPayload(editing.translations),
        ...(editing.id ? { version: editing.version } : {}),
      };
      if (editing.id) {
        await apiClient.updateCase(editing.id, payload);
        msg('更新成功');
      } else {
        await apiClient.createCase(payload);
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
    try { await apiClient.deleteCase(id); reload(); msg('删除成功'); } catch { setError('删除失败'); }
  };

  const s = { color: 'var(--admin-text)' }, sm = { color: 'var(--admin-text-muted)' }, ss = { color: 'var(--admin-text-secondary)' };
  const fieldLabel = 'text-xs block mb-1';
  const fieldStyle = { background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div><h1 className="text-2xl font-bold" style={adminText}>案例管理</h1><p className="text-sm mt-0.5" style={adminTextMuted}>管理成功案例和项目展示</p></div>
        <button onClick={openNew} className="px-4 py-2 text-sm font-medium rounded-2xl text-white active:scale-[0.98] cursor-pointer" style={{ background: '#18181b' }}>新建案例</button>
      </div>

      {successMsg && <div className="p-3 rounded-2xl text-sm" style={{ background: 'var(--admin-green-bg)', color: 'var(--admin-green)' }}>{successMsg}</div>}
      {error && <div className="p-3 rounded-2xl text-sm flex items-center gap-2" style={{ background: 'rgba(239,68,68,0.08)', color: '#ef4444' }}>{error}<button onClick={() => setError('')} className="ms-auto text-xs underline cursor-pointer">关闭</button></div>}

      <div className="admin-card overflow-hidden">
        {loading ? <p className="text-sm py-12 text-center" style={sm}>加载中...</p> :
         cases.length === 0 ? <p className="text-sm py-12 text-center" style={sm}>暂无案例，点击“新建案例”创建</p> :
        <div className="overflow-x-auto"><table className="w-full"><thead><tr style={{ borderBottom: '1px solid var(--admin-border)' }}>
          {['图片','标题','行业','状态','排序','创建时间','操作'].map(h => <th key={h} className="text-start py-2.5 px-3 text-xs font-semibold uppercase" style={adminTextMuted}>{h}</th>)}
        </tr></thead>
        <tbody>{cases.map(c => (
          <tr key={c.id} className="transition-colors" style={{ borderBottom: '1px solid var(--admin-border)' }}>
            <td className="py-2.5 px-3">{c.image ? <img src={c.image} className="w-10 h-10 rounded-2xl object-cover" /> : <div className="w-10 h-10 rounded-2xl" style={{ background: 'var(--admin-bg-hover)' }} />}</td>
            <td className="py-2.5 px-3 text-sm font-medium" style={s}>{translationEntry(c.translations, 'zh')?.title || ''}</td>
            <td className="py-2.5 px-3"><span className="px-2 py-0.5 rounded-full text-xs" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>{SECTOR_LABELS[c.sector] || c.sector}</span></td>
            <td className="py-2.5 px-3"><span className="px-2 py-0.5 rounded-full text-xs font-medium" style={c.status === 'PUBLISHED' ? { background: 'rgba(16,185,129,0.08)', color: '#059669' } : { background: 'rgba(156,163,175,0.15)', color: '#6b7280' }}>{c.status === 'PUBLISHED' ? '已发布' : '草稿'}</span></td>
            <td className="py-2.5 px-3 text-xs" style={ss}>{c.sortOrder}</td>
            <td className="py-2.5 px-3 text-xs" style={sm}>{new Date(c.createdAt).toLocaleDateString('zh-CN')}</td>
            <td className="py-2.5 px-3"><div className="flex gap-1">
              <button onClick={() => openEdit(c)} className="px-2.5 py-1 text-xs rounded-2xl cursor-pointer hover:bg-[var(--admin-bg-hover)] hover:text-[var(--admin-text)] text-[var(--admin-text-muted)]">编辑</button>
              <button onClick={() => handleDelete(c.id)} className="px-2.5 py-1 text-xs rounded-2xl cursor-pointer hover:bg-[rgba(239,68,68,0.08)] hover:text-[#ef4444] text-[var(--admin-text-muted)]">删除</button>
            </div></td>
          </tr>
        ))}</tbody></table></div>}
        {totalPages > 1 && <div className="flex justify-between px-4 py-3" style={{ borderTop: '1px solid var(--admin-border)' }}><span className="text-xs" style={sm}>第 {page + 1}/{totalPages} 页</span><div className="flex gap-1"><button onClick={() => setPage(Math.max(0, page - 1))} disabled={page === 0} className="px-3 py-1.5 text-xs rounded-2xl cursor-pointer disabled:opacity-30" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>上一页</button><button onClick={() => setPage(Math.min(totalPages - 1, page + 1))} disabled={page >= totalPages - 1} className="px-3 py-1.5 text-xs rounded-2xl cursor-pointer disabled:opacity-30" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>下一页</button></div></div>}
      </div>

      {/* Form Modal */}
      {showForm && editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.3)', backdropFilter: 'blur(2px)' }} onClick={() => setShowForm(false)}>
          <div className="admin-card p-6 max-w-4xl w-full max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-semibold mb-4" style={s}>{editing.id ? '编辑案例' : '新建案例'}</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div><label className={fieldLabel} style={sm}>行业</label><select value={editing.sector} onChange={e => setEditing({ ...editing, sector: e.target.value })} className="w-full px-3 py-2.5 rounded-2xl text-sm cursor-pointer" style={fieldStyle}>{Object.entries(SECTOR_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
              <div><label className={fieldLabel} style={sm}>封面图URL</label><input value={editing.image} onChange={e => setEditing({ ...editing, image: e.target.value })} className="w-full px-3 py-2.5 rounded-2xl text-sm" style={fieldStyle} /></div>
              <div><label className={fieldLabel} style={sm}>状态</label><select value={editing.status} onChange={e => setEditing({ ...editing, status: e.target.value })} className="w-full px-3 py-2.5 rounded-2xl text-sm cursor-pointer" style={fieldStyle}><option value="PUBLISHED">已发布</option><option value="DRAFT">草稿</option></select></div>
              <div><label className={fieldLabel} style={sm}>排序</label><input type="number" value={editing.sortOrder} onChange={e => setEditing({ ...editing, sortOrder: parseInt(e.target.value) || 0 })} className="w-full px-3 py-2.5 rounded-2xl text-sm" style={fieldStyle} /></div>
            </div>

            <div className="mt-6">
              <TranslationsPanel
                fields={CASE_FIELDS}
                primaryField={CASE_PRIMARY_FIELD}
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
