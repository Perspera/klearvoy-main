/**
 * 「多语言表单模型」与「`translations` 请求体」之间的**公共原语**（B11 后台表单 10 语言化）。
 *
 * 背景：产品的名称/描述、系列的名称/描述、新闻的标题/摘要/正文、案例的标题/描述都已迁到
 * 「一行一语言的翻译表」，写接口只接受 `translations` 映射（键=语言码，值=该语言的条目），
 * 旧的 `nameCn`/`nameEn`/`titleEn`… 扁平字段在 DTO 里已不存在。四个后台表单都要做同一件事：
 * 把实体的译文读进「表单模型」→ 用户在 10 个语言里编辑 → 把表单模型折回请求体。
 *
 * 这套"读进 / 折回"的逻辑如果四个实体各写一份，就是四处"改一边忘一边"的漂移源，
 * 而漂移是**静默**的（读错口径会凭空造译文、写错口径会静默删行）。故把机制收敛到本模块，
 * 四个实体模块只声明"自己的字段集 + 主字段"。
 *
 * ⚠️ 本模块**没有运行时副作用**、也不 import `lib/api.ts`（那个模块顶层会 `import i18n`
 * 并 `new ApiClient()`）。它是纯数据/纯函数模块，可被组件、表单页与单测任意 import。
 *
 * ## 三条口径（写死在这里，别在调用方重新发明）
 *
 * 1. **读进表单走 `translationEntry`（数据口径），绝不用 `pickTranslated`（展示口径）。**
 *    `pickTranslated` 走回退链（请求语言 → en → zh），把"回退到的 en 值"当成"该语言自己的值"；
 *    若用它填表单，10 种语言会**全部**被填上值，提交时凭空造出 8 行不存在的译文。
 *    `translationEntry` 只取"该语言真的存在的那一行"，没有行就不进模型。
 *
 * 2. **提交语义（四实体统一，见设计文档 §11）**：
 *    - 语言键**未出现**在模型里 → 后端不动该语言；
 *    - 主字段（name/title）**非空** → upsert；
 *    - 主字段**为空串** → **删除该语言行**（`name` NOT NULL，"清空"只能是删行）；
 *    - `zh`/`en` 不可删（后端 400，前端提前拦）。
 *    因此"用户没碰过的语言"必须**整个不出现在模型里**，而不是发一个空串（空串 = 删行）。
 *
 * 3. **主字段必填**：`zh` 的主字段（新闻/案例是 `title`）必填，前端提前校验，
 *    不能只依赖后端 400（后端 400 的文案是英文码，用户看不懂）。
 */

import { translationEntry, type TranslatableField, type Translations } from './translations';

/** 单语言的字段值：字段名 → 值。值恒为字符串，便于受控输入（空串表示"清空该字段"）。 */
export type LangFields = Record<string, string>;

/**
 * 表单模型：语言码 → 该语言的字段值。
 *
 * **键存在** = 该语言"被触碰过"（原始就有译文行，或用户在本表单里编辑过它），
 * 提交时进入 payload；**键不存在** = 该语言"没动过"，提交时整个不出现。
 */
export type TranslationForm = Record<string, LangFields>;

/** 面板字段规格：字段键（与请求体字段同名）+ 中文标签 + 控件类型。 */
export interface TranslationFieldSpec {
  /**
   * 字段键，取 `TranslatableField`（`name` / `title` / `description` / `summary` / `content`，
   * 以及风格系列的 4 个营销属性 `styleKeywords` / `targetCustomers` / `pricePositioning` /
   * `designFeatures`）。
   * 用这个联合而不是裸 `string`：`readForm` 要按它去索引 `TranslationEntry`，裸 `string` 会因为
   * `TranslationEntry` 没有索引签名而编译不过——这个类型正是"只能读这些字段"的编译期保证。
   */
  key: TranslatableField;
  /** 中文标签，如「名称」。 */
  label: string;
  /** 控件类型：单行输入 / 多行文本。 */
  control: 'input' | 'textarea';
  /**
   * 与后端 `@Size(max)` 一致。面板把它交给 input/textarea，挡住更长的输入。
   * 提交时超长另报错，不把原文截短后再保存。
   */
  maxLength?: number;
}

/** 与后端 `ContentLimits.TEXT` 一致：utf8mb4 下 TEXT 的安全字符上限。 */
export const TRANSLATION_TEXT_MAX = 16_383;

/** 把字段集折成"全空字符串"的一行（新增语言时用来补齐字段，保证 payload 字段齐全）。 */
export function emptyLangFields(fields: readonly TranslationFieldSpec[]): LangFields {
  const row: LangFields = {};
  for (const field of fields) {
    row[field.key] = '';
  }
  return row;
}

