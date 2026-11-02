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
 * T04：产品聚合维度（类目 / 风格系列 / 表面处理 / 材质 / 变体 / 结构化图片）的收窄类型。
 *
 * 为什么放在这里而不是 `lib/api.ts`：`lib/catalog.ts`（服务端组件也 import 的纯数据模块）
 * 与 `lib/api.ts`（顶层 `import i18n` 有运行时副作用）**都要**用它们，而 `catalog.ts`
 * 绝不能 import `api.ts`。所以把这份**纯类型**放在共享的 `contract.ts`，两边都从这取，
 * 避免各自手抄一份后静默漂移（本轮新增 6 个聚合字段，正是最容易漂移的地方）。
 *
 * 两件事：
 * 1. **补必填**（`Contract` 第二参）：DB 里 NOT NULL 的列运行时一定在，但 DTO 上无校验注解、
 *    springdoc 推不出 `required`，故逐个点名；
 * 2. **重包 `translations`**：`Map<String,X>` 生成 `additionalProperties`，其值的 `$ref` 会被
 *    生成器降级成全可选——不重包就"外层严、嵌套松"地**静默**退化（本仓库反复踩的坑）。
 */
export type ProductCategoryTranslationEntry = Contract<Schemas['ProductCategoryTranslationResponse'], 'name'>;
export type ProductStyleTranslationEntry = Contract<Schemas['ProductStyleTranslationResponse'], 'name'>;
export type SurfaceFinishTranslationEntry = Contract<Schemas['SurfaceFinishTranslationResponse'], 'name'>;
export type DictTranslationEntry = Contract<Schemas['DictTranslationResponse'], 'name'>;

/** 产品类目（`ProductResponse.category`，可空 ManyToOne）。 */
export type ProductCategoryItem = Omit<
  Contract<Schemas['ProductCategoryResponse'], 'id' | 'code' | 'sortOrder' | 'version'>,
  'translations'
> & {
  translations: Record<string, ProductCategoryTranslationEntry>;
};

/** 风格系列（`ProductResponse.style`，可空；与结构系列 series 正交）。 */
export type ProductStyleItem = Omit<
  Contract<Schemas['ProductStyleResponse'], 'id' | 'code' | 'sortOrder' | 'version'>,
  'translations'
> & {
  translations: Record<string, ProductStyleTranslationEntry>;
};

/** SPU 级材质条目（`ProductResponse.materials[]`）。 */
export type ProductMaterialItem = Omit<
  Contract<Schemas['ProductMaterialResponse'], 'code' | 'name' | 'sortOrder'>,
  'translations'
> & {
  translations: Record<string, DictTranslationEntry>;
};

/** SPU 级表面处理/颜色条目（`ProductResponse.finishes[]`）。 */
export type ProductFinishItem = Omit<
  Contract<Schemas['ProductFinishResponse'], 'code' | 'name' | 'sortOrder'>,
  'translations'
> & {
  translations: Record<string, SurfaceFinishTranslationEntry>;
};

/**
 * SKU 变体（`ProductResponse.variants[]`，维度 = 规格 × 安装方式）。
 *
 * `needsReview` / `version` 不补必填：公开读由 `stripInternal` 抹掉（键不出现），
 * 管理端响应仍会带上。补成必填会让前台类型假装这两个内部字段一定在。
 */
export type ProductVariantItem = Contract<
  Schemas['ProductVariantResponse'],
  'id' | 'isDefault' | 'sortOrder'
>;

/**
 * 结构化图片（`ProductResponse.productImages[]`，来自 `product_images`）。
 *
 * ⚠️ 只补 `imagePath`/`isCover`：`id` 在遗留回退（`legacyFromProduct`）里被置为 `null`，
 * 故不补必填（补了就是假声明）。详情页/卡片取图一律走这里，**不再**用遗留的 `images`。
 */
export type ProductImageItem = Contract<Schemas['ProductImageResponse'], 'imagePath' | 'isCover'>;

