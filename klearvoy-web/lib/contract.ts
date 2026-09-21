/**
 * 契约类型的公共基建（OP-77 遗留）。
 *
 * `Schemas` / `Contract` / `AssertTrue` / `IsAssignable` 原本长在 `lib/api.ts` 里，
 * 但 `lib/news.ts` / `lib/cases.ts` / `lib/catalog.ts` 这三份 DTO 镜像也要用它们。
 *
 * **为什么不直接从 `lib/api.ts` import**：那个模块有运行时副作用——它在顶层
 * `import i18n` 并 `new ApiClient()`。而这三份镜像是**服务端组件**（新闻/案例详情页、
 * `app/sitemap.ts`、首页 `LatestNews`）也在 import 的纯数据模块，把它们接到 `api.ts` 上
 * 等于让服务端渲染顺带初始化浏览器端的 i18n 与 `apiClient`。
 * 类型 import 会被 `tsc` 擦掉、眼下确实不会执行，但那是"碰巧没事"：哪天有人在这三个模块里
 * 加一个**值** import，耦合就会静默生效，而它只在服务端渲染时表现异常。
 * 所以单独成模块——**这里只有类型，永远不要往里加运行时值**。
 *
 * ⚠️ 契约产物是**生成**的（`contract/openapi.json` → `lib/api-types.ts`）：
 * 改后端 → `npm run contract:pull` → `npm run contract:gen` → 提交两个产物。
 * `lib/api-contract.test.ts` 会拦住"改了快照忘了重生成"。
 */

import type { components } from './api-types';

/** 契约里全部 schema 的集合（生成产物）。 */
export type Schemas = components['schemas'];

/**
 * 契约类型 + "运行时一定在"的字段（契约漏标的必填）。
 *
 * springdoc 的 `required` 只从 Jakarta 校验注解推导，于是两类字段会被标成可选：
 *
 * 1. **运行时一定在**——例如 `NewsResponse.title`，DB 列 `NOT NULL`、响应里从不缺，
 *    但 DTO 上没有 `@NotBlank`，契约里就是 `title?: string`；
 * 2. **服务层才会拒绝**——例如 `ProductUpdateRequest.version`，契约里可选，
 *    但后端缺了它一律 409（`common/VersionGuard`）。
 *
 * 所以逐个列出并**就地写明理由**，不图省事全量 `Required`：
 * 全量 `Required` 会把"契约真的可选"和"契约漏标"混成一锅，反而看不出哪些是人工判断。
 */
export type Contract<T extends object, AlwaysPresent extends keyof T> = Omit<T, AlwaysPresent> &
  Required<Pick<T, AlwaysPresent>>;

/**
 * 四种实体的「单语言译文条目」收窄类型（B11 多语言迁移）。
 *
 * 为什么需要它们：`translations` 在契约里是 `Map<String, XxxTranslationResponse>`，
 * 生成产物把值写成**未收窄的原始 schema**（全可选，`name?` / `title?`）。而 DB 约束里
 * `product_translations.name` / `news_translations.title` 都是 NOT NULL——运行时**一定在**。
 * 于是用 `Contract<..., 'name'|'title'>` 把必填补回来，前端取值才不必到处写 `?? ''`。
 *
 * ⚠️ `description` 的 `| null` **由后端 `@Schema(nullable = true)` 提供，不要在这里手写**：
 * 契约能表达的可空性只在契约里声明一遍（两层口径迟早会打架，见 `lib/api.ts` 的收口注释）。
 *
 * 这四个类型被 `lib/catalog.ts` / `lib/api.ts` / `lib/news.ts` / `lib/cases.ts` 的
 * `translations` 重包（`Record<string, XxxTranslationEntry>`）引用——**为什么必须重包**：
 * `Map<String,X>` 生成 `additionalProperties`，其值的 `$ref` 会被 `openapi-typescript`
 * 降级成全可选，不重包就会"外层严、嵌套松"地**静默**退化（本仓库踩过的坑）。
 */
export type ProductTranslationEntry = Contract<Schemas['ProductTranslationResponse'], 'name'>;
export type SeriesTranslationEntry = Contract<Schemas['SeriesTranslationResponse'], 'name'>;
export type NewsTranslationEntry = Contract<Schemas['NewsTranslationResponse'], 'title'>;
export type CaseTranslationEntry = Contract<Schemas['CaseTranslationResponse'], 'title'>;

/**
 * 编译期断言：`tsc --noEmit` 会检查（`vitest run` **不做**类型检查，所以这类断言不能只写在测试里）。
 * 用法：`type _X = AssertTrue<IsAssignable<A, B>>`。
 */
export type AssertTrue<T extends true> = T;
export type IsAssignable<A, B> = A extends B ? true : false;
