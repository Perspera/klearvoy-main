'use client';

import { useState } from 'react';
import { apiClient } from '@/lib/api';
import { useAdminFetch } from '@/lib/useAdminFetch';
import { invalidateCatalogCache } from '@/lib/catalog';
import { useFlashMessage } from '@/lib/useFlashMessage';
import TranslationsPanel from '@/components/admin/TranslationsPanel';
import { AdminNarrow, AdminRecordCard, AdminWide, adminCardActionClass } from '@/components/admin/AdminRecordList';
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
 *
 * 系列 Tab 同样走 `getSeriesAdmin()`（`GET /api/series/admin/list`）。公开 `getSeries()`
 * 会剥掉 `reviewStatus=draft` 的语言行，编辑模型里就没有草稿译文，保存时只会提交已校对语言。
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

/** 一次写入的三种动作（成功/失败文案按它取，不按 Tab 取——文案与字典无关）。 */
type MutationKind = 'create' | 'update' | 'remove';

const MUTATION_LABEL: Record<MutationKind, { ok: string; fail: string }> = {
  create: { ok: '创建成功', fail: '创建失败' },
  update: { ok: '更新成功', fail: '更新失败' },
  remove: { ok: '删除成功', fail: '删除失败' },
};

/**
 * 四种请求体形状（由 `buildPayload` 按 Tab 产出）：
 * - 系列：`{ slug, translations }`
 * - 材质 / 安装方式：扁平 `{ code?, name }`
 * - 风格系列：`{ code, translations }`（6 字段译文）
 * - 类目 / 表面处理：`{ code, translations }`（只有名称）
 */
type DictPayload =
  | ReturnType<typeof toSeriesPayload>
  | Record<string, string>
  | { code: string; translations: Record<string, { name: string }> }
  | ReturnType<typeof toStylePayload>;

/**
 * 六个 Tab 的写接口。
 *
 * 收敛之前，create / update / remove 各有一条 6 路 `if/else` 链（共 18 个分支），
 * 加一个字典要改三处——漏掉任何一处都表现为"这个 Tab 保存没反应"，而且只有点下去
 * 才会发现。现在每个 Tab 的 create/update/remove 挤在同一行：漏一个就是编译错误
 * （`satisfies` 要求六个 Tab 都在），写错方法名也是编译错误。
 *
 * `bind(apiClient)` 不能省：这些方法内部用 `this.request`，解构出来直接调会丢 `this`。
 */
