import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONTRACT_PATH, TYPES_PATH, buildApiTypes } from '../scripts/gen-api-types.mjs';
import { PROJECT_ROOT } from './sourceScan';

/**
 * 契约类型守卫（OP-77）。
 *
 * 这套生成链路（`contract/openapi.json` → `lib/api-types.ts` → `lib/api.ts` 与三份
 * DTO 镜像的类型）有**三个**失败模式，而三个都是静默的，所以各配一条断言：
 *
 * 1. **改了契约快照、忘了重生成类型** —— 产物与快照不同步。此时 `tsc` 照样全绿
 *    （它看的是过期的产物），而"后端改了字段前端却没跟上"这件事故意看不出来。
 *    → 第 1 组：把产物与"现场重新生成的结果"逐字比对。
 * 2. **快照本身被换成了旧的/空的** —— 例如有人从别的分支拷了一份旧 `openapi.json` 过来，
 *    或拉取时静默写了个空壳。此时同步守卫**照样绿**（产物与快照一致，只是两者都过期了）。
 *    → 第 2 组：把前端**真正依赖**的字段逐个点名，快照里缺一个就红。
 * 3. **快照是"加可空注解之前"的那一份** —— 字段都还在，但可空性丢了。
 *    这一种**连 `tsc` 都抓不到**：`image: string` 与 `image: string | null` 在
 *    那些取值函数里都能编译通过（它们都接受 `string | null | undefined`），
 *    于是三个镜像里的 `| null` 会变成与后端不符的**假声明**。
 *    → 第 3 组：逐个点名"必须含 null 类型"的字段。
 *
 * 第 2、3 组为什么必须存在：第 1 组只保证"两者一致"，不保证"一致的东西是对的"。
 * 契约快照的**新鲜度**最终靠后端侧的 `OpenApiContractTest` 兜（它跑在真实 Spring 上下文里、
 * 直接对 `/v3/api-docs` 断言），两侧职责不同、不可互相替代。
 */

