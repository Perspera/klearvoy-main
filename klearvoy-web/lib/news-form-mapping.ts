/**
 * 新闻「多语言表单模型」↔「`NewsRequest` 的 translations 片段」。
 *
 * 新闻字段集：`title` + `summary` + `content`（三种语言字段）。机制见 `lib/translation-form.ts`。
 */

import type { Schemas } from './contract';
import { SUPPORTED_LANGS } from './lang';
import type { Translations } from './translations';
import {
  readForm,
  validateFieldLengths,
  validatePrimary,
  TRANSLATION_TEXT_MAX,
  type TranslationFieldSpec,
  type TranslationForm,
} from './translation-form';

type NewsTranslationRequest = Schemas['NewsTranslationRequest'];

/** 新闻可翻译字段（顺序即面板渲染顺序）。 */
export const NEWS_FIELDS: readonly TranslationFieldSpec[] = [
  { key: 'title', label: '标题', control: 'input', maxLength: 200 },
  { key: 'summary', label: '摘要', control: 'textarea', maxLength: 500 },
  { key: 'content', label: '正文', control: 'textarea', maxLength: TRANSLATION_TEXT_MAX },
];

/** 主字段：为空 = 删除该语言行（zh/en 除外）。 */
export const NEWS_PRIMARY_FIELD = 'title';

/** 新闻译文表单模型（语言码 → { title, summary, content }）。 */
export type NewsForm = TranslationForm;

/** 从新闻实体（或 null=新建）读入表单模型。 */
export function toForm(news?: { translations?: Translations } | null): NewsForm {
  return readForm(news?.translations, SUPPORTED_LANGS, NEWS_FIELDS);
}

/** 折回请求体片段：`{ translations }`。 */
export function toPayload(form: NewsForm): {
  translations: Record<string, NewsTranslationRequest>;
} {
  const translations: Record<string, NewsTranslationRequest> = {};
  for (const [lang, fields] of Object.entries(form)) {
    translations[lang] = {
      title: fields.title ?? '',
      summary: fields.summary ?? '',
      content: fields.content ?? '',
    };
  }
  return { translations };
}

/** 校验：`zh` 标题必填；已出现的 `zh`/`en` 不可清空。 */
export function validate(form: NewsForm): Record<string, string> {
  return {
    ...validatePrimary(form, NEWS_PRIMARY_FIELD, {
      zh: '请输入中文标题',
      en: '请输入英文标题',
    }),
    ...validateFieldLengths(form, NEWS_FIELDS),
  };
}
