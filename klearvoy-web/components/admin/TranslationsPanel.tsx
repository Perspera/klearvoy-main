'use client';

import { useId } from 'react';
import { LANG_LABELS, SUPPORTED_LANGS, isRtl } from '@/lib/lang';
import { translationEntry, type Translations } from '@/lib/translations';
import {
  isBlank,
  langFields,
  withField,
  type TranslationFieldSpec,
  type TranslationForm,
} from '@/lib/translation-form';
import { adminText, adminTextMuted } from '@/lib/admin-theme';

/**
 * 后台「10 语言编辑面板」通用组件（B11 第 6 批）。
 *
 * 四个后台表单（产品 / 系列 / 新闻 / 案例）的名称、描述、标题、正文、摘要都已是
 * 「一行一语言的翻译表」，不再有 `nameCn`/`nameEn` 这类扁平双语字段。本组件把"按 10 种语言
 * 逐语言编辑同一组字段"的界面收敛成一处，避免四个表单各画一套（那正是漂移源）。
 *
 * ## 三个关键口径
 *
 * 1. **语言码来自 `lib/lang.ts#SUPPORTED_LANGS`**（唯一来源），本组件**不手写语言数组**——
 *    手写一份就会在下一次加语言时漏掉，而漏掉的表现是"那种语言的译文永远编辑不了"。
 * 2. **校对状态徽章走 `translationEntry`（数据口径）**：草稿也要能编辑（管理端能看到草稿），
 *    不能用 `pickTranslated`（那是公开页的展示口径，会把草稿当不存在）。
 * 3. **交互一律用 CSS 类、方向一律用逻辑属性**（`ms-auto` / `text-start`…）：
 *    `lib/design.test.ts` 与 `lib/rtl.test.ts` 两个守卫会拦下内联鼠标态与物理方向类。
 *
 * ## 与后端语义的对应（见 `lib/translation-form.ts`）
 *
 * - 某语言的**主字段留空** = 保存时**删除该语言译文行**（`zh`/`en` 除外，后端 400）。
 *   面板对"将被删除"的语言给出一条提示，避免运营误删。
 * - `zh`/`en` 的主字段不可清空；`requiredLangs` 里的语言在标签上打 `*`。
 */

/** 不可删除的语言（后端 400）：`zh`/`en`。 */
const PROTECTED_LANGS: readonly string[] = ['zh', 'en'];

/** 输入框样式（静态内联色值——守卫只拦"鼠标事件里改 style"，静态 style 全仓在用）。 */
function inputStyle(hasError: boolean): React.CSSProperties {
  return {
    background: 'var(--admin-bg)',
    border: `1px solid ${hasError ? 'var(--danger)' : 'var(--admin-border)'}`,
    color: 'var(--admin-text)',
  };
}

/** 校对状态徽章：新增 / 草稿 / 已校对。 */
function ReviewBadge({ hasRow, reviewStatus }: { hasRow: boolean; reviewStatus: string }) {
  let label = '新增';
  let style: React.CSSProperties = {
    background: 'var(--admin-bg)',
    color: 'var(--admin-text-muted)',
  };
  if (hasRow && reviewStatus === 'draft') {
    label = '草稿';
    style = { background: 'var(--warning-soft)', color: 'var(--warning)' };
  } else if (hasRow) {
    label = '已校对';
    style = { background: 'var(--admin-green-bg)', color: 'var(--admin-green)' };
  }
  return (
    <span className="px-2 py-0.5 rounded-full text-xs font-medium" style={style}>
      {label}
    </span>
  );
}

export interface TranslationsPanelProps {
  /** 面板字段集（顺序即渲染顺序），由各实体的 form-mapping 模块提供。 */
  fields: readonly TranslationFieldSpec[];
  /** 主字段键（`name` / `title`）：留空 = 删除该语言行。 */
  primaryField: string;
  /** 表单模型（受控）。 */
  value: TranslationForm;
  /** 变更回调：面板内部负责"首次编辑某语言时把该语言加进模型"。 */
  onChange: (next: TranslationForm) => void;
  /** 原始译文（**只读**）：用于校对状态徽章。新建实体时可不传。 */
  sourceTranslations?: Translations;
  /** 字段级错误，键为 `${lang}.${field}`（与 `validate*` 的返回一致）。 */
  errors?: Record<string, string>;
  /** 主字段必填的语言（标签打 `*`）：产品为 `['zh','en']`，其余为 `['zh']`。 */
  requiredLangs?: readonly string[];
  /** 提交中：禁用所有控件。 */
  disabled?: boolean;
}

