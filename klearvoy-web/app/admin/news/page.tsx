'use client';

import { useState, useEffect, useRef } from 'react';
import { apiClient } from '@/lib/api';
import { useAdminFetch } from '@/lib/useAdminFetch';
import { useFlashMessage } from '@/lib/useFlashMessage';
import { useAdminNarrow } from '@/lib/useAdminNarrow';
import AdminDialog from '@/components/admin/AdminDialog';
import ConfirmDialog from '@/components/admin/ConfirmDialog';
import { AdminPageHead } from '@/components/admin/AdminPageHead';
import {
  AdminBanner,
  AdminEmpty,
  AdminPager,
  AdminPill,
  AdminViewSeg,
  isAdminControlTarget,
  type AdminListView,
} from '@/components/admin/AdminListChrome';
import { ListLoading } from '@/components/admin/ListState';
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
import { adminDangerText, adminText, adminTextSecondary } from '@/lib/admin-theme';
import { Document, MagnifyingGlass, Photo, Trash } from '@/components/icons';
import type { NewsItem } from '@/lib/contract';

/**
 * 新闻条目（列表响应形状）来自 `lib/contract.ts#NewsItem`——**不在页面里手写**。
 *
 * ⚠️ 这里曾有一段 13 行的本地 `interface NewsItem`：`apiClient.getNews()` 当时返回
 * `PageResponse<unknown>`，页面用 `as NewsItem[]` 把断点补回来。于是"手写类型 + 断言"
 * 让漂移变成静默的——`tsc` 全绿、运行时读到 `undefined`。
 */

/** 弹窗表单状态：非译文字段 + 10 语言译文模型 + 只读原始译文（面板徽章用）。 */
interface NewsFormState {
  id?: number;
  category: string;
  image: string;
  status: string;
  featured: boolean;
  /** 编辑中可以暂时是空串；失焦或保存时再收成整数。 */
  sortOrder: number | '';
  version?: number;
  translations: NewsForm;
  sourceTranslations: Translations;
}

const CAT_LABELS: Record<string, string> = {
  product: '产品', exhibition: '展会', company: '公司', industry: '行业',
};

/** 新闻只有 `zh` 标题必填（后端 `validateForCreate` 只校验 zh）。 */
const REQUIRED_LANGS = ['zh'] as const;
const PAGE_SIZE = 20;
/** 与 NewsRequest 的 @Size(max = 500) 一致。列是 varchar(500)。 */
const COVER_MAX = 500;
/** 后端 sortOrder 是 Integer。超过这个值 Jackson 直接 400。 */
const SORT_ORDER_MAX = 2147483647;

/** 输入过程中留着空串。非数字不改当前值。 */
function draftSortOrder(raw: string): number | '' | null {
  if (raw === '') return '';
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) ? n : null;
}

/** 失焦或保存：空串当 0，并收进 0..Integer.MAX_VALUE。 */
function commitSortOrder(value: number | ''): number {
  if (value === '' || !Number.isFinite(value) || value <= 0) return 0;
  const n = Math.trunc(value);
  return n > SORT_ORDER_MAX ? SORT_ORDER_MAX : n;
}

