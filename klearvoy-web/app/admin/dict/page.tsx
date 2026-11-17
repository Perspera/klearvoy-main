'use client';

import { useState } from 'react';
import { apiClient } from '@/lib/api';
import { useAdminFetch } from '@/lib/useAdminFetch';
import { invalidateCatalogCache } from '@/lib/catalog';
import { useFlashMessage } from '@/lib/useFlashMessage';
import { useAdminNarrow } from '@/lib/useAdminNarrow';
import TranslationsPanel from '@/components/admin/TranslationsPanel';
import AdminDialog from '@/components/admin/AdminDialog';
import { AdminPageHead } from '@/components/admin/AdminPageHead';
import {
  AdminBanner,
  AdminEmpty,
  AdminViewSeg,
  adminRowOpenProps,
  type AdminListView,
} from '@/components/admin/AdminListChrome';
import { ListLoading } from '@/components/admin/ListState';
import { Database, Trash } from '@/components/icons';
import { translationEntry, type Translations } from '@/lib/translations';
import {
  readForm,
  validateFieldLengths,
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
 * 六个 Tab 的读都走 **`/admin/list`**（含 draft 译文，且带回 `version`）。公开读会
 * `stripUnreviewedTranslations`，并且把乐观锁 `version` 置空（键不出现在 JSON）。
 * 字典页若仍打公开读，编辑模型里没有草稿，更新也拿不到版本号，后端一律 409。
 *
 * 系列：`getSeriesAdmin()`。类目 / 风格 / 表面处理：各自的 `*Admin()`。
 * 材质 / 安装方式：`getMaterialsAdmin()` / `getInstallationMethodsAdmin()`
 * （`GET /api/materials/admin/list`、`GET /api/installation-methods/admin/list`）。
 * 公开 `getMaterials()` / `getInstallationMethods()` 仍给产品表单筛选项用，那边不回传 version。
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
  { key: 'name', label: '名称', control: 'input', maxLength: 100 },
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
  const narrow = useAdminNarrow();
  const [view, setView] = useState<AdminListView>('table');
  const { message: successMsg, show: showMsg } = useFlashMessage();
  const [activeTab, setActiveTab] = useState<TabKey>('series');
  const [editing, setEditing] = useState<DictRow | null>(null);
  const [adding, setAdding] = useState(false);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState<DictFormState>(emptyForm);
  const [pendingDelete, setPendingDelete] = useState<DictRow | null>(null);
  const [deleteError, setDeleteError] = useState('');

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
        // 管理端列表才带 version。公开读已抹掉，用来更新会 409。
        const r = activeTab === 'material'
          ? await apiClient.getMaterialsAdmin()
          : await apiClient.getInstallationMethodsAdmin();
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

  const [formSnap, setFormSnap] = useState('');
  const resetForm = () => {
    const next = emptyForm();
    setFormSnap(JSON.stringify(next));
    setForm(next);
    setFormErrors({});
    setAdding(false);
    setEditing(null);
  };
  const requestCloseDict = () => {
    if ((adding || editing) && JSON.stringify(form) !== formSnap) {
      if (!window.confirm('放弃未保存的更改？关闭后面板中的修改会丢失。')) return;
    }
    resetForm();
  };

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
    const errs = {
      ...validatePrimary(form.translations, NAME_PRIMARY_FIELD, { zh: '请输入中文名称', en: '请输入英文名称' }),
      ...validateFieldLengths(form.translations, NAME_FIELDS),
    };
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
  const runMutation = async (
    kind: MutationKind,
    run: () => Promise<unknown>,
    onError?: (message: string) => void,
  ): Promise<boolean> => {
    try {
      await run();
      fetch();
      // 系列字典参与首页/页脚的产品分组：写成功后公开缓存必须立刻失效，
      // 否则同一标签页要等 TTL 过期（或整页刷新）才看得到改动。
      invalidateCatalogCache();
      showMsg(MUTATION_LABEL[kind].ok);
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : MUTATION_LABEL[kind].fail;
      // KV-11：删除失败要留在确认框里（页面横幅在遮罩后面看不见）。
      if (onError) onError(message); else setError(message);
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

  const openDelete = (item: DictRow) => {
    setDeleteError('');
    setPendingDelete(item);
  };
  const closeDelete = () => {
    setPendingDelete(null);
    setDeleteError('');
  };
  const handleDelete = async () => {
    if (!pendingDelete) return;
    if (await runMutation('remove', () => writeApi().remove(pendingDelete.id), setDeleteError)) closeDelete();
  };

  const startEdit = (item: DictRow) => {
    const next = {
      slug: item.slug,
      code: item.code,
      name: item.name,
      description: item.description,
      // 名称/描述走数据口径（只有真实存在的语言行才进模型）。
      translations: translationsForTab(activeTab, item.translations),
    };
    setFormSnap(JSON.stringify(next));
    setEditing(item);
    setFormErrors({});
    setForm(next);
    setAdding(false);
  };
  const startAdd = () => { resetForm(); setAdding(true); };

  const showTable = !narrow && view === 'table';
  const sm = { color: 'var(--muted)' };
  const errStyle = { borderColor: 'var(--danger)' };
  const isSeries = activeTab === 'series';
  const isCodeDict = activeTab === 'category' || activeTab === 'style' || activeTab === 'finish';
  const showPanel = SHOW_PANEL_TABS.includes(activeTab);
  const panel = panelSpec(activeTab);
  const showDescription = isSeries || activeTab === 'style';

  const renderActions = (item: DictRow) => (
    <div className="admin-row-actions">
      <button type="button" onClick={() => startEdit(item)} className="admin-row-btn cursor-pointer">编辑</button>
      <span className="admin-row-more">
        <button type="button" className="admin-icon-btn cursor-pointer" aria-label="更多">⋯</button>
        <button type="button" onClick={() => openDelete(item)} className="admin-icon-btn is-danger cursor-pointer" aria-label="删除"><Trash size={16} /></button>
      </span>
    </div>
  );

  return (
    <div>
      {successMsg && <AdminBanner tone="ok">{successMsg}</AdminBanner>}
      {error && <AdminBanner tone="err" onClose={() => setError('')}>{error}</AdminBanner>}

      <AdminPageHead
        eyebrow="系统"
        title="字典"
        count={items.length}
        meta="单击一行开始编辑"
      />

      <div className="admin-paper">
        <div className="admin-toolbar" role="toolbar" aria-label="字典工具条">
          <div className="admin-seg flex-wrap" role="group" aria-label="字典分类">
            {tabs.map(t => (
              <button key={t.key} type="button" className="cursor-pointer" aria-pressed={activeTab === t.key} onClick={() => { setActiveTab(t.key); resetForm(); }}>{t.label}</button>
            ))}
          </div>
          <span className="flex-1" />
          {!adding && !editing && (
            <button type="button" onClick={startAdd} className="admin-btn-primary cursor-pointer text-sm">+ 新增</button>
          )}
          <AdminViewSeg view={view} narrow={narrow} onChange={setView} />
        </div>

        <AdminDialog
          open={adding || editing !== null}
          placement="end"
          title={editing ? '编辑字典' : '新增字典'}
          onClose={requestCloseDict}
          footer={
            <>
              <button type="button" onClick={requestCloseDict} className="admin-btn-ghost cursor-pointer text-sm">取消</button>
              <button type="button" onClick={editing ? handleUpdate : handleCreate} className="admin-btn-primary cursor-pointer text-sm">{editing ? '保存' : '创建'}</button>
            </>
          }
        >
          <div className="space-y-4 py-3">
            {isSeries && (
              <div className="max-w-md">
                <label htmlFor="dict-slug" className="mb-1 block text-xs" style={sm}>URL 标识 <span style={{ color: 'var(--danger)' }}>*</span></label>
                <input
                  id="dict-slug"
                  type="text"
                  placeholder="如 one-bar（小写字母/数字/连字符）"
                  maxLength={100}
                  value={form.slug}
                  onChange={e => setForm({ ...form, slug: e.target.value })}
                  className="admin-input text-sm"
                  style={formErrors.slug ? errStyle : undefined}
                />
                {formErrors.slug && <p role="alert" className="mt-1 text-xs" style={{ color: 'var(--danger)' }}>{formErrors.slug}</p>}
              </div>
            )}

            {(activeTab === 'material' || activeTab === 'install') && (
              // 编码 varchar(20)、名称 varchar(100)。类目编码才是 50，这里不能套那个上限。
              <div className="flex flex-wrap gap-3">
                <div className="max-w-xs">
                  <label htmlFor="dict-code" className="mb-1 block text-xs" style={sm}>编码</label>
                  <input id="dict-code" type="text" placeholder="编码" maxLength={20} value={form.code} onChange={e => setForm({ ...form, code: e.target.value })} className="admin-input text-sm" />
                </div>
                <div className="max-w-xs">
                  <label htmlFor="dict-name" className="mb-1 block text-xs" style={sm}>名称 <span style={{ color: 'var(--danger)' }}>*</span></label>
                  <input id="dict-name" type="text" placeholder="名称" maxLength={100} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className="admin-input text-sm" />
                </div>
              </div>
            )}

            {isCodeDict && (
              <div className="max-w-md">
                <label htmlFor="dict-code" className="mb-1 block text-xs" style={sm}>编码 <span style={{ color: 'var(--danger)' }}>*</span></label>
                <input
                  id="dict-code"
                  type="text"
                  placeholder={activeTab === 'style' ? '如 modern-minimal' : '如 handle'}
                  maxLength={50}
                  value={form.code}
                  onChange={e => setForm({ ...form, code: e.target.value })}
                  className="admin-input text-sm"
                  style={formErrors.code ? errStyle : undefined}
                />
                {formErrors.code && <p role="alert" className="mt-1 text-xs" style={{ color: 'var(--danger)' }}>{formErrors.code}</p>}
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

          </div>
        </AdminDialog>

        {loading ? <ListLoading rows={5} /> : items.length === 0 ? (
          <AdminEmpty icon={<Database size={20} />} title="暂无数据" />
        ) : showTable ? (
          <div className="admin-list-table is-openable">
            <table>
              <thead>
                <tr>
                  <th>{isSeries ? 'URL 标识' : '编码'}</th>
                  <th>名称</th>
                  {showDescription && <th>描述</th>}
                  <th className="text-end">操作</th>
                </tr>
              </thead>
              <tbody>
                {items.map(item => (
                  <tr key={item.id} {...adminRowOpenProps(() => startEdit(item))}>
                    <td><span className="font-display tabular-nums">{isSeries ? item.slug : item.code}</span></td>
                    <td><span className="font-semibold">{item.name}</span></td>
                    {showDescription && <td style={sm}>{item.description || '-'}</td>}
                    <td>{renderActions(item)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="admin-cards">
            {items.map(item => (
              <article key={item.id} className="admin-list-card is-openable" {...adminRowOpenProps(() => startEdit(item))}>
                <div className="min-w-0">
                  <span className="block truncate font-semibold">{item.name}</span>
                  <span className="mt-1 block truncate text-body-sm" style={sm}>{isSeries ? item.slug : item.code}</span>
                  {showDescription ? <span className="mt-1 block text-body-sm" style={sm}>{item.description || '-'}</span> : null}
                </div>
                {renderActions(item)}
              </article>
            ))}
          </div>
        )}
      </div>

      <AdminDialog
        open={pendingDelete !== null}
        title="删除字典项"
        onClose={closeDelete}
        error={deleteError}
        footer={
          <>
            <button type="button" onClick={closeDelete} className="admin-btn-ghost cursor-pointer text-sm">取消</button>
            <button type="button" onClick={handleDelete} className="admin-btn-danger cursor-pointer text-sm">确认删除</button>
          </>
        }>
        <p className="text-sm" style={{ color: 'var(--muted)' }}>
          确定删除 <span className="font-medium" style={{ color: 'var(--ink)' }}>{pendingDelete?.name || pendingDelete?.slug || pendingDelete?.code}</span>？若该项仍被产品引用，后端会拒绝删除并说明引用数量。
        </p>
      </AdminDialog>
    </div>
  );
}