/**
 * 从实体译文构建表单模型（**数据口径**）：只有"真的存在该语言行"的语言才进模型。
 *
 * @param translations 实体的 `translations`（可能为 undefined/null，例如新建实体）
 * @param langs        语言码顺序（唯一来源是 `lib/lang.ts#SUPPORTED_LANGS`）
 * @param fields       字段集（决定每种语言读哪些字段）
 */
export function readForm(
  translations: Translations,
  langs: readonly string[],
  fields: readonly TranslationFieldSpec[],
): TranslationForm {
  const form: TranslationForm = {};
  for (const lang of langs) {
    const entry = translationEntry(translations, lang);
    if (!entry) continue;
    const row: LangFields = {};
    for (const field of fields) {
      const value = entry[field.key];
      row[field.key] = typeof value === 'string' ? value : '';
    }
    form[lang] = row;
  }
  return form;
}

/**
 * 取某语言的字段值（缺键补空），供受控控件安全取值——**永不返回 undefined**，
 * 否则 React 会把输入框变成非受控（切换受控/非受控是 React 的告警来源）。
 */
export function langFields(form: TranslationForm, lang: string): LangFields {
  return form[lang] ?? {};
}

/** 值是否为空（仅空白也算空）。 */
export function isBlank(value: string | undefined | null): boolean {
  return (value ?? '').trim() === '';
}

/** 某语言是否"已填写"（主字段非空）。用于面板的「已填写/未填写」标记。 */
export function isFilled(form: TranslationForm, lang: string, primaryField: string): boolean {
  return !isBlank(form[lang]?.[primaryField]);
}

/**
 * 更新某语言的某字段，返回**新**表单（不改原对象）。
 *
 * 该语言原本不在模型里（用户第一次编辑它）时，先按字段集补齐全空字段再写入——
 * 保证提交时该语言的 payload 字段齐全（例如产品语言行同时带 name 与 description）。
 */
export function withField(
  form: TranslationForm,
  lang: string,
  field: string,
  value: string,
  fields: readonly TranslationFieldSpec[],
): TranslationForm {
  const row: LangFields = { ...emptyLangFields(fields), ...(form[lang] ?? {}) };
  row[field] = value;
  return { ...form, [lang]: row };
}

/**
 * 校验主字段，返回 `{ '${lang}.${field}': 文案 }` 形式的错误表（空表 = 通过）。
 *
 * 规则（四实体统一）：
 * - `zh` 主字段必填；
 * - `requiredLangs` 里的语言主字段必填（产品创建要求 `en`，其余实体 `en` 可选）；
 * - 出现在模型里的 `zh`/`en` 语言**不可清空**（后端 400，前端提前拦）。
 *
 * @param messages 主字段为空时的文案：`{ zh, en }`（不同实体叫法不同：名称 / 标题）
 */
export function validatePrimary(
  form: TranslationForm,
  primaryField: string,
  messages: { zh: string; en: string },
  requiredLangs: readonly string[] = [],
): Record<string, string> {
  const errors: Record<string, string> = {};
  // zh 必填（无论是否出现在模型里）。
  if (isBlank(form.zh?.[primaryField])) {
    errors[`zh.${primaryField}`] = messages.zh;
  }
  // 额外必填语言（例如产品创建要求英文名）。
  for (const lang of requiredLangs) {
    if (lang === 'zh') continue;
    if (isBlank(form[lang]?.[primaryField]) && errors[`${lang}.${primaryField}`] === undefined) {
      errors[`${lang}.${primaryField}`] = messages.en;
    }
  }
  // zh/en 一旦出现在模型里（说明有译文行）就不可清空。
  for (const lang of ['zh', 'en'] as const) {
    if (form[lang] === undefined) continue;
    if (isBlank(form[lang][primaryField]) && errors[`${lang}.${primaryField}`] === undefined) {
      errors[`${lang}.${primaryField}`] = `${messages[lang]}（不可清空）`;
    }
  }
  return errors;
}

/**
 * 译文超长校验。按即将提交的原文字数计（不 trim、不截断）。
 * 空串留给 `validatePrimary`，这里只拦超过 `maxLength` 的值。
 */
export function validateFieldLengths(
  form: TranslationForm,
  fields: readonly TranslationFieldSpec[],
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const [lang, row] of Object.entries(form)) {
    for (const field of fields) {
      const max = field.maxLength;
      if (max == null) continue;
      const value = row?.[field.key] ?? '';
      if (value.length > max) {
        errors[`${lang}.${field.key}`] = `${field.label}长度不能超过${max}`;
      }
    }
  }
  return errors;
}
