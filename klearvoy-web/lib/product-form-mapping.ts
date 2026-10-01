/**
 * 产品「多语言表单模型」↔「`ProductCreateRequest` / `ProductUpdateRequest` 的 translations 片段」。
 *
 * 产品字段集：`name` + `description`（两种语言各有名称与描述）。
 * 机制（读取口径、提交语义、校验）见 `lib/translation-form.ts`——本模块只声明"产品有哪些字段、
 * 哪个是主字段、创建时哪些语言必填"。
 *
 * ## T05：新维度的表单归一（本模块的下半部分）
 *
 * 除译文外，产品还有五个 T03 才进读接口的维度：尚宏堂型号 / 类目 / 风格系列 /
 * 材质多对多 / 表面处理多对多 / 变体（SKU）。它们由后台表单录入，写接口在 T05 补齐。
 *
 * 这里只放**纯函数**（清洗 + 校验），不放请求体拼装：创建与更新的字段语义**不同**
 * （更新是部分更新：null=不动、0=清除；集合整组替换），拼装由各自的页面按语义显式写，
 * 免得一个"通用"函数把两套语义糊成一套。
 *
 * 归一的三条口径（都是"静默"故障的对策）：
 * 1. **空变体行丢弃**：运营点了「加一行」又没填，不该被当成"一个没有规格的变体"提交；
 * 2. **空白 code 丢弃 + 去重**：`''` 与重复 code 会撞 `product_materials` 的唯一键（500），
 *    后端虽也去重，但前端先清洗能少一次"提交失败才发现的往返"；
 * 3. **整表最多一个默认变体**：保留**第一个**被勾选的，其余降级为普通变体（校验已提前拦下
 *    "勾了多个"的情况，这里是兜底——UI 状态可能被拖拽/复制等操作绕过）。
 */

import type { Schemas } from './contract';
import { SUPPORTED_LANGS } from './lang';
import type { Translations } from './translations';
import {
  isBlank,
  readForm,
  validatePrimary,
  type TranslationFieldSpec,
  type TranslationForm,
} from './translation-form';

type ProductTranslationRequest = Schemas['ProductTranslationRequest'];

/** 产品可翻译字段（顺序即面板渲染顺序）。 */
export const PRODUCT_FIELDS: readonly TranslationFieldSpec[] = [
  { key: 'name', label: '名称', control: 'input' },
  { key: 'description', label: '描述', control: 'textarea' },
];

/** 主字段：为空 = 删除该语言行（zh/en 除外）。 */
export const PRODUCT_PRIMARY_FIELD = 'name';

/** 产品译文表单模型（语言码 → { name, description }）。 */
export type ProductForm = TranslationForm;

/** 从产品实体（或 null=新建）读入表单模型。**数据口径**，见 `readForm`。 */
export function toForm(product?: { translations?: Translations } | null): ProductForm {
  return readForm(product?.translations, SUPPORTED_LANGS, PRODUCT_FIELDS);
}

/** 折回请求体片段：`{ translations }`（可直接展开进 `ProductCreateRequest` / `ProductUpdateRequest`）。 */
export function toPayload(form: ProductForm): {
  translations: Record<string, ProductTranslationRequest>;
} {
  const translations: Record<string, ProductTranslationRequest> = {};
  for (const [lang, fields] of Object.entries(form)) {
    translations[lang] = { name: fields.name ?? '', description: fields.description ?? '' };
  }
  return { translations };
}

/**
 * 校验：后端创建产品要求 `zh` **与** `en` 名称都非空（延续旧 `nameCn`/`nameEn` 的 `@NotBlank`
 * 不变量），更新时已出现的 `zh`/`en` 不可清空。
 */
export function validate(form: ProductForm): Record<string, string> {
  return validatePrimary(
    form,
    PRODUCT_PRIMARY_FIELD,
    { zh: '请输入中文名称', en: '请输入英文名称' },
    ['en'],
  );
}

// ==================== T05：新维度的表单模型与归一 ====================

/**
 * 变体（SKU）表单行。
 *
 * **直接复用契约里的写请求形状**（`ProductVariantRequest`），不手抄一份——手抄的类型会与
 * 契约漂移，而漂移的表现是"前端能填、后端收不到"（`tsc` 因为类型是手写的而一路放行）。
 */
export type ProductVariantFormRow = Schemas['ProductVariantRequest'];

/** 产品新维度的表单模型（与 `ProductFormData` 的对应字段同形）。 */
export interface ProductDimensionForm {
  /** 尚宏堂型号（可空）。 */
  shtModel?: string;
  /** 类目 id；**0 = 未选择 / 清除**（与后端更新接口的哨兵一致）。 */
  categoryId?: number;
  /** 风格系列 id；**0 = 未选择 / 清除**。 */
  styleId?: number;
  /** 材质 code 列表（多选）。 */
  materialCodes?: string[];
  /** 表面处理 code 列表（多选）。 */
  finishCodes?: string[];
  /** 变体行。 */
  variants?: ProductVariantFormRow[];
}

