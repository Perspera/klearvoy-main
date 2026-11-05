/**
 * 系列「多语言表单模型」↔「`SeriesCreateRequest` / `SeriesUpdateRequest`」。
 *
 * 系列字段集：`name` + `description`，**外加 `slug`**（语言无关的唯一键 / URL 键，
 * V9 起 NOT NULL，由运营手填）。机制见 `lib/translation-form.ts`。
 *
 * ⚠️ `slug` 的归一化口径必须与后端 `SeriesService.normalizeSlug` **一致**：只允许
 * `[a-z0-9-]`，含其它字符（中文、下划线…）一律 400——后端已从"静默折叠"改为"响亮拒绝"，
 * 前端提前拦下才能给出可读文案（否则用户只会看到后端那句英文错误码）。
 */

import type { Schemas } from './contract';
import { SUPPORTED_LANGS } from './lang';
import type { Translations } from './translations';
import {
  readForm,
  validateFieldLengths,
  validatePrimary,
  type TranslationFieldSpec,
  type TranslationForm,
} from './translation-form';

type SeriesTranslationRequest = Schemas['SeriesTranslationRequest'];

/** 系列可翻译字段（顺序即面板渲染顺序）。 */
export const SERIES_FIELDS: readonly TranslationFieldSpec[] = [
  { key: 'name', label: '名称', control: 'input', maxLength: 100 },
  { key: 'description', label: '描述', control: 'textarea', maxLength: 500 },
];

/** 主字段：为空 = 删除该语言行（zh/en 除外）。 */
export const SERIES_PRIMARY_FIELD = 'name';

/** 系列译文表单模型（语言码 → { name, description }）。 */
export type SeriesForm = TranslationForm;

/** 系列完整表单模型：slug + 译文（系列比其他三实体多一个 slug）。 */
export interface SeriesFormModel {
  slug: string;
  translations: SeriesForm;
}

/** 从系列实体（或 null=新建）读入表单模型。 */
export function toForm(
  series?: { slug?: string | null; translations?: Translations } | null,
): SeriesFormModel {
  return {
    slug: series?.slug ?? '',
    translations: readForm(series?.translations, SUPPORTED_LANGS, SERIES_FIELDS),
  };
}

/** slug 归一化（与后端一致）：去空白 + 转小写。 */
export function normalizeSlug(slug: string): string {
  return slug.trim().toLowerCase();
}

/** slug 是否合法（与后端 `normalizeSlug` 的 `[a-z0-9-]+` 同一口径）。 */
export function isValidSlug(slug: string): boolean {
  return /^[a-z0-9-]+$/.test(normalizeSlug(slug));
}

/** 折回请求体：`{ slug, translations }`。 */
export function toPayload(form: SeriesFormModel): {
  slug: string;
  translations: Record<string, SeriesTranslationRequest>;
} {
  const translations: Record<string, SeriesTranslationRequest> = {};
  for (const [lang, fields] of Object.entries(form.translations)) {
    translations[lang] = { name: fields.name ?? '', description: fields.description ?? '' };
  }
  return { slug: normalizeSlug(form.slug), translations };
}

/**
 * 校验：slug 必填且只含 `[a-z0-9-]`；`zh` 名称必填（后端只要求 zh，英文可选）；
 * 已出现的 `zh`/`en` 不可清空。
 */
export function validate(form: SeriesFormModel): Record<string, string> {
  const errors: Record<string, string> = {};
  const slug = form.slug.trim();
  if (slug === '') {
    errors.slug = '请输入 URL 标识（英文/数字/连字符）';
  } else if (!isValidSlug(slug)) {
    errors.slug =
      'URL 标识只能包含小写字母、数字和连字符（如 one-bar）；纯中文名称请另填英文标识';
  }
  const translationErrors = validatePrimary(
    form.translations,
    SERIES_PRIMARY_FIELD,
    { zh: '请输入中文名称', en: '请输入英文名称' },
  );
  return {
    ...errors,
    ...translationErrors,
    ...validateFieldLengths(form.translations, SERIES_FIELDS),
  };
}