export default function AdminNews() {
  const narrow = useAdminNarrow();
  const { message: successMsg, show: msg } = useFlashMessage();
  const [editing, setEditing] = useState<NewsFormState | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [showForm, setShowForm] = useState(false);
  // KV-45：未保存关闭改用站内确认弹窗，不再用 window.confirm。
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [view, setView] = useState<AdminListView>('table');
  const [showDeleted, setShowDeleted] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  // 保存/删除失败写在当前弹窗里。页面横幅在整屏遮罩后面，焦点出不去。
  const [dialogError, setDialogError] = useState('');
  // 打开弹窗时的快照：点遮罩 / 按 Esc 关闭前据此判断"是否改过"。
  const formSnapshotRef = useRef('');
  const closeDelete = () => {
    setShowDeleteConfirm(null);
    setDialogError('');
  };

  // KV-17：输入停 300ms 再搜；关键词变化回到第 1 页。
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // 取数走 lib/useAdminFetch（OP-12）：effect 里不再直接 setState，也不需要白条 disable。
  // mode 对上当前视图，避免切到「已删除」失败时把在售行画成「恢复」。
  const loadFailure = showDeleted ? '获取已删除新闻失败' : '获取列表失败';
  const { data, loading, error, setError, reload } = useAdminFetch(
    async () => {
      const r = showDeleted
        ? await apiClient.getDeletedNews(page, PAGE_SIZE, debouncedSearch || undefined)
        : await apiClient.getNews(page, PAGE_SIZE, debouncedSearch || undefined);
      if (!r.success || !r.data) throw new Error(r.message || loadFailure);
      return {
        mode: showDeleted,
        items: r.data.content ?? [],
        totalPages: r.data.totalPages || 0,
        totalElements: r.data.totalElements ?? (r.data.content?.length ?? 0),
      };
    },
    [page, showDeleted, debouncedSearch],
    loadFailure,
  );
  const aligned = data?.mode === showDeleted ? data : null;
  const news = aligned?.items ?? [];
  const totalPages = aligned?.totalPages ?? 0;
  const totalElements = aligned?.totalElements ?? 0;
  const pending = loading || (data != null && data.mode !== showDeleted && !error);
  const showTable = !narrow && view === 'table';

  const openNew = () => {
    const next: NewsFormState = {
      category: 'product', image: '', status: 'PUBLISHED', featured: false, sortOrder: 0,
      translations: toForm(null), sourceTranslations: undefined,
    };
    setFormErrors({});
    setDialogError('');
    setEditing(next);
    formSnapshotRef.current = JSON.stringify(next);
    setShowForm(true);
  };
  const openEdit = (n: NewsItem) => {
    const next: NewsFormState = {
      id: n.id, category: n.category, image: n.image ?? '', status: n.status,
      featured: n.featured, sortOrder: n.sortOrder, version: n.version,
      translations: toForm(n), sourceTranslations: n.translations,
    };
    setFormErrors({});
    setDialogError('');
    setEditing(next);
    formSnapshotRef.current = JSON.stringify(next);
    setShowForm(true);
  };

  /** 关闭表单：改过内容就先确认，避免点遮罩/Esc 把半填的译文静默丢掉。 */
  const closeForm = () => {
    if (saving) return;
    if (editing && JSON.stringify(editing) !== formSnapshotRef.current) {
      setConfirmDiscardOpen(true);
      return;
    }
    closeFormNow();
  };

  /** 确认放弃（或本来就没有改动）后真正关闭。 */
  const closeFormNow = () => {
    setConfirmDiscardOpen(false);
    setShowForm(false);
    setDialogError('');
  };

  const handleSave = async () => {
    if (!editing || saving) return;
    const sortOrder = commitSortOrder(editing.sortOrder);
    if (sortOrder !== editing.sortOrder) setEditing((prev) => (prev ? { ...prev, sortOrder } : prev));
    const errs = validateNews(editing.translations);
    // maxLength 拦不住绕过属性写入的超长封面。超限只留在字段下，不打接口。
    if (Object.keys(errs).length > 0 || editing.image.length > COVER_MAX) { setFormErrors(errs); return; }
    setFormErrors({});
    setError('');
    setDialogError('');
    setSaving(true);
    try {
      const payload = {
        category: editing.category,
        image: editing.image,
        status: editing.status,
        featured: editing.featured,
        sortOrder,
        // 译文经 toPayload 折成契约形状（只带用户碰过的语言）；更新时回传乐观锁版本号。
        ...toPayload(editing.translations),
        ...(editing.id ? { version: editing.version } : {}),
      };
      const res = editing.id
        ? await apiClient.updateNews(editing.id, payload)
        : await apiClient.createNews(payload);
      // 200 + success:false 也算失败：旧写法会照常关弹窗并提示"更新成功"。
      if (!res.success) { setDialogError(res.message || '保存失败'); return; }
      msg(editing.id ? '更新成功' : '创建成功');
      setShowForm(false); reload();
    } catch (err) {
      // 409 = 期间已被他人改过，如实显示后端文案（别笼统报"保存失败"）
      setDialogError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const openDeleted = () => { setShowDeleted(true); setPage(0); closeDelete(); setShowForm(false); };
  const closeDeleted = () => { setShowDeleted(false); setPage(0); closeDelete(); };

  const handleDelete = async (id: number) => {
    setDialogError('');
    try {
      await apiClient.deleteNews(id);
      closeDelete();
      // C7：删掉当前页最后一条后仍停在本页，就会得到「空列表 + 页码 N」的假空页。
      // 当前页只剩这 1 条且不是第一页时退回上一页（page 变化会触发 refetch）；否则原地刷新。
      if (news.length <= 1 && page > 0) setPage(page - 1);
      else reload();
      msg('已移入已删除');
    } catch { setDialogError('删除失败'); }
  };
  const handleRestore = async (id: number) => {
    try {
      await apiClient.restoreNews(id);
      // KV-35：与删除同口径——当前页只剩这一条且不在第一页时退回上一页，
      // 否则列表变空、分页条在 totalPages<=1 时消失，用户会以为回收站已清空。
      if (news.length <= 1 && page > 0) setPage(page - 1);
      else reload();
      msg('已恢复');
    } catch { setError('恢复失败'); }
  };

  const fieldLabel = 'mb-1 block text-xs';
  const sm = { color: 'var(--muted)' };
  const coverTooLong = (editing?.image.length ?? 0) > COVER_MAX;

  const renderActions = (n: NewsItem) => (
    showDeleted ? (
      <button type="button" onClick={() => handleRestore(n.id)} className="admin-btn-ghost cursor-pointer text-xs">恢复</button>
    ) : (
      <div className="admin-row-actions">
        <button type="button" onClick={() => openEdit(n)} className="admin-row-btn cursor-pointer">编辑</button>
        <span className="admin-row-more">
          <button type="button" className="admin-icon-btn cursor-pointer" aria-label="更多">⋯</button>
          <button type="button" onClick={() => { setDialogError(''); setShowDeleteConfirm(n.id); }} className="admin-icon-btn is-danger cursor-pointer" aria-label="删除"><Trash size={16} /></button>
        </span>
      </div>
    )
  );

  return (
    <div>
      {successMsg && <AdminBanner tone="ok">{successMsg}</AdminBanner>}
      {error && <AdminBanner tone="err" onClose={() => setError('')}>{error}</AdminBanner>}

      <AdminPageHead
        eyebrow="内容"
        title={showDeleted ? '已删除' : '新闻'}
        count={aligned ? totalElements : undefined}
        meta={showDeleted ? '已删除的新闻可以恢复。' : '单击一行打开编辑'}
        actions={showDeleted ? (
          <button type="button" onClick={closeDeleted} className="admin-btn-ghost cursor-pointer text-sm">返回列表</button>
        ) : (
          <>
            <button type="button" onClick={openDeleted} className="admin-btn-ghost cursor-pointer text-sm">已删除</button>
            <button type="button" onClick={openNew} className="admin-btn-primary cursor-pointer text-sm">+ 新建新闻</button>
          </>
        )}
      />

      <div className="admin-paper">
        <div className="admin-toolbar" role="toolbar" aria-label="新闻工具条">
          <div className="admin-search">
            <MagnifyingGlass size={16} />
            <input
              className="search"
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              maxLength={200}
              placeholder="搜索已校对标题..."
              aria-label="搜索新闻标题"
            />
          </div>
          <span className="flex-1" />
          <AdminViewSeg view={view} narrow={narrow} onChange={setView} />
        </div>

        {pending ? <ListLoading rows={6} /> : error && news.length === 0 ? null : news.length === 0 ? (
          <AdminEmpty
            icon={<Document size={20} />}
            title={debouncedSearch ? `没有匹配「${debouncedSearch}」的新闻` : showDeleted ? '已删除是空的' : '暂无新闻'}
            hint={debouncedSearch ? '搜索只匹配已校对标题。' : showDeleted ? '已删除的新闻会出现在这里。' : '点击“新建新闻”创建'}
          />
        ) : showTable ? (
          <div className={`admin-list-table${showDeleted ? '' : ' is-openable'}`}>
            <table>
              <thead>
                <tr>
                  {['标题', '分类', '精选', '状态', '排序', '发布时间', '操作'].map(h => (
                    <th key={h} className={h === '操作' ? 'text-end' : undefined}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {news.map(n => {
                  const title = translationEntry(n.translations, 'zh')?.title || '';
                  const published = n.status === 'PUBLISHED';
                  return (
                    <tr
                      key={n.id}
                      tabIndex={showDeleted ? undefined : 0}
                      onClick={showDeleted ? undefined : (event) => {
                        if (isAdminControlTarget(event.target)) return;
                        openEdit(n);
                      }}
                      onKeyDown={showDeleted ? undefined : (event) => {
                        if (isAdminControlTarget(event.target)) return;
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          openEdit(n);
                        }
                      }}
                    >
                      <td>
                        <span className="flex min-w-0 items-center gap-3">
                          {n.image
                            ? <img src={n.image} alt={title || '新闻封面'} className="admin-thumb" />
                            : <span className="admin-thumb flex items-center justify-center"><Photo size={16} /></span>}
                          <span className="block truncate font-semibold">{title}</span>
                        </span>
                      </td>
                      <td>{CAT_LABELS[n.category] || n.category}</td>
                      <td>{n.featured ? <AdminPill>精选</AdminPill> : <span style={sm}>-</span>}</td>
                      <td><AdminPill tone={published ? 'on' : 'draft'}>{published ? '已发布' : '草稿'}</AdminPill></td>
                      <td className="tabular-nums">{n.sortOrder}</td>
                      <td style={sm}>{n.publishedAt ? new Date(n.publishedAt).toLocaleDateString('zh-CN') : '-'}</td>
                      <td>{renderActions(n)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="admin-cards">
            {news.map(n => {
              const title = translationEntry(n.translations, 'zh')?.title || '';
              const published = n.status === 'PUBLISHED';
              return (
                <article
                  key={n.id}
                  className="admin-product-card"
                  style={showDeleted ? { cursor: 'default' } : undefined}
                  tabIndex={showDeleted ? undefined : 0}
                  onClick={showDeleted ? undefined : (event) => {
                    if (isAdminControlTarget(event.target)) return;
                    openEdit(n);
                  }}
                  onKeyDown={showDeleted ? undefined : (event) => {
                    if (isAdminControlTarget(event.target)) return;
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      openEdit(n);
                    }
                  }}
                >
                  <div className="admin-card-media">
                    {n.image
                      ? <img src={n.image} alt={title || '新闻封面'} />
                      : <span className="absolute inset-0 flex items-center justify-center"><Photo size={16} /></span>}
                  </div>
                  <div className="admin-card-body">
                    <span className="truncate font-semibold">{title || '未命名新闻'}</span>
                    <span className="truncate text-body-sm" style={sm}>
                      {CAT_LABELS[n.category] || n.category} · 排序 {n.sortOrder}
                    </span>
                    <span className="text-body-sm" style={sm}>{n.publishedAt ? new Date(n.publishedAt).toLocaleDateString('zh-CN') : '-'}</span>
                  </div>
                  <div className="admin-card-side">
                    <AdminPill tone={published ? 'on' : 'draft'}>{published ? '已发布' : '草稿'}</AdminPill>
                    {n.featured ? <AdminPill>精选</AdminPill> : null}
                    {renderActions(n)}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <AdminPager page={page} totalPages={totalPages} totalElements={totalElements} pageSize={PAGE_SIZE} onPage={setPage} />
      </div>

      <AdminDialog
        open={showDeleteConfirm !== null}
        title="确认删除"
        error={dialogError}
        onClose={closeDelete}
        footer={<>
          <button type="button" onClick={closeDelete} className="admin-btn-ghost cursor-pointer text-sm">取消</button>
          <button type="button" onClick={() => showDeleteConfirm !== null && handleDelete(showDeleteConfirm)} className="admin-btn-danger cursor-pointer">确认删除</button>
        </>}>
        <p className="text-sm" style={adminTextSecondary}>确定要删除这条新闻吗？删除后移入已删除，可以恢复。</p>
      </AdminDialog>

      {showForm && editing && !confirmDiscardOpen && (
        <AdminDialog
          open
          placement="end"
          title={editing.id ? '编辑新闻' : '新建新闻'}
          error={dialogError}
          onClose={closeForm}
          busy={saving}
          panelClassName="max-w-4xl"
          footer={<>
            <button type="button" onClick={closeForm} disabled={saving} className="admin-btn-ghost cursor-pointer text-sm disabled:opacity-50">取消</button>
            <button type="button" onClick={handleSave} disabled={saving} className="admin-btn-primary cursor-pointer text-sm disabled:opacity-50">{saving ? '保存中...' : '保存'}</button>
          </>}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="news-category" className={fieldLabel} style={sm}>分类</label>
              <select id="news-category" value={editing.category} onChange={e => setEditing({ ...editing, category: e.target.value })} className="admin-input cursor-pointer text-sm">
                {Object.entries(CAT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="news-cover" className={fieldLabel} style={sm}>封面图URL</label>
              <input id="news-cover" value={editing.image} onChange={e => setEditing({ ...editing, image: e.target.value })} maxLength={COVER_MAX} aria-invalid={coverTooLong || undefined} aria-describedby={coverTooLong ? 'news-cover-hint news-cover-error' : 'news-cover-hint'} className="admin-input text-sm" />
              <p id="news-cover-hint" className="mt-1 text-xs" style={sm}>最多 500 字</p>
              {coverTooLong && <p id="news-cover-error" role="alert" className="mt-1 text-xs" style={adminDangerText}>图片地址不能超过 500 字</p>}
            </div>
            <fieldset className="min-w-0">
              <legend className={fieldLabel} style={sm}>状态</legend>
              <div className="admin-radios">
                {(['PUBLISHED', 'DRAFT'] as const).map(value => (
                  <label key={value} className="inline-flex items-center gap-2 text-sm" style={adminTextSecondary}>
                    <input type="radio" name="news-status" value={value} checked={editing.status === value} onChange={e => setEditing({ ...editing, status: e.target.value })} />
                    {value === 'PUBLISHED' ? '已发布' : '草稿'}
                  </label>
                ))}
                {editing.status !== 'PUBLISHED' && editing.status !== 'DRAFT' && (
                  <label className="inline-flex items-center gap-2 text-sm" style={adminTextSecondary}>
                    <input type="radio" name="news-status" value={editing.status} checked onChange={() => {}} />
                    {editing.status}
                  </label>
                )}
              </div>
            </fieldset>
            <div className="flex items-end gap-4">
              <label className="flex cursor-pointer items-center gap-2 pb-1">
                <input className="admin-check" type="checkbox" checked={editing.featured} onChange={e => setEditing({ ...editing, featured: e.target.checked })} />
                <span className="text-sm" style={adminText}>精选</span>
              </label>
              <div className="flex-1">
                <label htmlFor="news-sort" className={fieldLabel} style={sm}>排序</label>
                <input
                  id="news-sort"
                  type="number"
                  min={0}
                  max={SORT_ORDER_MAX}
                  value={editing.sortOrder}
                  onChange={(e) => {
                    const next = draftSortOrder(e.target.value);
                    if (next === null) return;
                    setEditing((prev) => (prev ? { ...prev, sortOrder: next } : prev));
                  }}
                  onBlur={() => {
                    setEditing((prev) => {
                      if (!prev) return prev;
                      const sortOrder = commitSortOrder(prev.sortOrder);
                      return sortOrder === prev.sortOrder ? prev : { ...prev, sortOrder };
                    });
                  }}
                  className="admin-input text-sm"
                />
              </div>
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
        </AdminDialog>
      )}

      <ConfirmDialog
        open={confirmDiscardOpen}
        title="放弃未保存的修改？"
        description="关闭后本次填写的内容不会保存。"
        confirmLabel="放弃修改"
        danger
        onConfirm={closeFormNow}
        onCancel={() => setConfirmDiscardOpen(false)}
      />
    </div>
  );
}