const DICT_WRITERS = {
  series: { create: apiClient.createSeries.bind(apiClient), update: apiClient.updateSeries.bind(apiClient), remove: apiClient.deleteSeries.bind(apiClient) },
  material: { create: apiClient.createMaterial.bind(apiClient), update: apiClient.updateMaterial.bind(apiClient), remove: apiClient.deleteMaterial.bind(apiClient) },
  install: { create: apiClient.createInstallMethod.bind(apiClient), update: apiClient.updateInstallMethod.bind(apiClient), remove: apiClient.deleteInstallMethod.bind(apiClient) },
  category: { create: apiClient.createProductCategory.bind(apiClient), update: apiClient.updateProductCategory.bind(apiClient), remove: apiClient.deleteProductCategory.bind(apiClient) },
  style: { create: apiClient.createProductStyle.bind(apiClient), update: apiClient.updateProductStyle.bind(apiClient), remove: apiClient.deleteProductStyle.bind(apiClient) },
  finish: { create: apiClient.createSurfaceFinish.bind(apiClient), update: apiClient.updateSurfaceFinish.bind(apiClient), remove: apiClient.deleteSurfaceFinish.bind(apiClient) },
} satisfies Record<TabKey, unknown>;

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
  const { message: successMsg, show: showMsg } = useFlashMessage();
  const [activeTab, setActiveTab] = useState<TabKey>('series');
  const [editing, setEditing] = useState<DictRow | null>(null);
  const [adding, setAdding] = useState(false);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState<DictFormState>(emptyForm);

  // 取数走 lib/useAdminFetch（OP-12）：切 tab 即重新取数，effect 里不再直接 setState。
  const { data, loading, error, setError, reload: fetch } = useAdminFetch(
    async () => {
      if (activeTab === 'series') {
        // 含 draft 译文。公开 getSeries() 会剥掉未校对语言，运营改不了草稿。
        const r = await apiClient.getSeriesAdmin();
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

  const resetForm = () => { setForm(emptyForm()); setFormErrors({}); setAdding(false); setEditing(null); };

  /**
   * 校验并构造请求体（**不含** `version`；更新时由 `handleUpdate` 补）。
   *
   * 返回 `null` 表示校验没过——错误已写进 `formErrors`，调用方直接返回即可。
   * 新建与更新共用这一份：原先两条路径各写了一遍同样的校验与载荷拼装（约 80 行 × 2），
   * 于是"给某个字典加一个必填字段"只要漏改一边，就会出现"能建不能改"或反之。
   */
  const buildPayload = (): DictPayload | null => {
    if (activeTab === 'series') {
      const series = { slug: form.slug, translations: form.translations };
      const errs = validateSeries(series);
      if (Object.keys(errs).length > 0) { setFormErrors(errs); return null; }
      return toSeriesPayload(series);
    }
    if (activeTab === 'material' || activeTab === 'install') {
      if (!form.name.trim()) { setError('请输入名称'); return null; }
      // 编码留空就**不传**：后端更新是 `if (code != null) setCode(code)`，传空串会把编码清掉。
      const body: Record<string, string> = { name: form.name };
      if (form.code) body.code = form.code;
      return body;
    }
    if (activeTab === 'style') {
      const style = { code: form.code, translations: form.translations };
      const errs = validateStyle(style);
      if (Object.keys(errs).length > 0) { setFormErrors(errs); return null; }
      const payload = toStylePayload(style);
      return { code: payload.code, translations: payload.translations };
    }
    // 类目 / 表面处理：code + 单字段（名称）
    const errs = validatePrimary(form.translations, NAME_PRIMARY_FIELD, { zh: '请输入中文名称', en: '请输入英文名称' });
    if (form.code.trim() === '') errs.code = '请输入编码';
    if (Object.keys(errs).length > 0) { setFormErrors(errs); return null; }
    return { code: form.code.trim(), translations: toNameTranslations(form.translations) };
  };

  /**
   * 当前 Tab 的写接口三件套。
   *
   * ⚠️ 这里的类型断言是**唯一**一处：`activeTab` 是联合键，TS 无法把"键"与"该键对应的
   * 载荷类型"关联起来。载荷本身的形状由 `buildPayload` 按同一个 `activeTab` 产出，两者
   * 天然对齐；能兜住"漏配方法"的是 `DICT_WRITERS` 那张表（`satisfies` 要求六个 Tab 齐全，
   * 方法名也逐个查过 `apiClient`），这里只是把调用点收窄。
   */
  const writeApi = () => DICT_WRITERS[activeTab] as unknown as {
    create: (payload: DictPayload) => Promise<unknown>;
    update: (id: number, payload: Record<string, unknown>) => Promise<unknown>;
    remove: (id: number) => Promise<unknown>;
  };

  /**
   * 唯一的写入出口：调用、成功收尾（重新取数 + 提示）、失败收尾都在这里。
   *
   * 收敛之前，三个操作各有自己的 try/catch，`remove` 那条还把后端的原因吞掉、只写
   * 「删除失败」——而字典项被产品引用时后端回的是 409 +「该材质被 3 个产品引用」，
   * 那正是运营唯一能自救的信息。
   *
   * 返回是否成功：**重置表单**留给调用方决定。删除后不该重置——运营可能正编辑着另一行，
   * 关掉面板等于静默丢掉他没保存的改动。
   */
  const runMutation = async (kind: MutationKind, run: () => Promise<unknown>): Promise<boolean> => {
    try {
      await run();
      fetch();
      // 系列字典参与首页/页脚的产品分组：写成功后公开缓存必须立刻失效，
      // 否则同一标签页要等 TTL 过期（或整页刷新）才看得到改动。
      invalidateCatalogCache();
      showMsg(MUTATION_LABEL[kind].ok);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : MUTATION_LABEL[kind].fail);
      return false;
    }
  };

  const handleCreate = async () => {
    setError('');
    const payload = buildPayload();
    if (!payload) return;
    if (await runMutation('create', () => writeApi().create(payload))) resetForm();
  };

  const handleUpdate = async () => {
    if (!editing) return;
    // 乐观锁（OP-49）：更新必须回传读取时的版本号，否则"两人同时编辑"的后者会静默覆盖前者
    if (editing.version === undefined) { setError('未取得该条目的版本号，请刷新页面后重试'); return; }
    // 先落到局部常量：`editing` 是 state，窄化结果进不了下面那个闭包。
    const { id, version } = editing;
    setError('');
    const payload = buildPayload();
    if (!payload) return;
    if (await runMutation('update', () => writeApi().update(id, { ...payload, version }))) resetForm();
  };

  const handleDelete = async (id: number) => {
    if (!confirm('确定删除？')) return;
    await runMutation('remove', () => writeApi().remove(id));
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
      <div><h1 className="text-h3 font-bold" style={s}>字典管理</h1><p className="text-body-sm mt-1" style={ss}>管理系统中的字典数据</p></div>
      {successMsg && <div className="p-3 rounded-2xl text-sm" style={{ background: 'var(--admin-green-bg)', color: 'var(--admin-green)' }}>{successMsg}</div>}
      {error && <div className="p-3 rounded-2xl text-sm flex items-center gap-2" style={{ background: 'rgba(239,68,68,0.08)', color: 'var(--danger)' }}>{error} <button onClick={() => setError('')} className="ms-auto text-xs underline cursor-pointer">关闭</button></div>}

      <div className="admin-card p-6">
        <div className="flex flex-wrap gap-2 mb-6">{tabs.map(t => <button key={t.key} onClick={() => { setActiveTab(t.key); resetForm(); }} className="px-4 py-2 text-sm font-medium rounded-2xl transition-colors cursor-pointer" style={activeTab === t.key ? { background: 'var(--ink)', color: '#fff' } : { background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>{t.label}</button>)}</div>

        {/* Add button */}
        {!adding && !editing && <button onClick={startAdd} className="px-4 py-2 text-sm font-medium rounded-2xl text-white mb-4 active:scale-[0.98] cursor-pointer" style={{ background: 'var(--ink)' }}>+ 新增</button>}

        {/* Form */}
        {(adding || editing) && (
          <div className="mb-6 p-4 rounded-2xl space-y-4" style={{ background: 'var(--admin-bg-hover)' }}>
            {isSeries && (
              <div className="max-w-md">
                <label className="text-xs block mb-1" style={sm}>URL 标识 <span style={{ color: 'var(--danger)' }}>*</span></label>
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
                <label className="text-xs block mb-1" style={sm}>编码 <span style={{ color: 'var(--danger)' }}>*</span></label>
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
              <button onClick={editing ? handleUpdate : handleCreate} className="px-4 py-2 text-sm font-medium rounded-2xl text-white cursor-pointer" style={{ background: 'var(--ink)' }}>{editing ? '保存' : '创建'}</button>
              <button onClick={resetForm} className="px-4 py-2 text-sm rounded-2xl cursor-pointer" style={sm}>取消</button>
            </div>
          </div>
        )}

        {/* Table */}
        {loading ? <p className="text-sm py-8 text-center" style={sm}>加载中...</p> : items.length === 0 ? <p className="text-sm py-8 text-center" style={sm}>暂无数据</p> :
          <>
          <AdminWide>
          <div className="overflow-x-auto"><table className="w-full"><thead><tr style={{ borderBottom: '1px solid var(--admin-border)' }}><th className="text-start py-2.5 px-3 text-xs font-semibold uppercase" style={ss}>{isSeries ? 'URL 标识' : '编码'}</th><th className="text-start py-2.5 px-3 text-xs font-semibold uppercase" style={ss}>名称</th>{showDescription && <th className="text-start py-2.5 px-3 text-xs font-semibold uppercase" style={ss}>描述</th>}<th className="text-end py-2.5 px-3 text-xs font-semibold uppercase" style={ss}>操作</th></tr></thead>
            <tbody>{items.map(item => (
              <tr key={item.id} className="transition-colors" style={{ borderBottom: '1px solid var(--admin-border)' }}>
                <td className="py-2.5 px-3 text-sm font-mono" style={s}>{isSeries ? item.slug : item.code}</td>
                <td className="py-2.5 px-3 text-sm" style={s}>{item.name}</td>
                {showDescription && <td className="py-2.5 px-3 text-sm" style={ss}>{item.description || '-'}</td>}
                <td className="py-2.5 px-3 text-end"><div className="flex justify-end gap-1"><button onClick={() => startEdit(item)} className="px-2.5 py-1 text-xs rounded-2xl cursor-pointer hover:bg-[var(--admin-bg-hover)] hover:text-[var(--admin-text)] text-[var(--admin-text-muted)]">编辑</button><button onClick={() => handleDelete(item.id)} className="px-2.5 py-1 text-xs rounded-2xl cursor-pointer hover:bg-[rgba(239,68,68,0.08)] hover:text-[var(--danger)] text-[var(--admin-text-muted)]">删除</button></div></td>
              </tr>
            ))}</tbody>
          </table></div>
          </AdminWide>
          <AdminNarrow>
            {items.map(item => (
              <AdminRecordCard
                key={item.id}
                title={item.name}
                subtitle={isSeries ? item.slug : item.code}
                fields={showDescription ? [{ label: '描述', value: item.description || '-', wrap: true }] : undefined}
                actions={<>
                  <button type="button" onClick={() => startEdit(item)} className={adminCardActionClass} style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text)' }}>编辑</button>
                  <button type="button" onClick={() => handleDelete(item.id)} className={adminCardActionClass} style={{ background: 'rgba(239,68,68,0.1)', color: 'var(--danger)' }}>删除</button>
                </>}
              />
            ))}
          </AdminNarrow>
          </>}
      </div>
    </div>
  );
}
