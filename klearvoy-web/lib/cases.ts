/**
 * 案例展示页（`/cases`）与案例详情页（`/cases/[id]`）共用的数据层。
 *
 * 抽出来的理由与 `lib/news.ts`、`lib/catalog.ts` 相同：这些取值逻辑一旦写错，
 * **错法是静默的**（渲染出字面量 "undefined"、破图、或者把 i18n key 当文案显示给访客），
 * 只有单测能稳定守住。
 *
 * **为什么必须共用而不是两页各写一份**：列表卡片与详情页展示的是同一条记录，
 * 两处各写一遍"中英双向回退 + 空值兜底"，就等于留了一个"改一边忘一边"的漂移源。
 *
 * 后端契约：`GET /api/public/cases`、`GET /api/public/cases/{id}` → `ApiResponse<CaseResponse>`，
 * 字段形状见下面的 `CaseProject`（**从契约派生，不再手写**）。**中文字段是主语言**
 * （`title`/`description`），英文是可选副语言（`titleEn`/`descriptionEn`）；
 * 后台可以只填中文，所以副语言字段在类型里是 `| null`。
 */

import type { CaseTranslationEntry, Contract, Schemas } from './contract';
import { pickTranslated } from './translations';

/**
 * 案例条目（`GET /api/public/cases` 与 `GET /api/public/cases/{id}` 的返回体）。
 *
 * **字段名与字段类型来自后端契约**（`CaseResponse`，经 `npm run contract:gen` 生成），
 * **"哪些字段一定在"来自数据库约束**——`V1__baseline.sql` 的 `case_projects` 建表语句里
 * 列 `NOT NULL` 的字段列在第二个类型参数里。契约本身把它们全标成可选，因为
 * `CaseResponse` 上没有 Jakarta 校验注解，springdoc 推不出 `required`。
 *
 * 与 `NewsArticle` 同一套口径：
 * - **标题/描述不再是扁平字段**：它们已随 B11 迁到 `case_translations`（一行一语言），
 *   由服务层批量装载后注入 `translations`。取值一律走 `lib/translations.ts#pickTranslated`
 *   （回退链：请求语言 → en → zh），**别再退回 `titleEn || title` 的两列写法**；
 * - **`status` / `sortOrder` 不在这个镜像里**——公开读接口只返回 `PUBLISHED`，
 *   排序由后端负责，前台不消费这两个字段；
 * - **可空字段一律 `| null`**（`image` / `updatedAt`）：由后端 `@Schema(nullable = true)`
 *   表达，本地不再手写；`sector` / `createdAt` 是 NOT NULL，故不标。
 *
 * ⚠️ `translations` 的**值**由 `CaseTranslationEntry` 收窄（`Map<String,X>` 生成
 * `additionalProperties`，其值的 `$ref` 会被生成器降级成全可选 → 必须显式重包）。
 *
 * ⚠️ **不要退回手写 interface**：手写的镜像与后端漂移时没有任何报错，只会在运行时
 * 表现为渲染出字面量 "undefined"。这份镜像此前把 NOT NULL 的 `createdAt` 写成了可空。
 */
export type CaseProject = Omit<
  Contract<Schemas['CaseResponse'], 'id' | 'sector' | 'createdAt'>,
  'translations'
> & {
  translations: Record<string, CaseTranslationEntry>;
};

/**
 * 后端 `CaseEntity` 注释里声明的行业口径。
 * 与 `lib/news.ts` 的 `NEWS_CATEGORY_ORDER` 同一用途：给筛选项一个稳定顺序，
 * 数据里出现清单外的新行业时再追加（见 `sectorKeys`）。
 */
export const SECTOR_ORDER = ['office', 'hotel', 'hospital', 'education', 'residential', 'retail'] as const;

/* 行业徽章配色走 `@/lib/design` 的 BADGE_STYLE（与新闻页分类徽章同一个值——
   两个页面的标签本来就该长得一样）。这里原本是 6 套 pastel + 中性灰兜底，
   2026-09-16 设计统一批降为单色系；随配色表一起删掉的还有 `sectorStyle(sector)`
   （单色系下它会退化成"接一个参数、忽略它、永远返回同一个常量"，留着比删掉更容易误导）。 */

/** 详情页路径。抽成函数是为了让"列表卡片指向哪里"可被守卫断言，而不是散在 JSX 里。 */
export function caseDetailPath(id: number): string {
  return `/cases/${id}`;
}

/**
 * 案例标题（该语言，回退链见 `lib/translations.ts`）。
 *
 * 为什么不是简单的 `c.translations[lang].title`：译文可能整体缺失（旧数据）或该语言没有行，
 * 那时表达式返回 `undefined`，React 会渲染成空 —— 卡片标题整块消失且没有任何报错。
 * `pickTranslated` 保证**永远返回字符串**，并做"请求语言 → en → zh"的回退。
 * "只有空格"也视为缺失（后台容易误输入空格），`draft` 视同不存在。
 */
export function caseTitle(item: CaseProject, lang: string): string {
  return pickTranslated(item.translations, lang, 'title');
}

/** 案例描述（详情页渲染时保留换行）。 */
export function caseDescription(item: CaseProject, lang: string): string {
  return pickTranslated(item.translations, lang, 'description');
}

/** 后端返回的行业串；缺失或空白视为"无行业"。 */
export function caseSector(item: CaseProject): string {
  return (item.sector ?? '').trim();
}

/** 是否有可用图片（空串会让 `<Image src="">` 渲染成破图）。 */
export function caseHasImage(item: CaseProject): boolean {
  return (item.image ?? '').trim() !== '';
}

/**
 * 行业标签。
 *
 * i18next 在 key 缺失时**返回 key 本身**（这里会返回 "cases.sectors.xxx"），
 * 所以不能直接 `t(...)` 就用 —— 那会把 key 字面量渲染给访客（实测复现过）。
 * 清单外的行业退回原始代码并首字母大写（"logistics" → "Logistics"）。
 */
export function sectorLabel(sector: string, translate: (key: string) => string): string {
  if (!sector) return '';
  const key = `cases.sectors.${sector}`;
  const translated = translate(key);
  if (translated !== key) return translated;
  return sector.charAt(0).toUpperCase() + sector.slice(1);
}

/**
 * 筛选项：固定顺序的 6 个行业 + **服务端去重清单**里多出来的行业。
 *
 * 只用固定清单的后果是：后台新增一个行业后，前台既没有它的筛选项，
 * 也无法把列表收窄到它。
 *
 * ⚠️ **入参是服务端给的去重清单，不是当前页的数据**（B13）：公开列表已改服务端分页，
 * 从当前页派生会让筛选项**随翻页变化**，后台新增的行业更是会**静默消失**。
 * 清单来自 `GET /api/public/cases/sectors`。
 */
export function sectorKeys(distinctSectors: readonly string[]): string[] {
  const known = SECTOR_ORDER as readonly string[];
  const fromServer = distinctSectors.map((key) => key.trim()).filter(Boolean);
  return [...SECTOR_ORDER, ...Array.from(new Set(fromServer.filter((key) => !known.includes(key))))];
}
