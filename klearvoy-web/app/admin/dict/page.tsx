'use client';

import { useState } from 'react';
import { apiClient } from '@/lib/api';
import { useAdminFetch } from '@/lib/useAdminFetch';
import TranslationsPanel from '@/components/admin/TranslationsPanel';
import { translationEntry, type Translations } from '@/lib/translations';
import {
  readForm,
  validatePrimary,
  type TranslationFieldSpec,
  type TranslationForm,
} from '@/lib/translation-form';
import { SUPPORTED_LANGS } from '@/lib/lang';
import {
  SERIES_FIELDS,
  SERIES_PRIMARY_FIELD,
  toForm as toSeriesForm,
  toPayload as toSeriesPayload,
  validate as validateSeries,
} from '@/lib/series-form-mapping';
import {
  STYLE_FIELDS,
  STYLE_PRIMARY_FIELD,
  toForm as toStyleForm,
  toPayload as toStylePayload,
  validate as validateStyle,
} from '@/lib/style-form-mapping';

/**
 * 字典管理页（产品系列 / 材质 / 安装方式 / 类目 / 风格系列 / 表面处理）。
 *
 * ## 两个"编译过、运行不对"的口子在本页被修掉（B11 第 6 批）
 *
 * 1. 本页此前声明了手写的 `type DictItem = { id; code?; name; description?; version? }`，
 *    而 `getSeries()` 早已返回 `SeriesItem[]`（`{ id, slug, version, translations }`，**没有
 *    `name`/`description`**）。`useAdminFetch` 里一句 `return r.data as DictItem[]` 把类型检查
 *    关掉了，于是 `tsc` 全绿、运行时三处同时坏：
 *    - 系列 Tab 的「名称」列全空、「描述」列全 `-`；
 *    - 点「编辑」把空 `name` 载进表单 → 保存**把系列名抹掉**；
 *    - 点「新增」发的是 `{code,name,description}`，而后端 `SeriesCreateRequest` 要
 *      `{slug(必填), translations}` → 400/500。
 *    现在删除手写类型：系列行来自 `SeriesItem`（经 `translationEntry` 取 zh 名称/描述），
 *    材质/安装行来自契约收窄的 `DictItemResponse`。
 *
 * 2. 系列的「新增/编辑」表单补上 **URL 标识（slug，必填）**，提交 `{slug, translations}`；
 *    名称/描述改为 10 语言编辑面板。slug 的字符口径与后端 `SeriesService.normalizeSlug`
 *    一致（只允许 `[a-z0-9-]`），前端提前拦下才能给出可读文案。
 *
 * ## T05-B：新增三个维度（类目 / 风格系列 / 表面处理）
 *
 * 三个字典都是「`code` 单列 + `*_translations` 多语言表」范式，写接口是 `TaxonomyDictRequest`
 * （创建/更新共用）：
 * - **类目 / 表面处理**：只有「名称」一个可翻译字段，复用 `TranslationsPanel` 的单字段规格；
 * - **风格系列**：6 字段（名称/描述/风格关键词/目标客户/价格定位/设计特征），规格在
 *   `lib/style-form-mapping.ts`。
 *
 * 读接口走 **`/admin/list`**（含 draft 译文）而非公开读：公开读在控制器里会
 * `stripUnreviewedTranslations`，运营看不到也改不了未校对的条目（与 `getSeriesAdmin` 同因）。
 * 更新一律回传 `version`（乐观锁，缺了后端 409）。
 */

type TabKey = 'series' | 'material' | 'install' | 'category' | 'style' | 'finish';
const tabs: { key: TabKey; label: string }[] = [
  { key: 'series', label: '产品系列' },
  { key: 'material', label: '材质' },
  { key: 'install', label: '安装方式' },
  { key: 'category', label: '类目' },
  { key: 'style', label: '风格系列' },
  { key: 'finish', label: '表面处理' },
];

/** 显示 10 语言编辑面板的 Tab（材质/安装方式仍是旧的双语列，不走面板）。 */
const SHOW_PANEL_TABS: readonly TabKey[] = ['series', 'style', 'category', 'finish'];

/** 类目 / 表面处理只有「名称」一个可翻译字段（风格系列另有 6 字段规格模块）。 */
const NAME_FIELDS: readonly TranslationFieldSpec[] = [
  { key: 'name', label: '名称', control: 'input' },
];
const NAME_PRIMARY_FIELD = 'name';