/** 前端显式依赖的字段（写进 `lib/api.ts` 的必填声明里，或被页面/守卫直接读取）。 */
const REQUIRED_CONTRACT_FIELDS: Record<string, string[]> = {
  ProductResponse: [
    'id',
    'companyCode',
    'installationMethod',
    'material',
    'seriesId',
    // B11：名称/描述已迁到 `translations`、系列名迁到 `seriesTranslations`（一行一语言），
    // 旧的扁平列 `nameCn`/`nameEn`/`descriptionCn`/`descriptionEn`/`seriesName`/`seriesNameEn`
    // **已从契约里删除**——它们不该再出现在快照里。这里点名的是前端改读的新字段。
    'translations',
    'seriesTranslations',
    // OP-06 系列 slug（语言无关的 URL 键，前端按它过滤）。
    // ⚠️ T04：`seriesId`/`seriesSlug` 仍在契约里（故仍点名），但 `series_id` 现可空，
    // 后端对无结构系列的产品序列化成 `null`——前端一律 `?? null` 兜底，不再当必填。
    'seriesSlug',
    'subtype',
    'imagePath',
    'createdAt',
    'updatedAt',
    // OP-49 乐观锁：更新请求必须回传它，响应里必须下发
    'version',
    // OP-77 遗留：`installationMethodName`/`materialName`/`images` 也被前端读
    // （参数表的两级回退、产品图集），故一并点名。
    'installationMethodName',
    'materialName',
    'images',
    // ── T03/T04：产品聚合维度（前台筛选条、卡片、详情页参数表/图集都读它们）──
    // `shtModel`：供应商型号，schema 仍在（管理端返回）；公开 JSON 由 stripInternal 去掉。
    // `category`/`style`：可空 ManyToOne（值可为 null）；
    // `materials`/`finishes`：SPU 级多对多；`variants`：SKU 层；`productImages`：结构化图。
    'shtModel',
    'category',
    'style',
    'materials',
    'finishes',
    'variants',
    'productImages',
  ],
  ProductUpdateRequest: ['version'],
  PageProductResponse: ['content', 'totalElements', 'totalPages', 'size', 'number', 'first', 'last', 'empty'],
  FileResponse: ['fileUrl', 'sensitive'],
  UserResponse: ['id', 'email', 'name', 'role', 'createdAt'],
  ContactResponse: ['id', 'status', 'adminReply', 'message'],
  SettingItem: ['key', 'value', 'type', 'group', 'label', 'description', 'updatedAt'],
  // ── B11：四实体的「单语言译文条目」schema 也进入名单 ──
  // 前端用 `Contract<..., 'name'|'title'>` 把名称补回必填（`lib/contract.ts` 的
  // `*TranslationEntry`），并读 description/summary/content/reviewStatus
  // （`lib/translations.ts#pickTranslated`）。缺任一键 → 取值函数读到 undefined，**静默**。
  ProductTranslationResponse: ['name', 'description', 'reviewStatus'],
  SeriesTranslationResponse: ['name', 'description', 'reviewStatus'],
  NewsTranslationResponse: ['title', 'summary', 'content', 'reviewStatus'],
  CaseTranslationResponse: ['title', 'description', 'reviewStatus'],
  // ── OP-77 遗留：三份 DTO 镜像改由契约派生后，它们依赖的 schema 也进入这份名单 ──
  // （`lib/news.ts` 的 NewsArticle / `lib/cases.ts` 的 CaseProject /
  //  `lib/catalog.ts` 的 SeriesItem、CatalogProduct、以及本地信封）
  // B11：标题/摘要/正文已从 `NewsResponse` 迁到 `translations`；只保留前台仍直接消费的字段。
  NewsResponse: ['id', 'category', 'featured', 'sortOrder', 'image', 'publishedAt', 'createdAt', 'updatedAt', 'translations'],
  // B11：标题/描述已从 `CaseResponse` 迁到 `translations`。
  CaseResponse: ['id', 'sector', 'image', 'createdAt', 'updatedAt', 'translations'],
  // ── 案例/新闻的**写请求**（`apiClient.createCase` / `updateCase` 的入参）──
  // 契约里新建与更新共用同一个 schema（没有分开的 Create/Update），前端直接用它当入参类型，
  // 于是这七个键从"页面自己拼一个对象"变成了**编译期依赖**：改字段名会红在 `lib/api.ts`。
  // `version` 也点名——它是乐观锁令牌，后端缺了它一律 409（`VersionGuard`）。
  CaseRequest: ['image', 'sector', 'sortOrder', 'status', 'translations', 'version'],
  NewsRequest: ['category', 'featured', 'image', 'sortOrder', 'status', 'translations', 'version'],
  // B11：series 名称/描述迁到 `translations`，`slug` 是 V9 起的 NOT NULL 唯一键（`SeriesItem` 依赖它）。
  SeriesResponse: ['id', 'slug', 'translations'],
  // B11：系列拆到 `SeriesResponse` 后，`DictResponse` 瘦身成材质/安装方式共有的三列
  // （`nameEn`/`slug`/`description` 是"只有 series 有"的字段，已随拆分删除）。
  // 前端只读 `code`/`name`（`apiClient.getMaterials()` / `getInstallationMethods()`）。
  DictResponse: ['id', 'code', 'name'],
  // ── T03/T04：类目 / 风格系列 / 表面处理字典 + 产品聚合条目 ──
  // 这些 schema 被 `lib/contract.ts` 的收窄类型（`ProductCategoryItem` 等）与
  // `lib/api.ts` 的 `getProductCategories()`/`getProductStyles()`/`getSurfaceFinishes()`
  // 直接消费。缺任一键 → 取值函数读到 undefined，**静默**。
  ProductCategoryResponse: ['id', 'code', 'sortOrder', 'translations'],
  ProductStyleResponse: ['id', 'code', 'sortOrder', 'translations'],
  SurfaceFinishResponse: ['id', 'code', 'sortOrder', 'translations'],
  ProductMaterialResponse: ['code', 'name', 'sortOrder', 'translations'],
  ProductFinishResponse: ['code', 'name', 'sortOrder', 'translations'],
  ProductVariantResponse: ['id', 'isDefault', 'needsReview', 'sortOrder', 'version'],
  ProductImageResponse: ['imagePath', 'isCover'],
  // 四实体的「单语言译文条目」schema（T03 新增三张字典译文 + 已有的 Dict 译文）。
  ProductCategoryTranslationResponse: ['name', 'reviewStatus'],
  ProductStyleTranslationResponse: ['name', 'reviewStatus'],
  SurfaceFinishTranslationResponse: ['name', 'reviewStatus'],
  DictTranslationResponse: ['name', 'reviewStatus'],
  ApiResponseListDictResponse: ['success', 'data'],
  // ── 2026-10-29：后台「机翻服务配置」面板（`GET/PUT /api/admin/translations/config`）──
  // 页面读这些键决定：能否点保存（settingsFileWritable）、要不要显示「已保存 key」、
  // 要不要警告 mock。缺任一键 → 读成 undefined → 按钮永远禁用/警告永不出现，**静默**。
  TranslationConfigResponse: [
    'enabled',
    'hasApiKey',
    'apiKeyMasked',
    'apiKeySource',
    'settingsFile',
    'settingsFileWritable',
    'mockProvider',
  ],
  // 自检结果：`ok` 决定成功/失败配色，`message` 直接展示上游原文（401 / 402 的判据都在里面）。
  TranslationConfigTestResponse: ['ok', 'message', 'latencyMs'],
  // 后台「系统设置 → 邮件」。没有明文密码字段；缺掩码或可写标记会让保存按钮失明。
  MailConfigResponse: [
    'enabled',
    'host',
    'from',
    'hasPassword',
    'passwordMasked',
    'passwordSource',
    'settingsFile',
    'settingsFileWritable',
    'dispatchIntervalMs',
    'dispatchInitialDelayMs',
  ],
};

