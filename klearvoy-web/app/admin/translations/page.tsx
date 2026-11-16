'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  apiClient,
  type TranslationConfigUpdate,
  type TranslationEntityType,
  type TranslationGenerationResult,
} from '@/lib/api';
import { useAdminFetch } from '@/lib/useAdminFetch';
import { translationEntry, type TranslatableField, type Translations } from '@/lib/translations';
import { LANG_LABELS, SUPPORTED_LANGS } from '@/lib/lang';
import { adminDangerText, adminInputStyle, adminText, adminTextMuted } from '@/lib/admin-theme';
import { AdminPageHead } from '@/components/admin/AdminPageHead';
import ConfirmDialog from '@/components/admin/ConfirmDialog';
import { Globe } from '@/components/icons';
import { QUERY_GUARD_MAX_SIZE } from '@/lib/public-list-pages';

/**
 * 独立翻译管理页 `/admin/translations`（B11 第 7 批）。
 *
 * ## 这一页闭合了什么
 *
 * 四实体（产品/系列/新闻/案例）都已有「一行一语言」的翻译表 + 机翻草稿 + 校对状态。
 * 但此前**没有一个统一入口**：机翻生成要记端点、校对要调 API、读草稿对 series 甚至读不到
 * （G1 已补 `GET /api/series/admin/list`）。这一页把「生成草稿 → 逐语言校对 → 前台可见」
 * 这条闭环摆到台面上：
 *
 * 1. **顶部 provider 状态条 + 配置面板**：`enabled=false` 时明确提示并**禁用生成按钮**
 *    （不让用户点了才吃到 503）。2026-10-29 起这里还能**直接配置机翻**（启用开关 / API key /
 *    模型 / base URL / 连通性自检）——配置写入服务器上的 `translation.env` 并**立即生效**，
 *    不需要 SSH，也不需要重启后端。
 * 2. **四实体 Tab**：列出实体，每条显示 10 语言的**覆盖 + 状态**（已校对 / 草稿 / 未填写）。
 * 3. **操作**：生成机翻（`force=true` 需二次确认）、逐语言校对通过/撤销、跳转编辑页。
 *    ⚠️ `force` 只影响「是否弹确认」——两种取值都会覆盖已有草稿，已校对的语言自动跳过。
 * 4. **生成结果完整展示**：`generated` / `skippedReviewed` / `failed` / `usage` 全列出——
 *    尤其 `skippedReviewed`，它说明"已有已校对译文、未被覆盖"，只报"成功"会让运营误以为全翻了。
 * 5. **错误文案可读**：503（未配置）/ 409（并发）/ 400（lang 不在白名单）各有明确文案，
 *    不是一律"操作失败"（loud 优于 silent 是本项目主线）。
 *
 * ## 口径
 *
 * - 取数一律走 `lib/useAdminFetch`（effect 里不直接 setState，`lib/noEffectSetState.test.ts` 守）。
 * - 语言码唯一来源 `lib/lang.ts#SUPPORTED_LANGS`，不手写数组。
 * - 语言状态走 `translationEntry`（**数据口径**：草稿也要能看见/校对，不能用展示口径
 *   `pickTranslated`——那会把 draft 当不存在，管理端就读不到待校对的内容）。
 * - 交互一律 CSS 类、方向一律逻辑属性（`lib/design.test.ts` / `lib/rtl.test.ts`）。
 */

/** 四实体 Tab：`key` 与后端 `TranslationEntityType` 的 code 对齐；`editHref` 指向该实体的编辑入口。 */
const TABS: { key: TranslationEntityType; label: string; editHref: (id: number) => string }[] = [
  { key: 'product', label: '产品', editHref: (id) => `/admin/products/${id}/edit` },
  // 系列的编辑入口在字典管理页（新增/编辑系列都在那里）。
  { key: 'series', label: '系列', editHref: () => '/admin/dict' },
  { key: 'news', label: '新闻', editHref: () => '/admin/news' },
  { key: 'case', label: '案例', editHref: () => '/admin/cases' },
];