/** 「未选择」哨兵：类目/风格系列的下拉用它表示"空"，与后端 `categoryId=0 → 清除` 对齐。 */
export const NO_TAXONOMY_ID = 0;

/** 新增一行空白变体（`isDefault` 默认不勾：默认变体由用户显式指定）。 */
export function emptyVariantRow(): ProductVariantFormRow {
  return { sizeText: '', isDefault: false };
}

/**
 * 行是否**完全空白**（用户点了「加一行」但一个字没填）。
 *
 * 这种行在提交前被丢弃、且**不算校验错误**——否则每点一次「加一行」都会立刻多一条红字，
 * 而用户的本意只是"先摆个空行待填"。
 */
export function isBlankVariantRow(row: ProductVariantFormRow): boolean {
  return (
    isBlank(row.sizeText) &&
    isBlank(row.variantCode) &&
    isBlank(row.installMethodCode) &&
    row.lengthMm === undefined &&
    row.widthMm === undefined &&
    row.heightMm === undefined &&
    row.thicknessMm === undefined
  );
}

/**
 * 校验变体行，返回 `{ 'variants.<index>.<field>': 文案 }`（空表 = 通过）。
 *
 * 规则：**非空行**的 `sizeText` 必填（规格是 SKU 的区分维度）；整表最多一个默认变体。
 * 错误键带行下标，供表单在对应输入框下方显示。
 */
export function validateVariants(rows: readonly ProductVariantFormRow[]): Record<string, string> {
  const errors: Record<string, string> = {};
  rows.forEach((row, index) => {
    if (isBlankVariantRow(row)) return;
    if (isBlank(row.sizeText)) {
      errors[`variants.${index}.sizeText`] = '请输入规格（如 2.4M / 199*52*13MM）';
    }
  });
  if (rows.filter((row) => row.isDefault === true).length > 1) {
    errors['variants.default'] = '只能有一个默认变体';
  }
  return errors;
}

/** 去首尾空白；空白 → `undefined`（`JSON.stringify` 会把 undefined 的键整个丢掉，正好）。 */
function trimmedOrUndefined(value: string | undefined | null): string | undefined {
  const trimmed = (value ?? '').trim();
  return trimmed === '' ? undefined : trimmed;
}

/**
 * 提交前归一化变体行：丢空白行 → 去首尾空白 → 重排 `sortOrder` → 整表最多一个默认变体。
 *
 * 返回 `null` 表示"一行都不剩"。调用方据此**省略 `variants` 键**而不是发空数组——
 * 空数组会被后端拒绝（实体不变量"每产品至少 1 个变体"）。
 */
export function normalizeVariants(
  rows: readonly ProductVariantFormRow[],
): ProductVariantFormRow[] | null {
  const kept = rows.filter((row) => !isBlankVariantRow(row));
  if (kept.length === 0) return null;
  let defaultTaken = false;
  return kept.map((row, index) => {
    const isDefault = row.isDefault === true && !defaultTaken;
    if (isDefault) defaultTaken = true;
    return {
      variantCode: trimmedOrUndefined(row.variantCode),
      sizeText: (row.sizeText ?? '').trim(),
      lengthMm: row.lengthMm,
      widthMm: row.widthMm,
      heightMm: row.heightMm,
      thicknessMm: row.thicknessMm,
      installMethodCode: trimmedOrUndefined(row.installMethodCode),
      isDefault,
      sortOrder: index,
    };
  });
}

/** code 列表归一：去空白项、去重、保持原顺序（唯一键 `(product_id, material_id)` 不容重复）。 */
export function normalizeCodeList(codes: readonly string[] | undefined | null): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const code of codes ?? []) {
    const trimmed = (code ?? '').trim();
    if (trimmed === '' || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

/**
 * 数字输入框 → `number | undefined`。
 *
 * `undefined` = 没填（**不是 0**）：`0` 对长度/宽度是合法值，用 0 表示"没填"会把
 * "用户真的填了 0" 与 "用户没填" 混成一种，而这种混淆在下游是看不出来的。
 */
export function toDimensionNumber(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (trimmed === '') return undefined;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/**
 * 把表单里的新维度字段整体归一（清洗），供 `ProductForm` 在 `onSubmit` 前调用。
 *
 * 只做"清洗"，不做"省略/清除"的取舍——那是创建与更新各自的语义（见两个页面的 payload 拼装）。
 */
export function normalizeDimensions(data: ProductDimensionForm): ProductDimensionForm {
  return {
    shtModel: (data.shtModel ?? '').trim(),
    categoryId: data.categoryId ?? NO_TAXONOMY_ID,
    styleId: data.styleId ?? NO_TAXONOMY_ID,
    materialCodes: normalizeCodeList(data.materialCodes),
    finishCodes: normalizeCodeList(data.finishCodes),
    // 全空 → 空数组（页面据此省略 variants 键）
    variants: normalizeVariants(data.variants ?? []) ?? [],
  };
}