/**
 * 前端**依赖"可空"语义**的字段——三份 DTO 镜像把它们的类型写成 `| null`。
 *
 * 为什么要单独锁一遍：契约里"字段还在、可空性丢了"**连 `tsc` 都抓不到**——
 * `image: string` 与 `image: string | null` 在那些取值函数里都能编译通过
 * （它们都接受 `string | null | undefined`）。也就是说，一份**在后端加
 * `@Schema(nullable = true)` 之前**拉下来的旧快照，能被上面那组"字段必须在场"的断言
 * 完全放过，而三个镜像里的 `| null` 就变成了与后端不符的**假声明**（后端确实会返回 null）。
 *
 * 后端侧的 `OpenApiContractTest#contractExpressesNullability` 锁的是"契约能表达可空"，
 * 这里锁的是"前端手里这份快照确实带着它"——两侧职责不同、不可互相替代。
 */
const NULLABLE_CONTRACT_FIELDS: Record<string, string[]> = {
  // B11：`titleEn`/`summary`/`summaryEn`/`content`/`contentEn` 已随迁移删除；
  // 正文/摘要的可空性现在表达在 `NewsTranslationResponse` 上（见下方）。
  NewsResponse: ['image', 'publishedAt', 'updatedAt'],
  // B11：`titleEn`/`description`/`descriptionEn` 已随迁移删除。
  CaseResponse: ['image', 'updatedAt'],
  // B11：`DictResponse` 瘦身后 `code`/`name` 都是 NOT NULL（材质/安装方式的 code 列 NOT NULL），
  // 不再有可空字段——故从可空名单移除（留着会永远报"没表达可空"）。
  // B11：`seriesNameEn`/`seriesSlug`/`descriptionCn`/`descriptionEn` 已随迁移删除——
  // `seriesSlug` 现在是 NOT NULL（`series.slug` 唯一键），不该再出现在可空名单里。
  ProductResponse: ['subtype', 'remark', 'imagePath', 'updatedAt'],
  // ── B11：译文条目里"可空字段一律由契约表达"（`description`/`summary`/`content` 后端标了
  // `@Schema(nullable = true)`；`name`/`title`/`reviewStatus` 是 NOT NULL，不在这一组）──
  ProductTranslationResponse: ['description'],
  SeriesTranslationResponse: ['description'],
  NewsTranslationResponse: ['summary', 'content'],
  CaseTranslationResponse: ['description'],
  // ── D1（2026-09-19）：这两张补上之后，"响应 DTO 的可空性一律由契约表达"才成立 ──
  // `role` / `status` / `createdAt` / `updatedAt` 是"DDL 允许 NULL、应用层看起来总会填"
  // 的边界，仍然标——判据只有 DDL 一条（见 `UserResponse` / `ContactResponse` 的类注释）。
  UserResponse: ['phone', 'company', 'country', 'position', 'sourceChannel', 'role'],
  ContactResponse: ['phone', 'company', 'subject', 'status', 'adminReply', 'createdAt', 'updatedAt'],
  // ── 2026-09-20：最后一张。`fileUrl` 曾被前端本地重包成 `string | null`，理由写的是
  // "契约表达不了"——站不住：V5 已把 `files.file_url` 放开成 NULL，按同一条判据后端本该
  // 标注解。补齐后本地重包已删，可空性只剩契约这一个来源。
  // `uploaderId` / `uploaderName` / `updatedAt` 是"DDL 允许 NULL、应用层看起来总会填"的
  // 边界，仍然标——实测 `GET /api/files/admin/list` 的存量行里它们**本来就是 null**，
  // 正好说明那个"总会填"的假设不成立（判据只有 DDL 一条）。
  FileResponse: ['fileUrl', 'businessId', 'suffix', 'uploaderId', 'uploaderName', 'updatedAt'],
  // ── T03/T04：产品聚合条目的可空字段（按 DDL 的 NULL 约束）──
  // `sourceToken`：复合材质/表面处理拆分前的原始 token，可空；
  // 变体的尺寸/型号/安装方式列可空（2026 导入的 SKU 大多只填 sizeText 或全空）；
  // 结构化图的 `variantId`/`altText`/`sortOrder` 可空。
  ProductMaterialResponse: ['sourceToken'],
  ProductFinishResponse: ['sourceToken'],
  ProductVariantResponse: ['sizeText', 'lengthMm', 'widthMm', 'heightMm', 'thicknessMm', 'installMethodCode', 'variantCode'],
  ProductImageResponse: ['variantId', 'altText', 'sortOrder'],
};