export default function TranslationsPanel({
  fields,
  primaryField,
  value,
  onChange,
  sourceTranslations,
  errors = {},
  requiredLangs = ['zh', 'en'],
  disabled = false,
}: TranslationsPanelProps) {
  const groupId = useId();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium" style={adminText}>
          多语言内容
        </span>
        <span className="text-xs" style={adminTextMuted}>
          留空某语言的主字段 = 保存时删除该语言译文；未编辑的语言不会改动
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {SUPPORTED_LANGS.map((lang) => {
          const entry = translationEntry(sourceTranslations, lang);
          const row = langFields(value, lang);
          const filled = !isBlank(row[primaryField]);
          const hasRow = entry !== undefined;
          const reviewStatus = (entry?.reviewStatus ?? '').toLowerCase();
          const isProtected = PROTECTED_LANGS.includes(lang);
          const willDelete = hasRow && !filled && !isProtected;
          const isRequiredLang = requiredLangs.includes(lang);

          return (
            <div
              key={lang}
              role="group"
              aria-label={`${LANG_LABELS[lang]}（${lang}）`}
              className="rounded-2xl p-4"
              style={{ background: 'var(--admin-bg-hover)', border: '1px solid var(--admin-border)' }}>
              <div className="mb-3 flex items-center gap-2">
                <span className="text-sm font-semibold" style={adminText}>
                  {LANG_LABELS[lang]}
                </span>
                <span className="text-xs uppercase tracking-wider" style={adminTextMuted}>
                  {lang}
                </span>
                <ReviewBadge hasRow={hasRow} reviewStatus={reviewStatus} />
                <span className="ms-auto text-xs" style={adminTextMuted}>
                  {filled ? '已填写' : '未填写'}
                </span>
              </div>

              <div className="space-y-3">
                {fields.map((field) => {
                  const fieldId = `${groupId}-${lang}-${field.key}`;
                  const error = errors[`${lang}.${field.key}`];
                  const required = isRequiredLang && field.key === primaryField;
                  const handleChange = (
                    event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
                  ) => {
                    const next = event.target.value;
                    // 清空「已有译文行」的主字段 = 保存时删掉该语言整行（后端 applyUpsert 的语义）。
                    // 这是不可撤销的：保存后该语言的所有字段（含描述/正文）一起消失。
                    // 只在「从非空变空」时确认一次，避免输入过程中反复弹窗；新增行没有可删的东西，不弹。
                    if (
                      field.key === primaryField &&
                      !isBlank(row[field.key]) &&
                      isBlank(next) &&
                      hasRow &&
                      !isProtected &&
                      !window.confirm(
                        `清空「${LANG_LABELS[lang]}」的主字段，保存时会删除该语言的整行译文（含其它字段）。确定继续？`,
                      )
                    ) {
                      return;
                    }
                    onChange(withField(value, lang, field.key, next, fields));
                  };

                  return (
                    <div key={field.key}>
                      <label htmlFor={fieldId} className="mb-1 block text-xs" style={adminTextMuted}>
                        {field.label}
                        {required && <span style={{ color: 'var(--danger)' }}> *</span>}
                      </label>
                      {field.control === 'textarea' ? (
                        <textarea
                          id={fieldId}
                          value={row[field.key] ?? ''}
                          onChange={handleChange}
                          disabled={disabled}
                          maxLength={field.maxLength}
                          dir={isRtl(lang) ? 'rtl' : undefined}
                          rows={field.key === 'content' ? 4 : 3}
                          className="w-full resize-none rounded-2xl px-3 py-2.5 text-sm transition-colors"
                          style={inputStyle(Boolean(error))}
                        />
                      ) : (
                        <input
                          id={fieldId}
                          type="text"
                          value={row[field.key] ?? ''}
                          onChange={handleChange}
                          disabled={disabled}
                          maxLength={field.maxLength}
                          dir={isRtl(lang) ? 'rtl' : undefined}
                          className="w-full rounded-2xl px-3 py-2.5 text-sm transition-colors"
                          style={inputStyle(Boolean(error))}
                        />
                      )}
                      {error && (
                        <p className="mt-1 text-xs" style={{ color: 'var(--danger)' }}>
                          {error}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              {willDelete && (
                <p className="mt-2 text-xs" style={{ color: 'var(--warning)' }}>
                  保存后将删除该语言的译文
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