/** 列表行（四实体归一成同一形状，便于一套 UI 渲染）。 */
interface TranslationRow {
  id: number;
  /** 展示名：优先 zh 名称/标题，缺则回退 slug / `实体 #id`。 */
  label: string;
  translations: Translations;
}

/** 某语言的校对状态：`reviewed` / `draft` / `empty`（没有该语言行）。 */
type LangStatus = 'reviewed' | 'draft' | 'empty';

/**
 * 取某语言的**数据口径**状态：用 `translationEntry`（原样取该语言行，不回退、不判 draft）。
 * 返回 `empty` 表示该语言尚无译文行。
 */
export function langStatus(translations: Translations, lang: string): LangStatus {
  const entry = translationEntry(translations, lang);
  if (!entry) return 'empty';
  return (entry.reviewStatus ?? '').toLowerCase() === 'reviewed' ? 'reviewed' : 'draft';
}

/** 展示名：优先 zh 的名称/标题，空则回退。 */
export function zhLabel(translations: Translations, field: TranslatableField, fallback: string): string {
  const value = translationEntry(translations, 'zh')?.[field];
  return typeof value === 'string' && value.trim() !== '' ? value : fallback;
}

/**
 * 把后端错误翻成**可读文案**（错误路径 loud 优于 silent）。
 *
 * `apiClient.handleResponse` 已经把后端 503/409/400 的 `description` 透出成 `Error.message`，
 * 这里只对"带错误码字面量"的两种情况补一句人话，其余原样显示（别吞掉后端文案）。
 */
export function describeError(err: unknown): string {
  const raw = err instanceof Error ? err.message : '操作失败';
  if (raw.includes('TRANSLATION_NOT_CONFIGURED')) {
    return '机翻未配置（TRANSLATION_NOT_CONFIGURED）：请在服务端启用 translation.enabled 后再试';
  }
  if (raw.includes('TRANSLATION_IN_PROGRESS') || raw.includes('正在进行中')) {
    return '该内容已有翻译任务在进行中（409）：请稍候再试';
  }
  if (raw.includes('不支持的语言代码')) {
    return raw; // 400：语言码不在白名单
  }
  return raw;
}

/**
 * 翻译列表单页大小。必须 ≤ 后端 `QueryGuard.MAX_SIZE`（500）：再大也会被静默夹回，
 * 本页条数对不齐 `totalElements`，多出来的行不会出现，接口也不报错。
 */
const TRANSLATION_LIST_PAGE_SIZE = Math.min(200, QUERY_GUARD_MAX_SIZE);

/** 响应没带 `totalElements` 时的翻页上限。有总数时以总数为准，不受这个上限限制。 */
const MAX_PAGES_WITHOUT_TOTAL = 40;

type CountedPage<T> = {
  content?: T[] | null;
  totalElements?: number;
};

/**
 * 按 `totalElements` 把分页列表取完。
 *
 * 只取第 0 页会在总数超过页大小时静默丢掉后面的行（产品大约 209 条，页大小 200）。
 * 「满页就再要下一页、直到短页」也不行：总数刚好等于页大小时会多打一次空请求。
 * 没有 `totalElements` 的旧响应仍按短页收束；空页立即停，避免空转。
 */
async function loadAllPages<T>(
  fetchPage: (page: number, size: number) => Promise<{
    success: boolean;
    message?: string | null;
    data?: CountedPage<T> | null;
  }>,
): Promise<T[]> {
  const size = TRANSLATION_LIST_PAGE_SIZE;
  const items: T[] = [];
  let total = Number.POSITIVE_INFINITY;
  for (let page = 0; items.length < total; page += 1) {
    const r = await fetchPage(page, size);
    if (!r.success || !r.data) throw new Error(r.message || '获取列表失败');
    const content = r.data.content ?? [];
    const reportedTotal = r.data.totalElements;
    if (typeof reportedTotal === 'number') total = reportedTotal;
    items.push(...content);
    if (content.length === 0) break;
    // 没给总数时，短页即全部。连续满页又没有总数时设一个上限，避免一直请求下去。
    if (typeof reportedTotal !== 'number' && (content.length < size || page >= MAX_PAGES_WITHOUT_TOTAL - 1)) break;
  }
  return items;
}