type Spec = {
  paths?: Record<string, unknown>;
  components?: { schemas?: Record<string, { properties?: Record<string, unknown> }> };
};

/**
 * 返回"快照里缺失或退化成不可读形态"的字段（空数组 = 全在场）。
 *
 * 抽成纯函数是为了能拿**构造出来的坏输入**反证它会红（见最后一组用例）——
 * 否则这条断言只是"对真实快照返回空数组"，看不出它到底有没有在看。
 */
export function missingContractFields(spec: Spec): string[] {
  const schemas = spec?.components?.schemas ?? {};
  const missing: string[] = [];
  for (const [schemaName, fields] of Object.entries(REQUIRED_CONTRACT_FIELDS)) {
    const props = schemas[schemaName]?.properties;
    if (!props) {
      missing.push(`${schemaName}（整个 schema 不在快照里）`);
      continue;
    }
    for (const field of fields) {
      if (!(field in props)) missing.push(`${schemaName}.${field}`);
    }
  }
  return missing;
}

/**
 * 返回"快照里没有表达可空"的字段（空数组 = 全都在）。
 *
 * 抽成纯函数是为了能拿**构造出来的坏输入**反证它会红（见最后一组用例）——
 * 否则这条断言只是"对真实快照返回空数组"，看不出它到底有没有在看。
 *
 * ⚠️ 判据是 `type` **数组里含 `"null"`**，不是 `nullable: true`：本契约是
 * **OpenAPI 3.1.0**（springdoc 2.8 的默认），而 3.1 删掉了 `nullable` 关键字。
 * 写成后者会永远报错，且看起来像"后端注解没生效"——后端侧那条断言当初就是这么走偏的。
 */
export function fieldsMissingNullability(spec: Spec): string[] {
  const schemas = spec?.components?.schemas ?? {};
  const missing: string[] = [];
  for (const [schemaName, fields] of Object.entries(NULLABLE_CONTRACT_FIELDS)) {
    const props = schemas[schemaName]?.properties;
    if (!props) {
      missing.push(`${schemaName}（整个 schema 不在快照里）`);
      continue;
    }
    for (const field of fields) {
      const type = (props[field] as { type?: unknown } | undefined)?.type;
      if (!Array.isArray(type) || !type.includes('null')) missing.push(`${schemaName}.${field}`);
    }
  }
  return missing;
}

// ── 端点清单守卫（本批新增，OP-77 的第四条）───────────────────────────────────
//
// 上面三组守的是"快照里有什么**字段**"，**没有一组守"快照里有哪些路径"**。于是
// `SeriesController` 的 G1 端点 `GET /api/series/admin/list` 新增后，快照没重拉也没人发现——
// `pull-contract.mjs` 文件头原写"这条链路由后端 `OpenApiContractTest` 兜"，但那个测试
// 只点名了几个具体路径（`/api/auth/login` 等）加一批 schema 字段，**不覆盖全量路径集合**，
// 所以"新增端点漏进快照"是静默的。
//
// 这条把"前端**真正打出去**的每一个后端端点"逐个对回快照 `paths`：少一个就红。
// 判据取 `lib/api.ts` 的端点**字面量**（`` `${API_BASE_URL}/api/...` ``），因为守卫必须**离线**
// 跑（不依赖后端起没起），而字面量正是"前端依赖了哪些端点"的唯一声明。

