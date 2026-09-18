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
 * 编译期断言：`tsc --noEmit` 会检查（`vitest run` **不做**类型检查，所以这类断言不能只写在测试里）。
 * 用法：`type _X = AssertTrue<IsAssignable<A, B>>`。
 */
export type AssertTrue<T extends true> = T;
export type IsAssignable<A, B> = A extends B ? true : false;