/** 按 Tab 拉取该实体的列表（含 draft 的管理端数据源）。 */
async function loadRows(type: TranslationEntityType): Promise<TranslationRow[]> {
  if (type === 'product') {
    const items = await loadAllPages((page, size) => apiClient.getAdminProducts(page, size));
    return items.map((p) => ({
      id: p.id,
      label: zhLabel(p.translations, 'name', `产品 #${p.id}`),
      translations: p.translations,
    }));
  }
  if (type === 'series') {
    const r = await apiClient.getSeriesAdmin();
    if (!r.success || !r.data) throw new Error(r.message || '获取列表失败');
    return r.data.map((s) => ({
      id: s.id,
      label: zhLabel(s.translations, 'name', s.slug || `系列 #${s.id}`),
      translations: s.translations,
    }));
  }
  if (type === 'news') {
    const items = await loadAllPages((page, size) => apiClient.getNews(page, size));
    return items.map((n) => ({
      id: n.id,
      label: zhLabel(n.translations, 'title', `新闻 #${n.id}`),
      translations: n.translations,
    }));
  }
  const items = await loadAllPages((page, size) => apiClient.getCases(page, size));
  return items.map((n) => ({
    id: n.id,
    label: zhLabel(n.translations, 'title', `案例 #${n.id}`),
    translations: n.translations,
  }));
}

const STATUS_STYLE: Record<LangStatus, { label: string; style: React.CSSProperties }> = {
  reviewed: { label: '已校对', style: { background: 'var(--admin-green-bg)', color: 'var(--admin-green)' } },
  draft: { label: '草稿', style: { background: 'var(--warning-soft)', color: 'var(--warning)' } },
  empty: { label: '未填写', style: { background: 'var(--admin-bg-hover)', color: 'var(--admin-text-muted)' } },
};

/** 配置表单的本地草稿（`apiKey` 初始恒为空串：后端不下发明文，留空即"不修改"）。 */
type ConfigDraft = {
  enabled: boolean;
  apiKey: string;
  model: string;
  baseUrl: string;
};

/**
 * 与 `TranslationSettingsService` 的 `MAX_KEY_LENGTH` / `MAX_MODEL_LENGTH` /
 * `MAX_BASE_URL_LENGTH` 一致。改数字要两边一起改。
 */
const MT_CONFIG_LIMITS = { apiKey: 512, model: 100, baseUrl: 300 } as const;