/** 面板字段规格 + 主字段：按 Tab 取。 */
function panelSpec(tab: TabKey): { fields: readonly TranslationFieldSpec[]; primaryField: string } {
  if (tab === 'series') return { fields: SERIES_FIELDS, primaryField: SERIES_PRIMARY_FIELD };
  if (tab === 'style') return { fields: STYLE_FIELDS, primaryField: STYLE_PRIMARY_FIELD };
  return { fields: NAME_FIELDS, primaryField: NAME_PRIMARY_FIELD };
}

/** 从某 Tab 对应实体的译文里读入表单模型（数据口径：只有真实存在的语言行才进模型）。 */
function translationsForTab(tab: TabKey, translations: Translations): TranslationForm {
  if (tab === 'series') return toSeriesForm({ translations }).translations;
  if (tab === 'style') return toStyleForm({ translations }).translations;
  if (tab === 'category' || tab === 'finish') {
    return readForm(translations, SUPPORTED_LANGS, NAME_FIELDS);
  }
  // 材质 / 安装方式：名称仍是旧的双语列，不读译文。
  return {};
}

/** 单字段（名称）译文折回请求体：`{ 语言: { name } }`。 */
function toNameTranslations(form: TranslationForm): Record<string, { name: string }> {
  const out: Record<string, { name: string }> = {};
  for (const [lang, fields] of Object.entries(form)) {
    out[lang] = { name: fields.name ?? '' };
  }
  return out;
}

/** 归一化后的表格行：六种字典统一成同一形状，便于一套表格渲染。 */
interface DictRow {
  id: number;
  /** 系列：URL 标识。 */
  slug: string;
  /** 系列/类目/风格/表面处理/材质/安装：编码（系列为空）。 */
  code: string;
  /** 展示名（系列/类目/风格/表面处理取 `translations.zh.name`；材质/安装取 `name`）。 */
  name: string;
  /** 系列/风格系列：`translations.zh.description`。 */
  description: string;
  /** 乐观锁令牌（更新时需要；缺失则拒绝保存）。 */
  version?: number;
  /** 原始译文（只读，面板校对徽章用）。材质/安装无译文。 */
  translations: Translations;
}

/** 表单状态：把各 Tab 的字段放在一起，切换 Tab 时重置。 */
interface DictFormState {
  slug: string;
  code: string;
  name: string;
  description: string;
  translations: TranslationForm;
}

const emptyForm = (): DictFormState => ({
  slug: '',
  code: '',
  name: '',
  description: '',
  translations: {},
});

