'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  apiClient,
  type TranslationEntityType,
  type TranslationGenerationResult,
} from '@/lib/api';
import { useAdminFetch } from '@/lib/useAdminFetch';
import { translationEntry, type TranslatableField, type Translations } from '@/lib/translations';
import { LANG_LABELS, SUPPORTED_LANGS } from '@/lib/lang';
import { adminText, adminTextMuted } from '@/lib/admin-theme';
import { Globe } from '@/components/icons';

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
 * 1. **顶部 provider 状态条**：`enabled=false` 时明确提示「机翻未配置」并**禁用生成按钮**
 *    （不让用户点了才吃到 503）。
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

/** 按 Tab 拉取该实体的列表（含 draft 的管理端数据源）。 */
async function loadRows(type: TranslationEntityType): Promise<TranslationRow[]> {
  if (type === 'product') {
    const r = await apiClient.getAdminProducts(0, 200);
    if (!r.success || !r.data) throw new Error(r.message || '获取列表失败');
    const items = r.data.content ?? [];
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
  const r = type === 'news' ? await apiClient.getNews(0, 200) : await apiClient.getCases(0, 200);
  if (!r.success || !r.data) throw new Error(r.message || '获取列表失败');
  // 两个分支的 `content` 是 `NewsItem[] | CaseItem[]`，联合类型上不能直接 `.map` ——
  // 但它们在这里的**公共形状**恰好就是 `TranslationRow` 要的两个字段，故显式标注一次。
  // 这比原来的 `as EntityLike[]` 强：断言关掉了检查，标注会真的验证两边的字段都在。
  const items: Pick<TranslationRow, 'id' | 'translations'>[] = r.data.content ?? [];
  const noun = type === 'news' ? '新闻' : '案例';
  return items.map((n) => ({
    id: n.id,
    label: zhLabel(n.translations, 'title', `${noun} #${n.id}`),
    translations: n.translations,
  }));
}

const STATUS_STYLE: Record<LangStatus, { label: string; style: React.CSSProperties }> = {
  reviewed: { label: '已校对', style: { background: 'var(--admin-green-bg)', color: 'var(--admin-green)' } },
  draft: { label: '草稿', style: { background: 'rgba(245,158,11,0.12)', color: '#b45309' } },
  empty: { label: '未填写', style: { background: 'var(--admin-bg-hover)', color: 'var(--admin-text-muted)' } },
};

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

  const runGenerate = async (row: TranslationRow, force: boolean) => {
    if (force && !confirm(`强制重译会覆盖「${row.label}」已有的草稿译文（已校对的不会动）。确定继续？`)) return;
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
  const primaryBtn = { background: '#18181b', color: '#fff' };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold" style={adminText}>翻译管理</h1>
        <p className="text-sm mt-0.5" style={adminTextMuted}>机翻生成草稿 → 逐语言校对 → 前台可见（生成会覆盖已有草稿，已校对的不动）</p>
      </div>

      {/* provider 状态条 */}
      <div className="admin-card p-4">
        <div className="flex flex-wrap items-center gap-3">
          <Globe size={18} />
          <span className="text-sm font-medium" style={adminText}>机翻服务</span>
          {providers.loading ? (
            <span className="text-sm" style={adminTextMuted}>加载中…</span>
          ) : providers.error ? (
            <span className="text-sm" style={{ color: '#b91c1c' }}>{providers.error}</span>
          ) : enabled ? (
            <>
              <span className="px-2 py-0.5 rounded-full text-xs font-medium" style={{ background: 'var(--admin-green-bg)', color: 'var(--admin-green)' }}>已启用</span>
              <span className="text-xs" style={adminTextMuted}>
                provider={providers.data?.activeProvider ?? '-'}　model={providers.data?.model ?? '-'}
              </span>
            </>
          ) : (
            <span className="px-2 py-0.5 rounded-full text-xs font-medium" style={{ background: 'rgba(245,158,11,0.12)', color: '#b45309' }}>
              机翻未配置（TRANSLATION_NOT_CONFIGURED）：请先在服务端启用
            </span>
          )}
        </div>
      </div>

      {/* Tab */}
      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => { setTab(t.key); setGenResult(null); setActionError(''); }}
            className="px-4 py-2 text-sm font-medium rounded-2xl transition-colors cursor-pointer"
            style={tab === t.key ? primaryBtn : secondaryBtn}>
            {t.label}
          </button>
        ))}
      </div>

      {actionError && (
        <div className="p-3 rounded-2xl text-sm flex items-center gap-2" style={{ background: 'rgba(239,68,68,0.08)', color: '#b91c1c' }}>
          <span>{actionError}</span>
          <button onClick={() => setActionError('')} className="ms-auto text-xs underline cursor-pointer">关闭</button>
        </div>
      )}

      {/* 生成结果（完整展示，尤其 skippedReviewed） */}
      {genResult && (
        <div className="admin-card p-4 space-y-2">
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
      <div className="admin-card p-4">
        {list.loading ? (
          <p className="text-sm py-12 text-center" style={adminTextMuted}>加载中...</p>
        ) : list.error ? (
          <p className="text-sm py-12 text-center" style={{ color: '#b91c1c' }}>{list.error}</p>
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