/**
 * 产品条目：**公开读口径**（前台列表 / 详情 / 首页磁贴 / 页脚都用它）。
 *
 * ⚠️ 这里收窄**一次**，`lib/api.ts#ProductResponse` 与 `lib/catalog.ts#CatalogProduct` 都从这里派生。
 * 在此之前两边各写了 40 行镜像、互相用注释叮嘱"必须与另一边保持一致"——那是把编译期问题降级成
 * code review 靠人眼：给 `ProductResponse` 加一个聚合字段要改 4 处，漏一处的症状是"前台能渲染、
 * 管理端类型不认"，且只在某次重构恰好跨边传对象时才报错（潜伏期可以很长）。
 *
 * 第二个类型参数列的是**"键一定在响应里"**的字段——与"值可能为 null"是两件事：
 * `subtype`/`imagePath` 都在列表里，因为 `ProductResponse` 没有类级 `@JsonInclude(NON_NULL)`，
 * 它们会以 `null` 出现而不是消失。依据是数据库约束（`V1__baseline.sql` 的 products 建表语句 +
 * V2 给 series 加的两列 + V9 起 series.slug 为 NOT NULL 唯一键）：
 * - NOT NULL → 一定是字符串：`companyCode`/`installationMethod`/`material`/`seriesSlug`；
 * - `installationMethodName`/`materialName` 也一定在：`fromEntity` 查不到字典时回退成代码本身，
 *   而代码列是 NOT NULL；
 * - `images` 也一定在且恒为数组：`parseImagePaths` 把 null/空串折成 `[]`；
 * - `translations`/`seriesTranslations` 也一定在且恒为对象：无译文时后端给 `{}`（不是 null）。
 *   它们的**值**各自收窄——`Map<String,X>` 生成 `additionalProperties`，其值的 `$ref` 会被
 *   生成器降级成全可选，故必须在这里显式重包，否则"外层严、嵌套松"地**静默**退化。
 *
 * ⚠️ 名称/描述**不再是扁平字段**：`nameCn`/`nameEn`/`descriptionCn`/`descriptionEn` 已随 B11 迁到
 * `product_translations`，系列的 `seriesName`/`seriesNameEn` 也换成了 `seriesTranslations`
 * （V9 起 series 的名称同样在 `series_translations` 里）。取值一律走 `lib/translations.ts#pickTranslated`。
 *
 * ⚠️ **`seriesId` / `seriesSlug` 不在必填名单**（T04）：`series_id` 现在可空（2026 导入的 209 条
 * 产品全为 NULL），后端对无结构系列的产品把它们序列化成 `null`（DTO 上没标
 * `@Schema(nullable = true)`，故契约里仍是 `number`/`string` 可选、而非 `| null`）。
 * 声明成必填 `number` 就是**假声明**，故只保留"键可能在"，取值一律 `?? null` 兜底。
 *
 * ⚠️ **T03 聚合字段**：`category`/`style`（可空 ManyToOne）、`materials`/`finishes`（SPU 级多对多）、
 * `variants`（SKU 层）、`productImages`（复活的 `product_images` 结构化图）。其中 `materials`/
 * `finishes`/`productImages` 恒为数组，故列为必填并在本地重包。
 * **`variants` 例外**：历史零变体数据（以及后端「创建零变体」校验上线前写入的行）可能让响应
 * 直接省略该键；类型必须如实说"可选"，取值一律 `product.variants ?? []`——把它写成必填是假声明，
 * 运行时一旦缺失就是详情页崩溃。
 *
 * ⚠️ `category`/`style` 是**可空** ManyToOne（无类目/风格系列时后端序列化成 null）。契约里写成
 * `{"type":"null","$ref":…}`，但 `openapi-typescript` 遇到"`type` 与 `$ref` 并存"会**丢掉 null**、
 * 只生成 `category?: ProductCategoryResponse`——所以这里**不能**手写 `| null`（那是本地假声明，
 * 会让 `PaginationContractAnchor` 的结构兼容断言报错），只保留"键可能在"，取值一律 `?.`/`?? null`。
 */
export type ProductItem = Omit<
  Contract<
    Schemas['ProductResponse'],
    | 'id'
    | 'companyCode'
    | 'installationMethod'
    | 'installationMethodName'
    | 'material'
    | 'materialName'
    | 'subtype'
    | 'imagePath'
    | 'images'
  >,
  | 'translations'
  | 'seriesTranslations'
  | 'category'
  | 'style'
  | 'materials'
  | 'finishes'
  | 'variants'
  | 'productImages'