export default function AdminDict() {
  const [activeTab, setActiveTab] = useState<TabKey>('series');
  const [successMsg, setSuccessMsg] = useState('');
  const [editing, setEditing] = useState<DictRow | null>(null);
  const [adding, setAdding] = useState(false);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState<DictFormState>(emptyForm);

  // 取数走 lib/useAdminFetch（OP-12）：切 tab 即重新取数，effect 里不再直接 setState。
  const { data, loading, error, setError, reload: fetch } = useAdminFetch(
    async () => {
      if (activeTab === 'series') {
        const r = await apiClient.getSeries();
        if (!r.success || !Array.isArray(r.data)) throw new Error('获取数据失败');
        return r.data.map((s): DictRow => ({
          id: s.id,
          slug: s.slug,
          code: '',
          name: translationEntry(s.translations, 'zh')?.name ?? '',
          description: translationEntry(s.translations, 'zh')?.description ?? '',
          version: s.version,
          translations: s.translations,
        }));
      }
      if (activeTab === 'material' || activeTab === 'install') {
        const r = activeTab === 'material'
          ? await apiClient.getMaterials()
          : await apiClient.getInstallationMethods();
        if (!r.success || !Array.isArray(r.data)) throw new Error('获取数据失败');
        return r.data.map((d): DictRow => ({
          id: d.id,
          slug: '',
          code: d.code,
          name: d.name,
          description: '',
          version: d.version,
          translations: undefined,
        }));
      }
      // 类目 / 风格系列 / 表面处理：走 admin/list（含 draft 译文，运营才能校对与编辑）。
      const r = activeTab === 'category'
        ? await apiClient.getProductCategoriesAdmin()
        : activeTab === 'style'
          ? await apiClient.getProductStylesAdmin()
          : await apiClient.getSurfaceFinishesAdmin();
      if (!r.success || !Array.isArray(r.data)) throw new Error('获取数据失败');
      return r.data.map((d): DictRow => ({
        id: d.id,
        slug: '',
        code: d.code,
        name: translationEntry(d.translations, 'zh')?.name ?? '',
        description: activeTab === 'style'
          ? (translationEntry(d.translations, 'zh')?.description ?? '')
          : '',
        version: d.version,
        translations: d.translations,
      }));
    },
    [activeTab],
    '获取数据失败',
  );
  const items = data ?? [];

  const showMsg = (m: string) => { setSuccessMsg(m); setTimeout(() => setSuccessMsg(''), 2000); };
  const resetForm = () => { setForm(emptyForm()); setFormErrors({}); setAdding(false); setEditing(null); };

  const handleCreate = async () => {
    setError('');
    if (activeTab === 'series') {
      const series = { slug: form.slug, translations: form.translations };
      const errs = validateSeries(series);
      if (Object.keys(errs).length > 0) { setFormErrors(errs); return; }
      try { await apiClient.createSeries(toSeriesPayload(series)); resetForm(); fetch(); showMsg('创建成功'); }
      catch (err) { setError(err instanceof Error ? err.message : '创建失败'); }
      return;
    }
    if (activeTab === 'material' || activeTab === 'install') {
      if (!form.name.trim()) { setError('请输入名称'); return; }
      try {
        const payload = { code: form.code, name: form.name };
        if (activeTab === 'material') await apiClient.createMaterial(payload);
        else await apiClient.createInstallMethod(payload);
        resetForm(); fetch(); showMsg('创建成功');
      } catch (err) { setError(err instanceof Error ? err.message : '创建失败'); }
      return;
    }
    if (activeTab === 'style') {
      const style = { code: form.code, translations: form.translations };
      const errs = validateStyle(style);
      if (Object.keys(errs).length > 0) { setFormErrors(errs); return; }
      const payload = toStylePayload(style);
      try {
        await apiClient.createProductStyle({ code: payload.code, translations: payload.translations });
        resetForm(); fetch(); showMsg('创建成功');
      } catch (err) { setError(err instanceof Error ? err.message : '创建失败'); }
      return;
    }
    // 类目 / 表面处理：code + 单字段（名称）
    const errs = validatePrimary(form.translations, NAME_PRIMARY_FIELD, { zh: '请输入中文名称', en: '请输入英文名称' });
    if (form.code.trim() === '') errs.code = '请输入编码';
    if (Object.keys(errs).length > 0) { setFormErrors(errs); return; }
    const payload = { code: form.code.trim(), translations: toNameTranslations(form.translations) };
    try {
      if (activeTab === 'category') await apiClient.createProductCategory(payload);
      else await apiClient.createSurfaceFinish(payload);
      resetForm(); fetch(); showMsg('创建成功');
    } catch (err) { setError(err instanceof Error ? err.message : '创建失败'); }
  };

  const handleUpdate = async () => {
    if (!editing) return;
    // 乐观锁（OP-49）：更新必须回传读取时的版本号，否则"两人同时编辑"的后者会静默覆盖前者
    if (editing.version === undefined) { setError('未取得该条目的版本号，请刷新页面后重试'); return; }
    setError('');
    if (activeTab === 'series') {
      const series = { slug: form.slug, translations: form.translations };
      const errs = validateSeries(series);
      if (Object.keys(errs).length > 0) { setFormErrors(errs); return; }
      try { await apiClient.updateSeries(editing.id, { ...toSeriesPayload(series), version: editing.version }); resetForm(); fetch(); showMsg('更新成功'); }
      catch (err) { setError(err instanceof Error ? err.message : '更新失败'); }
      return;
    }
    if (activeTab === 'material' || activeTab === 'install') {
      if (!form.name.trim()) { setError('请输入名称'); return; }
      try {
        const payload: Record<string, string | number> = { version: editing.version };
        if (form.code) payload.code = form.code;
        payload.name = form.name;
        if (activeTab === 'material') await apiClient.updateMaterial(editing.id, payload);
        else await apiClient.updateInstallMethod(editing.id, payload);
        resetForm(); fetch(); showMsg('更新成功');
      } catch (err) { setError(err instanceof Error ? err.message : '更新失败'); }
      return;
    }
    if (activeTab === 'style') {
      const style = { code: form.code, translations: form.translations };
      const errs = validateStyle(style);
      if (Object.keys(errs).length > 0) { setFormErrors(errs); return; }
      const payload = toStylePayload(style);
      try {
        await apiClient.updateProductStyle(editing.id, { code: payload.code, translations: payload.translations, version: editing.version });
        resetForm(); fetch(); showMsg('更新成功');
      } catch (err) { setError(err instanceof Error ? err.message : '更新失败'); }
      return;
    }
    // 类目 / 表面处理
    const errs = validatePrimary(form.translations, NAME_PRIMARY_FIELD, { zh: '请输入中文名称', en: '请输入英文名称' });
    if (form.code.trim() === '') errs.code = '请输入编码';
    if (Object.keys(errs).length > 0) { setFormErrors(errs); return; }
    const payload = { code: form.code.trim(), translations: toNameTranslations(form.translations), version: editing.version };
    try {
      if (activeTab === 'category') await apiClient.updateProductCategory(editing.id, payload);
      else await apiClient.updateSurfaceFinish(editing.id, payload);
      resetForm(); fetch(); showMsg('更新成功');
    } catch (err) { setError(err instanceof Error ? err.message : '更新失败'); }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('确定删除？')) return;
    try {
      if (activeTab === 'series') await apiClient.deleteSeries(id);
      else if (activeTab === 'material') await apiClient.deleteMaterial(id);
      else if (activeTab === 'install') await apiClient.deleteInstallMethod(id);
      else if (activeTab === 'category') await apiClient.deleteProductCategory(id);
      else if (activeTab === 'style') await apiClient.deleteProductStyle(id);
      else await apiClient.deleteSurfaceFinish(id);
      fetch(); showMsg('删除成功');
    } catch { setError('删除失败'); }
  };

  const startEdit = (item: DictRow) => {
    setEditing(item);
    setFormErrors({});
    setForm({
      slug: item.slug,
      code: item.code,
      name: item.name,
      description: item.description,
      // 名称/描述走数据口径（只有真实存在的语言行才进模型）。
      translations: translationsForTab(activeTab, item.translations),
    });
    setAdding(false);
  };
  const startAdd = () => { resetForm(); setAdding(true); };

  const s = { color: 'var(--admin-text)' }, sm = { color: 'var(--admin-text-muted)' }, ss = { color: 'var(--admin-text-secondary)' };
  const inp = 'w-full px-3 py-2.5 rounded-2xl text-sm border transition-colors';
  const inpStyle = { background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' };
  const errStyle = { background: 'var(--admin-bg)', border: '1px solid rgba(239,68,68,0.6)', color: 'var(--admin-text)' };
  const isSeries = activeTab === 'series';
  const isCodeDict = activeTab === 'category' || activeTab === 'style' || activeTab === 'finish';
  const showPanel = SHOW_PANEL_TABS.includes(activeTab);
  const panel = panelSpec(activeTab);
  const showDescription = isSeries || activeTab === 'style';

  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-bold" style={s}>字典管理</h1><p className="text-sm mt-0.5" style={sm}>管理系统中的字典数据</p></div>
      {successMsg && <div className="p-3 rounded-2xl text-sm" style={{ background: 'var(--admin-green-bg)', color: 'var(--admin-green)' }}>{successMsg}</div>}
      {error && <div className="p-3 rounded-2xl text-sm flex items-center gap-2" style={{ background: 'rgba(239,68,68,0.08)', color: '#ef4444' }}>{error} <button onClick={() => setError('')} className="ms-auto text-xs underline cursor-pointer">关闭</button></div>}

      <div className="admin-card p-6">
        <div className="flex flex-wrap gap-2 mb-6">{tabs.map(t => <button key={t.key} onClick={() => { setActiveTab(t.key); resetForm(); }} className="px-4 py-2 text-sm font-medium rounded-2xl transition-colors cursor-pointer" style={activeTab === t.key ? { background: '#18181b', color: '#fff' } : { background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>{t.label}</button>)}</div>

        {/* Add button */}
        {!adding && !editing && <button onClick={startAdd} className="px-4 py-2 text-sm font-medium rounded-2xl text-white mb-4 active:scale-[0.98] cursor-pointer" style={{ background: '#18181b' }}>+ 新增</button>}

        {/* Form */}
        {(adding || editing) && (
          <div className="mb-6 p-4 rounded-2xl space-y-4" style={{ background: 'var(--admin-bg-hover)' }}>
            {isSeries && (
              <div className="max-w-md">
                <label className="text-xs block mb-1" style={sm}>URL 标识 <span style={{ color: '#f87171' }}>*</span></label>
                <input
                  type="text"
                  placeholder="如 one-bar（小写字母/数字/连字符）"
                  value={form.slug}
                  onChange={e => setForm({ ...form, slug: e.target.value })}
                  className={inp}
                  style={formErrors.slug ? errStyle : inpStyle}
                />
                {formErrors.slug && <p className="mt-1 text-xs" style={{ color: '#b91c1c' }}>{formErrors.slug}</p>}
              </div>
            )}

            {(activeTab === 'material' || activeTab === 'install') && (
              <div className="flex flex-wrap gap-3">
                <input type="text" placeholder="编码" value={form.code} onChange={e => setForm({ ...form, code: e.target.value })} className={inp} style={inpStyle} />
                <input type="text" placeholder="名称" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className={inp} style={inpStyle} />
              </div>
            )}

            {isCodeDict && (
              <div className="max-w-md">
                <label className="text-xs block mb-1" style={sm}>编码 <span style={{ color: '#f87171' }}>*</span></label>
                <input
                  type="text"
                  placeholder={activeTab === 'style' ? '如 modern-minimal' : '如 handle'}
                  value={form.code}
                  onChange={e => setForm({ ...form, code: e.target.value })}
                  className={inp}
                  style={formErrors.code ? errStyle : inpStyle}
                />
                {formErrors.code && <p className="mt-1 text-xs" style={{ color: '#b91c1c' }}>{formErrors.code}</p>}
              </div>
            )}

            {showPanel && (
              <TranslationsPanel
                fields={panel.fields}
                primaryField={panel.primaryField}
                value={form.translations}
                onChange={(next) => setForm(prev => ({ ...prev, translations: next }))}
                sourceTranslations={editing?.translations}
                errors={formErrors}
                requiredLangs={['zh']}
              />
            )}

            <div className="flex flex-wrap gap-3">
              <button onClick={editing ? handleUpdate : handleCreate} className="px-4 py-2 text-sm font-medium rounded-2xl text-white cursor-pointer" style={{ background: '#18181b' }}>{editing ? '保存' : '创建'}</button>
              <button onClick={resetForm} className="px-4 py-2 text-sm rounded-2xl cursor-pointer" style={sm}>取消</button>
            </div>
          </div>
        )}

        {/* Table */}
        {loading ? <p className="text-sm py-8 text-center" style={sm}>加载中...</p> : items.length === 0 ? <p className="text-sm py-8 text-center" style={sm}>暂无数据</p> :
          <table className="w-full"><thead><tr style={{ borderBottom: '1px solid var(--admin-border)' }}><th className="text-start py-2.5 px-3 text-xs font-semibold uppercase" style={sm}>{isSeries ? 'URL 标识' : '编码'}</th><th className="text-start py-2.5 px-3 text-xs font-semibold uppercase" style={sm}>名称</th>{showDescription && <th className="text-start py-2.5 px-3 text-xs font-semibold uppercase" style={sm}>描述</th>}<th className="text-end py-2.5 px-3 text-xs font-semibold uppercase" style={sm}>操作</th></tr></thead>
            <tbody>{items.map(item => (
              <tr key={item.id} className="transition-colors" style={{ borderBottom: '1px solid var(--admin-border)' }}>
                <td className="py-2.5 px-3 text-sm font-mono" style={s}>{isSeries ? item.slug : item.code}</td>
                <td className="py-2.5 px-3 text-sm" style={s}>{item.name}</td>
                {showDescription && <td className="py-2.5 px-3 text-sm" style={ss}>{item.description || '-'}</td>}
                <td className="py-2.5 px-3 text-end"><div className="flex justify-end gap-1"><button onClick={() => startEdit(item)} className="px-2.5 py-1 text-xs rounded-2xl cursor-pointer hover:bg-[var(--admin-bg-hover)] hover:text-[var(--admin-text)] text-[var(--admin-text-muted)]">编辑</button><button onClick={() => handleDelete(item.id)} className="px-2.5 py-1 text-xs rounded-2xl cursor-pointer hover:bg-[rgba(239,68,68,0.08)] hover:text-[#ef4444] text-[var(--admin-text-muted)]">删除</button></div></td>
              </tr>
            ))}</tbody>
          </table>}
      </div>
    </div>
  );
}