export default function AdminTranslations() {
  const [tab, setTab] = useState<TranslationEntityType>('product');
  const [busy, setBusy] = useState('');
  const [actionError, setActionError] = useState('');
  const [genResult, setGenResult] = useState<{ label: string; result: TranslationGenerationResult } | null>(null);

  // provider 概览：`enabled=false` 时禁用生成按钮（别让用户点了才吃 503）。
  const providers = useAdminFetch(
    async () => {
      const r = await apiClient.getTranslationProviders();
      if (!r.success || !r.data) throw new Error(r.message || '获取机翻配置失败');
      return r.data;
    },
    [],
    '获取机翻配置失败',
  );

  // 列表取数（切 Tab 即重新取数）。
  const list = useAdminFetch(() => loadRows(tab), [tab], '获取列表失败');
  const rows = list.data ?? [];
  const enabled = providers.data?.enabled === true;

  /**
   * 机翻配置（key 已掩码）。与 `providers` 分开取，因为两者回答不同问题：
   * `providers` 只说"能不能用"（决定生成按钮是否禁用），`config` 说"怎么配的"。
   * 但 `config.hasApiKey` 又是必要的——没有它，"未启用"这两种完全不同的原因
   * （没填 key / 填了没勾启用）在界面上长得一模一样。
   */
  const config = useAdminFetch(
    async () => {
      const r = await apiClient.getTranslationConfig();
      if (!r.success || !r.data) throw new Error(r.message || '获取机翻配置失败');
      return r.data;
    },
    [],
    '获取机翻配置失败',
  );

  const [showConfig, setShowConfig] = useState(false);
  const [configDraft, setConfigDraft] = useState<ConfigDraft | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);
  const [testingConfig, setTestingConfig] = useState(false);
  const [configMsg, setConfigMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  // KV-45：清除 key / 强制重译改用站内确认弹窗，不再用 window.confirm。
  const [confirmAction, setConfirmAction] = useState<
    { kind: 'clear' } | { kind: 'force'; row: TranslationRow } | null
  >(null);

  const cfg = config.data;
  // 与设置页同一套派生写法：草稿为空时以服务端值为基线，保存成功后清空草稿即回到新基线。
  const configEditing: ConfigDraft = configDraft ?? {
    enabled: cfg?.enabled ?? false,
    apiKey: '',
    model: cfg?.model ?? '',
    baseUrl: cfg?.baseUrl ?? '',
  };
  const patchConfig = (patch: Partial<ConfigDraft>) => setConfigDraft({ ...configEditing, ...patch });

  // 长度看即将提交的值（trim 后），与后端 strip 后再比上限一致。框里仍显示原文，不裁短。
  const trimmedApiKey = configEditing.apiKey.trim();
  const trimmedModel = configEditing.model.trim();
  const trimmedBaseUrl = configEditing.baseUrl.trim();
  const apiKeyTooLong = trimmedApiKey.length > MT_CONFIG_LIMITS.apiKey;
  const modelTooLong = trimmedModel.length > MT_CONFIG_LIMITS.model;
  const baseUrlTooLong = trimmedBaseUrl.length > MT_CONFIG_LIMITS.baseUrl;

  /** 保存配置：只提交改过的项（apiKey 留空 = 不改）。成功后立即生效，无需重启。 */
  const saveConfig = async () => {
    // maxLength 拦不住已保存的超长模型 / Base URL，也拦不住绕过属性的写入。超限留在字段上，不打接口。
    if (apiKeyTooLong || modelTooLong || baseUrlTooLong) {
      setConfigMsg(null);
      return;
    }
    setSavingConfig(true);
    setConfigMsg(null);
    try {
      const body: TranslationConfigUpdate = { enabled: configEditing.enabled };
      if (trimmedApiKey) body.apiKey = trimmedApiKey;
      if (trimmedModel) body.model = trimmedModel;
      if (trimmedBaseUrl) body.baseUrl = trimmedBaseUrl;

      const r = await apiClient.updateTranslationConfig(body);
      if (!r.success || !r.data) throw new Error(r.message || '保存失败');
      const updated = r.data;
      config.mutate(() => updated);
      setConfigDraft(null);
      // providers 决定生成按钮的禁用态，必须跟着刷新——否则刚启用完按钮还是灰的
      providers.reload();
      setConfigMsg({ type: 'ok', text: '已保存并立即生效（不需要重启后端）' });
    } catch (err) {
      setConfigMsg({ type: 'err', text: describeError(err) });
    } finally {
      setSavingConfig(false);
    }
  };

  /** 连通性自检：用的是**已保存**的配置，会消耗几十 token（约几厘钱）。 */
  const testConfig = async () => {
    setTestingConfig(true);
    setConfigMsg(null);
    try {
      const r = await apiClient.testTranslationConfig();
      if (!r.success || !r.data) throw new Error(r.message || '测试失败');
      const result = r.data;
      setConfigMsg({
        type: result.ok ? 'ok' : 'err',
        text: `${result.message}（耗时 ${result.latencyMs} ms）`,
      });
    } catch (err) {
      setConfigMsg({ type: 'err', text: describeError(err) });
    } finally {
      setTestingConfig(false);
    }
  };

  /** 清除 key：必须同时关闭启用，否则后端会拒绝（启用状态没 key，重启起不来）。 */
  const clearKey = () => {
    setConfirmAction({ kind: 'clear' });
  };

  const performClearKey = async () => {
    setConfirmAction(null);
    setSavingConfig(true);
    setConfigMsg(null);
    try {
      const r = await apiClient.updateTranslationConfig({ clearApiKey: true, enabled: false });
      if (!r.success || !r.data) throw new Error(r.message || '清除失败');
      const updated = r.data;
      config.mutate(() => updated);
      setConfigDraft(null);
      providers.reload();
      setConfigMsg({ type: 'ok', text: 'key 已清除，机翻已停用' });
    } catch (err) {
      setConfigMsg({ type: 'err', text: describeError(err) });
    } finally {
      setSavingConfig(false);
    }
  };

  const runGenerate = async (row: TranslationRow, force: boolean) => {
    if (force) {
      setConfirmAction({ kind: 'force', row });
      return;
    }
    await performGenerate(row, false);
  };

  const performGenerate = async (row: TranslationRow, force: boolean) => {
    setActionError('');
    setGenResult(null);
    setBusy(`gen-${row.id}`);
    try {
      const r = await apiClient.generateTranslations(tab, row.id, force);
      if (!r.success || !r.data) throw new Error(r.message || '生成失败');
      setGenResult({ label: row.label, result: r.data });
      list.reload();
    } catch (err) {
      setActionError(describeError(err));
    } finally {
      setBusy('');
    }
  };

  const toggleReview = async (row: TranslationRow, lang: string, approved: boolean) => {
    setActionError('');
    setBusy(`rev-${row.id}-${lang}`);
    try {
      const r = await apiClient.reviewTranslation(tab, row.id, lang, approved);
      if (!r.success) throw new Error(r.message || '操作失败');
      list.reload();
    } catch (err) {
      setActionError(describeError(err));
    } finally {
      setBusy('');
    }
  };

  const secondaryBtn = { background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' };
  const primaryBtn = { background: 'var(--accent)', color: '#fff' };
  const selectedTab = { background: 'var(--accent-soft)', color: 'var(--accent-deep)' };

  return (
    <div>
      <AdminPageHead
        eyebrow="运营"
        title="翻译"
        meta="机翻生成草稿，再逐语言校对。校对格是语言状态，不是行选择。"
      />

      {/* provider 状态条 + 机翻配置（后台直接改 key，不用 SSH / 不用重启） */}
      <div className="admin-paper mb-3 space-y-4 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <Globe size={18} />
          <span className="text-sm font-medium" style={adminText}>机翻服务</span>
          {providers.loading ? (
            <span className="text-sm" style={adminTextMuted}>加载中…</span>
          ) : providers.error ? (
            <span className="text-sm" style={{ color: 'var(--danger)' }}>{providers.error}</span>
          ) : enabled ? (
            <>
              <span className="px-2 py-0.5 rounded-full text-xs font-medium" style={{ background: 'var(--admin-green-bg)', color: 'var(--admin-green)' }}>已启用</span>
              <span className="text-xs" style={adminTextMuted}>
                provider={providers.data?.activeProvider ?? '-'}　model={providers.data?.model ?? '-'}
              </span>
            </>
          ) : (
            <span className="px-2 py-0.5 rounded-full text-xs font-medium" style={{ background: 'var(--warning-soft)', color: 'var(--warning)' }}>
              {cfg?.hasApiKey
                ? '已保存 key，但未启用（勾选「启用机翻」并保存即可）'
                : '机翻未配置（TRANSLATION_NOT_CONFIGURED）：填写 API key 并启用即可'}
            </span>
          )}
          <button
            onClick={() => { setShowConfig((v) => !v); setConfigMsg(null); }}
            className="ms-auto px-3 py-1.5 text-xs rounded-2xl cursor-pointer"
            style={secondaryBtn}>
            {showConfig ? '收起配置' : '配置机翻'}
          </button>
        </div>

        {showConfig && (
          <div className="space-y-3 border-t pt-3" style={{ borderColor: 'var(--admin-border)' }}>
            {config.loading ? (
              <p className="text-sm" style={adminTextMuted}>加载配置…</p>
            ) : config.error ? (
              <p className="text-sm" style={{ color: 'var(--danger)' }}>{config.error}</p>
            ) : (
              <>
                <label className="flex items-center gap-2 text-sm cursor-pointer" style={adminText}>
                  <input
                    type="checkbox"
                    checked={configEditing.enabled}
                    onChange={(e) => patchConfig({ enabled: e.target.checked })}
                    className="cursor-pointer"
                  />
                  启用机翻（保存后立即生效，不需要重启）
                </label>

                <div>
                  <label htmlFor="translation-api-key" className="block text-xs mb-1" style={adminTextMuted}>
                    API Key
                    {cfg?.hasApiKey
                      ? `（已保存：${cfg.apiKeyMasked}，来源 ${cfg.apiKeySource}；留空 = 不修改）`
                      : '（必填；保存后只回显掩码，永不下发明文）'}
                  </label>
                  <input
                    id="translation-api-key"
                    type="password"
                    autoComplete="off"
                    value={configEditing.apiKey}
                    onChange={(e) => patchConfig({ apiKey: e.target.value })}
                    maxLength={MT_CONFIG_LIMITS.apiKey}
                    aria-invalid={apiKeyTooLong || undefined}
                    aria-describedby={apiKeyTooLong ? 'translation-api-key-error' : undefined}
                    placeholder={cfg?.hasApiKey ? '留空 = 不修改' : 'sk-...'}
                    className="w-full px-3 py-2.5 rounded-2xl text-sm"
                    style={adminInputStyle}
                  />
                  {apiKeyTooLong && (
                    <p id="translation-api-key-error" role="alert" className="mt-1 text-xs" style={adminDangerText}>
                      {`API key 过长（${trimmedApiKey.length} 字符，上限 ${MT_CONFIG_LIMITS.apiKey}）`}
                    </p>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="translation-model" className="block text-xs mb-1" style={adminTextMuted}>模型</label>
                    <input
                      id="translation-model"
                      value={configEditing.model}
                      onChange={(e) => patchConfig({ model: e.target.value })}
                      maxLength={MT_CONFIG_LIMITS.model}
                      aria-invalid={modelTooLong || undefined}
                      aria-describedby={modelTooLong ? 'translation-model-error' : undefined}
                      placeholder="deepseek-chat"
                      className="w-full px-3 py-2.5 rounded-2xl text-sm"
                      style={adminInputStyle}
                    />
                    {modelTooLong && (
                      <p id="translation-model-error" role="alert" className="mt-1 text-xs" style={adminDangerText}>
                        {`模型名过长（上限 ${MT_CONFIG_LIMITS.model} 字符）`}
                      </p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="translation-base-url" className="block text-xs mb-1" style={adminTextMuted}>Base URL（OpenAI 兼容）</label>
                    <input
                      id="translation-base-url"
                      value={configEditing.baseUrl}
                      onChange={(e) => patchConfig({ baseUrl: e.target.value })}
                      maxLength={MT_CONFIG_LIMITS.baseUrl}
                      aria-invalid={baseUrlTooLong || undefined}
                      aria-describedby={baseUrlTooLong ? 'translation-base-url-error' : undefined}
                      placeholder="https://api.deepseek.com/v1"
                      className="w-full px-3 py-2.5 rounded-2xl text-sm"
                      style={adminInputStyle}
                    />
                    {baseUrlTooLong && (
                      <p id="translation-base-url-error" role="alert" className="mt-1 text-xs" style={adminDangerText}>
                        {`baseUrl 过长（上限 ${MT_CONFIG_LIMITS.baseUrl} 字符）`}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={saveConfig}
                    disabled={savingConfig}
                    className="px-3 py-1.5 text-xs font-medium rounded-2xl cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    style={primaryBtn}>
                    {savingConfig ? '保存中…' : '保存配置'}
                  </button>
                  <button
                    onClick={testConfig}
                    disabled={testingConfig || !enabled}
                    title="用已保存的配置发一次最小请求（约几十 token）；改了表单要先保存再测"
                    className="px-3 py-1.5 text-xs rounded-2xl cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    style={secondaryBtn}>
                    {testingConfig ? '测试中…' : '测试连接'}
                  </button>
                  {cfg?.hasApiKey && (
                    <button
                      onClick={clearKey}
                      disabled={savingConfig}
                      className="px-3 py-1.5 text-xs rounded-2xl cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}>
                      清除 key
                    </button>
                  )}
                  <span className="text-xs ms-auto break-all" style={adminTextMuted}>
                    配置文件：{cfg?.settingsFile}
                  </span>
                </div>

                {cfg && !cfg.settingsFileWritable && (
                  <p className="text-xs" style={{ color: 'var(--danger)' }}>
                    配置文件当前不可写，保存会失败：请让运维给应用用户加该目录的写权限。
                  </p>
                )}
                {cfg?.mockProvider && (
                  <p className="text-xs" style={{ color: 'var(--danger)' }}>
                    ⚠️ 当前是 mock provider（产出带 [MOCK] 前缀的假译文），不能用于生产。
                  </p>
                )}
                {configMsg && (
                  <p className="text-xs break-all" style={{ color: configMsg.type === 'ok' ? 'var(--success)' : 'var(--danger)' }}>
                    {configMsg.text}
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Tab */}
      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => { setTab(t.key); setGenResult(null); setActionError(''); }}
            className="px-4 py-2 text-sm font-medium rounded-2xl transition-colors cursor-pointer"
            style={tab === t.key ? selectedTab : secondaryBtn}>
            {t.label}
          </button>
        ))}
      </div>

      {actionError && (
        <div className="p-3 rounded-2xl text-sm flex items-center gap-2" style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}>
          <span>{actionError}</span>
          <button onClick={() => setActionError('')} className="ms-auto text-xs underline cursor-pointer">关闭</button>
        </div>
      )}

      {/* 生成结果（完整展示，尤其 skippedReviewed） */}
      {genResult && (
        <div className="admin-paper mb-3 space-y-2 p-4">
          <p className="text-sm font-semibold" style={adminText}>「{genResult.label}」生成结果</p>
          <ResultLine label="已生成" value={Object.keys(genResult.result.generated ?? {}).join('、') || '（无）'} />
          <ResultLine
            label="已跳过（已校对，未覆盖）"
            value={(genResult.result.skippedReviewed ?? []).join('、') || '（无）'}
          />
          <ResultLine
            label="失败"
            value={Object.entries(genResult.result.failed ?? {}).map(([lang, reason]) => `${lang}(${reason})`).join('、') || '（无）'}
          />
          {genResult.result.usage && (
            <ResultLine
              label="用量"
              value={`provider=${genResult.result.usage.provider ?? '-'}　model=${genResult.result.usage.model ?? '-'}　tokens=${genResult.result.usage.totalTokens ?? '-'}`}
            />
          )}
        </div>
      )}

      {/* 列表 */}
      <div className="admin-paper p-4">
        {list.loading ? (
          <p className="text-sm py-12 text-center" style={adminTextMuted}>加载中...</p>
        ) : list.error ? (
          <p className="text-sm py-12 text-center" style={{ color: 'var(--danger)' }}>{list.error}</p>
        ) : rows.length === 0 ? (
          <p className="text-sm py-12 text-center" style={adminTextMuted}>暂无数据</p>
        ) : (
          <div className="space-y-4">
            {rows.map((row) => (
              <div key={row.id} className="rounded-2xl p-4" style={{ background: 'var(--admin-bg-hover)', border: '1px solid var(--admin-border)' }}>
                <div className="flex flex-wrap items-center gap-2 mb-3">
                  <span className="text-sm font-semibold" style={adminText}>{row.label}</span>
                  <span className="text-xs" style={adminTextMuted}>#{row.id}</span>
                  <div className="ms-auto flex flex-wrap gap-2">
                    <button
                      onClick={() => runGenerate(row, false)}
                      disabled={!enabled || busy === `gen-${row.id}`}
                      title="会覆盖该实体已有的草稿译文；已校对的语言自动跳过"
                      className="px-3 py-1.5 text-xs font-medium rounded-2xl cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      style={primaryBtn}>
                      {busy === `gen-${row.id}` ? '生成中…' : '生成机翻'}
                    </button>
                    <button
                      onClick={() => runGenerate(row, true)}
                      disabled={!enabled || busy === `gen-${row.id}`}
                      title="与「生成机翻」目标集合相同，只是多一次确认"
                      className="px-3 py-1.5 text-xs rounded-2xl cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      style={secondaryBtn}>
                      强制重译
                    </button>
                    <Link
                      href={TABS.find((t) => t.key === tab)?.editHref(row.id) ?? '#'}
                      className="px-3 py-1.5 text-xs rounded-2xl cursor-pointer hover:bg-[var(--admin-bg)]"
                      style={{ background: 'var(--admin-bg)', color: 'var(--admin-text-secondary)' }}>
                      编辑
                    </Link>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-5">
                  {SUPPORTED_LANGS.map((lang) => {
                    const status = langStatus(row.translations, lang);
                    const meta = STATUS_STYLE[status];
                    const toggling = busy === `rev-${row.id}-${lang}`;
                    return (
                      <div key={lang} className="rounded-2xl p-2" style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)' }}>
                        <div className="flex items-center gap-1">
                          <span className="text-xs font-medium" style={adminText}>{LANG_LABELS[lang]}</span>
                          <span className="text-[10px] uppercase tracking-wider" style={adminTextMuted}>{lang}</span>
                        </div>
                        <div className="mt-1 flex items-center gap-1">
                          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-medium" style={meta.style}>{meta.label}</span>
                          {status !== 'empty' && (
                            <button
                              onClick={() => toggleReview(row, lang, status !== 'reviewed')}
                              disabled={toggling}
                              className="ms-auto px-2 py-0.5 text-[10px] rounded-full cursor-pointer hover:bg-[var(--admin-bg-hover)] disabled:opacity-40"
                              style={{ color: 'var(--admin-text-secondary)' }}>
                              {toggling ? '…' : status === 'reviewed' ? '撤销' : '通过'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmAction !== null}
        title={confirmAction?.kind === 'force' ? '强制重译' : '清除机翻 key'}
        danger
        description={
          confirmAction?.kind === 'force'
            ? `强制重译会覆盖「${confirmAction.row.label}」已有的草稿译文（已校对的不会动）。`
            : '清除后机翻会立即停用，且必须重新填写 key 才能再次启用。'
        }
        onConfirm={() => {
          const action = confirmAction;
          setConfirmAction(null);
          if (action?.kind === 'clear') void performClearKey();
          else if (action?.kind === 'force') void performGenerate(action.row, true);
        }}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}

/** 生成结果里的一行（label + value）。 */
function ResultLine({ label, value }: { label: string; value: string }) {
  return (
    <p className="text-xs">
      <span style={adminTextMuted}>{label}：</span>
      <span style={adminText}>{value}</span>
    </p>
  );
}