> & {
  translations: Record<string, ProductTranslationEntry>;
  seriesTranslations: Record<string, SeriesTranslationEntry>;
  category?: ProductCategoryItem;
  style?: ProductStyleItem;
  materials: ProductMaterialItem[];
  finishes: ProductFinishItem[];
  /**
   * SKU 变体。**契约里可选、运行时也可能缺失**（见上方 T03 注释），故不补必填。
   * 所有消费方必须写成 `product.variants ?? []`。
   */
  variants?: ProductVariantItem[];
  productImages: ProductImageItem[];
};

/**
 * 管理端产品条目 = 公开读口径 **+ 内部字段**。
 *
 * 那 6 个字段为什么不能进 `ProductItem`：`status`/`creator`/`remark`/`version` 是内部字段
 * （公开读接口由 `stripInternal` 抹掉，`@JsonInclude(NON_NULL)` 让键直接不出现在 JSON 里），
 * `createdAt`/`updatedAt` 前台不展示。**不声明它们 = 声明"前台只消费这些"**——把内部字段
 * 塞进公开类型，前台就会以为它们一定在，而实际拿到 `undefined`。
 *
 * `createdAt`/`updatedAt` 用 `Required` 补回：契约漏标（DTO 上无校验注解），但 `ProductResponse`
 * 没有类级 `NON_NULL`、键一定在。`status` 等四个保持契约原样的可选性——补成必填是假声明。
 */
export type AdminProductItem = ProductItem &
  Pick<Schemas['ProductResponse'], 'status' | 'creator' | 'remark' | 'version'> &
  Required<Pick<Schemas['ProductResponse'], 'createdAt' | 'updatedAt'>>;

/**
 * 案例条目（管理端 CMS 的列表项与写回体）。
 *
 * ⚠️ 这三个 CMS 类型（案例 / 新闻 / 操作日志）此前在**页面里手写**：`apiClient.getCases()`
 * 的返回是 `ApiResponse<PageResponse<unknown>>`，页面用 `as CaseItem[]` 把断点补回来——
 * 于是后端 `CaseResponse` 改一个字段名，`tsc` 全绿，运营看到的是空白列或 `undefined`。
 * 类型在 client 边界断掉之后，"手写类型 + 断言"让漂移变成静默的。
 *
 * 必填名单只列**页面按非空使用**的键（`sector` 要拿去做 `SECTOR_LABELS` 索引、
 * `sortOrder` 要参与排序、`createdAt` 直接渲染）；`image` 保持契约的可空原样，
 * 取值一律 `?? ''`。`version` 是乐观锁令牌，编辑时整对象回传，保持可选。
 */
export type CaseItem = Omit<
  Contract<Schemas['CaseResponse'], 'id' | 'sector' | 'status' | 'sortOrder' | 'createdAt'>,
  'translations'
> & {
  translations: Record<string, CaseTranslationEntry>;
};

/** 新闻条目。必填名单口径同 `CaseItem`（多一个 `featured`：卡片徽章要判真假）。 */
export type NewsItem = Omit<
  Contract<Schemas['NewsResponse'], 'id' | 'category' | 'status' | 'featured' | 'sortOrder' | 'createdAt'>,
  'translations'
> & {
  translations: Record<string, NewsTranslationEntry>;
};

/**
 * 操作日志条目（`GET /api/admin/logs` 的 `content[]`）。
 *
 * 只补三个必填：`id`（列表 key）、`action`（`ACTION_LABELS` 索引）、`createdAt`（直接渲染）。
 * `targetType` 也补上：日志页拿它做 `TARGET_LABELS` 的索引，可选类型在那里是编译错误，
 * 而每条审计记录都必然带目标类型（`LOGIN`/`REGISTER` 记 `USER`）。
 * `operatorName`/`targetName`/`detail`/`ip` 等保持契约的可选性——它们在不同动作下**真的可能缺**，
 * 补成必填就是假声明（页面对它们一律 `?? '—'`）。
 */
export type OperationLogEntry = Contract<
  Schemas['OperationLogResponse'],
  'id' | 'action' | 'createdAt' | 'targetType'
>;

/**
 * 编译期断言：`tsc --noEmit` 会检查（`vitest run` **不做**类型检查，所以这类断言不能只写在测试里）。
 * 用法：`type _X = AssertTrue<IsAssignable<A, B>>`。
 */
export type AssertTrue<T extends true> = T;
export type IsAssignable<A, B> = A extends B ? true : false;