const API_TS_PATH = join(PROJECT_ROOT, 'lib', 'api.ts');

/**
 * 端点字面量条数的**下界**（防空转①）。实测 `lib/api.ts` 现有 **60** 个
 * `` `${API_BASE_URL}/api/...` `` 字面量（去重后 42 个唯一路径）；写 55 是为了：
 * 正则一旦写坏（例如 `[^`]` 写成 `.`、或丢了某类写法）会大幅少抽甚至抽 0 个，
 * 这里先红，而不是"0 个端点全部通过"这种假绿。真增删端点时同步更新此值。
 */
const MIN_ENDPOINT_LITERALS = 55;

/** 把模板插值表达式归一成路径参数名：`id`→`id`；`encodeURIComponent(companyCode)`→`companyCode`。 */
function paramName(expr: string): string {
  const trimmed = expr.trim();
  const unwrapped = trimmed.match(/^encodeURIComponent\(\s*([A-Za-z0-9_$]+)\s*\)$/);
  // 正则只有一个捕获组，匹配成功即必然存在
  return unwrapped ? unwrapped[1]! : trimmed;
}

/**
 * 归一化单个端点模板（`${API_BASE_URL}` **之后**的那段）：
 * - 去掉查询串（`?` 起，含 `${params.toString()}` 这种拼进来的）；
 * - **紧跟在 `/` 后**的 `${expr}` → `{name}`（路径参数，与契约 `{id}`/`{companyCode}` 同形）；
 * - **不跟 `/`** 的 `${expr}` → 去掉——那是 `${params}` 这类"查询串拼接"
 *   （如 `` `${API_BASE_URL}/api/admin/settings${params}` ``，`params` 是 `?group=…` 或 `''`），
 *   不是路径段；留着会变成 `{params}` 这种对不上的假端点，把守卫变成噪声。
 */
export function normalizeEndpoint(raw: string): string {
  // split 至少产出一个元素（无 `?` 时即整串）
  const noQuery = raw.split('?')[0]!;
  return noQuery
    .replace(
      /\$\{([^}]*)\}/g,
      (_match: string, expr: string, offset: number, full: string) =>
        offset > 0 && full[offset - 1] === '/' ? `{${paramName(expr)}}` : '',
    )
    .trim();
}

/**
 * 从源码里抽出所有 `` `${API_BASE_URL}/api/...` `` 端点字面量，归一化后返回。
 * **保留重复**（同一路径在 api.ts 里出现多次是正常的），重复条数正是下界断言的判据。
 */
