'use client';

import { useState, useRef } from 'react';
import { apiClient } from '@/lib/api';
import { useAdminFetch } from '@/lib/useAdminFetch';
import { useFlashMessage } from '@/lib/useFlashMessage';
import AdminDialog from '@/components/admin/AdminDialog';
import { AdminNarrow, AdminRecordCard, AdminWide, adminCardActionClass } from '@/components/admin/AdminRecordList';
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
import { adminText, adminTextSecondary } from '@/lib/admin-theme';
import type { CaseItem } from '@/lib/contract';

/**
 * 案例条目（列表响应形状）来自 `lib/contract.ts#CaseItem`——**不在页面里手写**。
 *
 * ⚠️ 这里曾有一段 11 行的本地 `interface CaseItem`：`apiClient.getCases()` 当时返回
 * `PageResponse<unknown>`，页面用 `as CaseItem[]` 把断点补回来。于是后端 `CaseResponse`
 * 改一个字段名，`tsc` 全绿、运营看到空白列。类型现在由契约收窄一次，断言随之删掉。
 */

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
  const { message: successMsg, show: msg } = useFlashMessage();
  const [editing, setEditing] = useState<CaseFormState | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [showForm, setShowForm] = useState(false);
  const [page, setPage] = useState(0);
  const [showDeleted, setShowDeleted] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  // 打开弹窗时的快照：点遮罩 / 按 Esc 关闭前据此判断"是否改过"。
  const formSnapshotRef = useRef('');

  // 取数走 lib/useAdminFetch（OP-12）：effect 里不再直接 setState，也不需要白条 disable。
  // 页码变化即重新取数，并由 hook 丢弃过期响应（旧写法连点翻页时会被慢响应覆盖）。
  // mode 对上当前视图，避免切到「已删除」失败时把在售行画成「恢复」。
  const loadFailure = showDeleted ? '获取已删除案例失败' : '获取列表失败';
  const { data, loading, error, setError, reload } = useAdminFetch(
    async () => {
      const r = showDeleted
        ? await apiClient.getDeletedCases(page, 20)
        : await apiClient.getCases(page, 20);
      if (!r.success || !r.data) throw new Error(r.message || loadFailure);
      return {
        mode: showDeleted,
        items: r.data.content ?? [],
        totalPages: r.data.totalPages || 0,
      };
    },
    [page, showDeleted],
    loadFailure,
  );
  const aligned = data?.mode === showDeleted ? data : null;
  const cases = aligned?.items ?? [];
  const totalPages = aligned?.totalPages ?? 0;
  const pending = loading || (data != null && data.mode !== showDeleted && !error);


  const openNew = () => {
    const next: CaseFormState = {
      sector: 'office', image: '', status: 'PUBLISHED', sortOrder: 0,
      translations: toForm(null), sourceTranslations: undefined,
    };
    setFormErrors({});
    setEditing(next);
    formSnapshotRef.current = JSON.stringify(next);
    setShowForm(true);
  };
  const openEdit = (c: CaseItem) => {
    const next: CaseFormState = {
      id: c.id, sector: c.sector, image: c.image ?? '', status: c.status,
      sortOrder: c.sortOrder, version: c.version,
      translations: toForm(c), sourceTranslations: c.translations,
    };
    setFormErrors({});
    setEditing(next);
    formSnapshotRef.current = JSON.stringify(next);
    setShowForm(true);
  };

  /** 关闭表单：改过内容就先确认，避免点遮罩/Esc 把半填的译文静默丢掉。 */
  const closeForm = () => {
    if (saving) return;
    if (editing && JSON.stringify(editing) !== formSnapshotRef.current
      && !confirm('有未保存的修改，确定关闭吗？')) return;
    setShowForm(false);
  };

  const handleSave = async () => {
    if (!editing || saving) return;
    const errs = validateCase(editing.translations);
    if (Object.keys(errs).length > 0) { setFormErrors(errs); return; }
    setFormErrors({});
    setError('');
    setSaving(true);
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
      const res = editing.id
        ? await apiClient.updateCase(editing.id, payload)
        : await apiClient.createCase(payload);
      // 200 + success:false 也算失败：旧写法会照常关弹窗并提示"更新成功"。
      if (!res.success) { setError(res.message || '保存失败'); return; }
      msg(editing.id ? '更新成功' : '创建成功');
      setShowForm(false); reload();
    } catch (err) {
      // 409 = 期间已被他人改过，如实显示后端文案（别笼统报"保存失败"）
      setError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const openDeleted = () => { setShowDeleted(true); setPage(0); setShowDeleteConfirm(null); setShowForm(false); };
  const closeDeleted = () => { setShowDeleted(false); setPage(0); setShowDeleteConfirm(null); };

  const handleDelete = async (id: number) => {
      try {
      await apiClient.deleteCase(id);
      setShowDeleteConfirm(null);
      // C7：删掉当前页最后一条后仍停在本页，就会得到「空列表 + 页码 N」的假空页。
      // 当前页只剩这 1 条且不是第一页时退回上一页（page 变化会触发 refetch）；否则原地刷新。
      if (cases.length <= 1 && page > 0) setPage(page - 1);
      else reload();
      msg('已移入已删除');
    } catch { setError('删除失败'); }
  };
  const handleRestore = async (id: number) => {
    try {
      await apiClient.restoreCase(id);
      reload();
      msg('已恢复');
    } catch { setError('恢复失败'); }
  };

  const s = { color: 'var(--admin-text)' }, sm = { color: 'var(--admin-text-muted)' }, ss = { color: 'var(--admin-text-secondary)' };
  const fieldLabel = 'text-xs block mb-1';
  const fieldStyle = { background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div><h1 className="text-h3 font-bold" style={adminText}>{showDeleted ? '已删除' : '案例管理'}</h1><p className="text-body-sm mt-1" style={adminTextSecondary}>{showDeleted ? '已删除的案例可以恢复。' : '管理成功案例和项目展示'}</p></div>
        <div className="flex flex-wrap items-center gap-2">
          {showDeleted ? (
            <button type="button" onClick={closeDeleted} className="px-4 py-2 text-sm font-medium rounded-2xl cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>返回列表</button>
          ) : (
            <>
              <button type="button" onClick={openDeleted} className="px-4 py-2 text-sm font-medium rounded-2xl cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>已删除</button>
              <button onClick={openNew} className="px-4 py-2 text-sm font-medium rounded-2xl text-white active:scale-[0.98] cursor-pointer" style={{ background: 'var(--ink)' }}>新建案例</button>
            </>
          )}
        </div>
      </div>

      {successMsg && <div className="p-3 rounded-2xl text-sm" style={{ background: 'var(--admin-green-bg)', color: 'var(--admin-green)' }}>{successMsg}</div>}
      {error && <div className="p-3 rounded-2xl text-sm flex items-center gap-2" style={{ background: 'rgba(239,68,68,0.08)', color: 'var(--danger)' }}>{error}<button onClick={() => setError('')} className="ms-auto text-xs underline cursor-pointer">关闭</button></div>}

      <div className="admin-card overflow-hidden">
        {pending ? <p className="text-sm py-12 text-center" style={sm}>加载中...</p> :
         cases.length === 0 ? <p className="text-sm py-12 text-center" style={sm}>{showDeleted ? '已删除是空的' : '暂无案例，点击“新建案例”创建'}</p> :
        <><AdminWide><div className="overflow-x-auto"><table className="w-full"><thead><tr style={{ borderBottom: '1px solid var(--admin-border)' }}>
          {['图片','标题','行业','状态','排序','创建时间','操作'].map(h => <th key={h} className="text-start py-2.5 px-3 text-xs font-semibold uppercase" style={adminTextSecondary}>{h}</th>)}
        </tr></thead>
        <tbody>{cases.map(c => (
          <tr key={c.id} className="transition-colors" style={{ borderBottom: '1px solid var(--admin-border)' }}>
            <td className="py-2.5 px-3">{c.image ? <img src={c.image} alt="" className="w-10 h-10 rounded-2xl object-cover" /> : <div className="w-10 h-10 rounded-2xl" style={{ background: 'var(--admin-bg-hover)' }} />}</td>
            <td className="py-2.5 px-3 text-sm font-medium" style={s}>{translationEntry(c.translations, 'zh')?.title || ''}</td>
            <td className="py-2.5 px-3"><span className="px-2 py-0.5 rounded-full text-xs" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>{SECTOR_LABELS[c.sector] || c.sector}</span></td>
            <td className="py-2.5 px-3"><span className="px-2 py-0.5 rounded-full text-xs font-medium" style={c.status === 'PUBLISHED' ? { background: 'rgba(16,185,129,0.08)', color: 'var(--success)' } : { background: 'var(--border-soft)', color: 'var(--slate)' }}>{c.status === 'PUBLISHED' ? '已发布' : '草稿'}</span></td>
            <td className="py-2.5 px-3 text-xs" style={ss}>{c.sortOrder}</td>
            <td className="py-2.5 px-3 text-xs" style={sm}>{new Date(c.createdAt).toLocaleDateString('zh-CN')}</td>
            <td className="py-2.5 px-3"><div className="flex gap-1">
              {showDeleted ? (
                <button type="button" onClick={() => handleRestore(c.id)} className="px-2.5 py-1 text-xs rounded-2xl cursor-pointer" style={{ background: 'var(--admin-green-bg)', color: 'var(--admin-green)' }}>恢复</button>
              ) : (
                <>
                  <button onClick={() => openEdit(c)} className="px-2.5 py-1 text-xs rounded-2xl cursor-pointer hover:bg-[var(--admin-bg-hover)] hover:text-[var(--admin-text)] text-[var(--admin-text-muted)]">编辑</button>
                  <button type="button" onClick={() => setShowDeleteConfirm(c.id)} className="px-2.5 py-1 text-xs rounded-2xl cursor-pointer hover:bg-[rgba(239,68,68,0.08)] hover:text-[var(--danger)] text-[var(--admin-text-muted)]">删除</button>
                </>
              )}
            </div></td>
          </tr>
        ))}</tbody></table></div></AdminWide>
        <AdminNarrow>
          {cases.map(c => {
            const title = translationEntry(c.translations, 'zh')?.title || '';
            const published = c.status === 'PUBLISHED';
            return (
              <AdminRecordCard
                key={c.id}
                media={c.image ? <img src={c.image} alt="" className="h-12 w-12 shrink-0 rounded-2xl object-cover" /> : <div className="h-12 w-12 shrink-0 rounded-2xl" style={{ background: 'var(--admin-bg-hover)' }} />}
                title={title || '未命名案例'}
                badge={<span className="whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium" style={published ? { background: 'rgba(16,185,129,0.08)', color: 'var(--success)' } : { background: 'var(--border-soft)', color: 'var(--slate)' }}>{published ? '已发布' : '草稿'}</span>}
                fields={[
                  { label: '行业', value: SECTOR_LABELS[c.sector] || c.sector },
                  { label: '排序', value: c.sortOrder },
                  { label: '创建时间', value: new Date(c.createdAt).toLocaleDateString('zh-CN') },
                ]}
                actions={showDeleted ? (
                  <button type="button" onClick={() => handleRestore(c.id)} className={adminCardActionClass} style={{ background: 'var(--admin-green-bg)', color: 'var(--admin-green)' }}>恢复</button>
                ) : (
                  <>
                    <button type="button" onClick={() => openEdit(c)} className={adminCardActionClass} style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text)' }}>编辑</button>
                    <button type="button" onClick={() => setShowDeleteConfirm(c.id)} className={adminCardActionClass} style={{ background: 'rgba(239,68,68,0.1)', color: 'var(--danger)' }}>删除</button>
                  </>
                )}
              />
            );
          })}
        </AdminNarrow></>}
        {totalPages > 1 && <div className="flex justify-between px-4 py-3" style={{ borderTop: '1px solid var(--admin-border)' }}><span className="text-xs" style={sm}>第 {page + 1}/{totalPages} 页</span><div className="flex gap-1"><button onClick={() => setPage(Math.max(0, page - 1))} disabled={page === 0} className="px-3 py-1.5 text-xs rounded-2xl cursor-pointer disabled:opacity-30" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>上一页</button><button onClick={() => setPage(Math.min(totalPages - 1, page + 1))} disabled={page >= totalPages - 1} className="px-3 py-1.5 text-xs rounded-2xl cursor-pointer disabled:opacity-30" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>下一页</button></div></div>}
      </div>

      <AdminDialog
        open={showDeleteConfirm !== null}
        title="确认删除"
        onClose={() => setShowDeleteConfirm(null)}
        footer={<>
          <button type="button" onClick={() => setShowDeleteConfirm(null)} className="px-4 py-2 text-sm rounded-2xl cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>取消</button>
          <button type="button" onClick={() => showDeleteConfirm !== null && handleDelete(showDeleteConfirm)} className="px-4 py-2 text-sm rounded-2xl cursor-pointer" style={{ background: 'var(--danger)', color: '#fff' }}>确认删除</button>
        </>}>
        <p className="text-sm" style={ss}>确定要删除这条案例吗？删除后移入已删除，可以恢复。</p>
      </AdminDialog>

      {/* Form Modal */}
      {showForm && editing && (
        <AdminDialog
          open
          title={editing.id ? '编辑案例' : '新建案例'}
          onClose={closeForm}
          busy={saving}
          panelClassName="max-w-4xl"
          footer={<>
            <button type="button" onClick={closeForm} disabled={saving} className="px-4 py-2 text-sm rounded-2xl cursor-pointer disabled:opacity-50" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>取消</button>
            <button type="button" onClick={handleSave} disabled={saving} className="px-4 py-2 text-sm font-medium rounded-2xl text-white cursor-pointer disabled:opacity-50" style={{ background: 'var(--ink)' }}>{saving ? '保存中...' : '保存'}</button>
          </>}>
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
        </AdminDialog>
      )}
    </div>
  );
}