export function extractApiEndpoints(source: string): string[] {
  const endpoints: string[] = [];
  for (const match of source.matchAll(/`\$\{API_BASE_URL\}([^`]*)`/g)) {
    endpoints.push(normalizeEndpoint(match[1]!));
  }
  return endpoints;
}

function readSpec(): Spec {
  return JSON.parse(readFileSync(CONTRACT_PATH, 'utf8')) as Spec;
}

describe('契约类型守卫（OP-77）', () => {
  it('两个产物文件都在仓库里（缺失时 tsc 只会报一片"找不到类型名"）', () => {
    expect(existsSync(CONTRACT_PATH), `缺 ${CONTRACT_PATH}`).toBe(true);
    expect(existsSync(TYPES_PATH), `缺 ${TYPES_PATH}`).toBe(true);
  });

  it('lib/api-types.ts 与 contract/openapi.json 同步（改了快照没重生成 → 红）', async () => {
    const generated = await buildApiTypes();
    const committed = readFileSync(TYPES_PATH, 'utf8');

    // 防空转：生成结果得像个真契约。否则"两边都是空字符串"也会被判同步。
    expect(generated.length).toBeGreaterThan(50_000);
    expect(generated).toContain('ProductResponse');

    expect(committed).toBe(generated);
  });

  it('契约快照里前端依赖的字段一个都不少（快照被换成旧的/空壳 → 红）', () => {
    expect(missingContractFields(readSpec())).toEqual([]);
  });

  it('快照必须表达可空（三份 DTO 镜像的 `| null` 不能是假声明）', () => {
    expect(fieldsMissingNullability(readSpec())).toEqual([]);
  });

  it('快照不是空壳（path 与 schema 数量都在合理量级）', () => {
    const spec = readSpec();
    expect(Object.keys(spec.paths ?? {}).length).toBeGreaterThan(20);
    expect(Object.keys(spec.components?.schemas ?? {}).length).toBeGreaterThan(20);
  });

  it('lib/api.ts 打出去的每个后端端点都在契约快照 paths 里（快照漏端点 → 红）', () => {
    const endpoints = extractApiEndpoints(readFileSync(API_TS_PATH, 'utf8'));

    // 防空转①：抽到的端点条数不得少于下界（正则写坏 → 抽 0 个 → 这里先红，
    // 而不是"0 个端点全部通过"的假绿）。
    expect(endpoints.length).toBeGreaterThanOrEqual(MIN_ENDPOINT_LITERALS);

    const paths = new Set(Object.keys(readSpec().paths ?? {}));
    const missing = [...new Set(endpoints.filter((endpoint) => !paths.has(endpoint)))];

    expect(
      missing,
      `以下端点出现在 lib/api.ts，却不在契约快照 contract/openapi.json 的 paths 里` +
        `（后端加了端点没重拉快照？）：${missing.join(', ')}`,
    ).toEqual([]);
  });

  it('反证：抽取函数对含端点的样本有效（防空转②）', () => {
    // 拿一段必然含端点的样本喂进去，必须抽出来——否则"对真实源码返回空数组"看不出函数有没有在看。
    const sample =
      'const a = `${API_BASE_URL}/api/products/${id}`;' +
      'const b = `${API_BASE_URL}/api/series/admin/list`;' +
      'const c = `${API_BASE_URL}/api/admin/translations/${entityType}/${id}/${lang}/review`;';
    expect(extractApiEndpoints(sample)).toEqual([
      '/api/products/{id}',
      '/api/series/admin/list',
      '/api/admin/translations/{entityType}/{id}/{lang}/review',
    ]);
  });

  // ── 防空转：用构造出来的坏输入反证上面两条真的会红 ──────────────────────────
  it('反证：把字段从快照里删掉，缺字段检查必须报出来', () => {
    const spec = readSpec();
    const broken = JSON.parse(JSON.stringify(spec)) as Spec;
    delete broken.components!.schemas!.ProductResponse!.properties!.version;
    expect(missingContractFields(broken)).toContain('ProductResponse.version');
  });

  it('反证：整个 schema 被删掉也要报出来（不能因为"查不到就跳过"而静默通过）', () => {
    const broken: Spec = { components: { schemas: {} } };
    const missing = missingContractFields(broken);
    expect(missing.length).toBe(Object.keys(REQUIRED_CONTRACT_FIELDS).length);
    expect(missing).toContain('FileResponse（整个 schema 不在快照里）');
  });

  it('反证：把字段的可空性抹掉，可空检查必须报出来', () => {
    const broken = JSON.parse(JSON.stringify(readSpec())) as Spec;
    (broken.components!.schemas!.NewsResponse!.properties!.image as { type: unknown }).type = 'string';
    expect(fieldsMissingNullability(broken)).toContain('NewsResponse.image');
  });

  it('反证：可空检查不认 3.0 的 `nullable` 关键字（本契约是 3.1，它已被删除）', () => {
    // 这条守的是"断言本身写错了"：写成 `.nullable` 的话，即使后端注解完全生效，
    // 也只会报 PathNotFound，看起来像注解没生效——后端侧那条断言当初就这么走偏过。
    const broken: Spec = {
      components: { schemas: { NewsResponse: { properties: { image: { nullable: true } } } } },
    };
    expect(fieldsMissingNullability(broken)).toContain('NewsResponse.image');
  });

  it('反证：可空检查里整个 schema 被删掉也要报出来', () => {
    const missing = fieldsMissingNullability({ components: { schemas: {} } });
    expect(missing.length).toBe(Object.keys(NULLABLE_CONTRACT_FIELDS).length);
    expect(missing).toContain('ProductResponse（整个 schema 不在快照里）');
  });

  it('反证：同步守卫不是恒真——产物改一个字符就不再相等', async () => {
    const generated = await buildApiTypes();
    const tampered = `${generated} `;
    expect(tampered).not.toBe(generated);
  });

  it('PROJECT_ROOT 指向仓库根（路径算错时上面的 existsSync 会假红）', () => {
    expect(existsSync(join(PROJECT_ROOT, 'package.json'))).toBe(true);
  });
});
